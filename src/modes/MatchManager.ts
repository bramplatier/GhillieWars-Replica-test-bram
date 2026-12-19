import * as THREE from 'three';
import type { AssetLoader } from '../core/AssetLoader';
import type { AudioManager } from '../core/AudioManager';
import { GAME_CONFIG, getCamoPreset, getMapConfig, getRifleConfig } from '../core/ConfigData';
import type { Engine } from '../core/Engine';
import type { InputManager } from '../core/InputManager';
import type { StorageManager } from '../core/StorageManager';
import { GhillieCharacter } from '../entities/GhillieCharacter';
import { PlayerController, type FireEvent } from '../entities/PlayerController';
import { SniperAI, type AITargetCandidate } from '../entities/SniperAI';
import {
  checkHitboxes,
  distance3D,
  stepProjectile,
  type BulletState
} from '../physics/Ballistics';
import type {
  FlagHudState,
  HudSnapshot,
  KillFeedEntry,
  MapConfig,
  MatchConfig,
  MatchSummary
} from '../types/game';
import { FoliageSystem } from '../world/FoliageSystem';
import { MapBuilder } from '../world/MapBuilder';
import { TerrainSystem } from '../world/TerrainSystem';
import { ZoneSystem } from '../world/ZoneSystem';
import type { MultiplayerClient, RemotePlayerStatePayload } from './MultiplayerClient';

const BOT_CALLSIGNS = [
  'Viper-02', 'PineShadow', 'Mossback', 'Kestrel-7', 'Tundra', 'RedClay',
  'ReedLine', 'SlateEye', 'DuneFox', 'Overwatch', 'Driftwood', 'HollowOak',
  'AshRidge', 'Zeroed-1', 'Bracken'
];

interface RemotePlayerEntity {
  id: string;
  name: string;
  character: GhillieCharacter;
  position: THREE.Vector3;
  targetPosition: THREE.Vector3;
  yaw: number;
  targetYaw: number;
  pitch: number;
  stance: 'stand' | 'crouch' | 'prone';
  speed: number;
  alive: boolean;
  isScoped: boolean;
  onLadder: boolean;
  camoKey: string;
  kills: number;
  deaths: number;
  shotExposure: number;
}

interface CTFFlagEntity {
  team: 1 | 2;
  basePos: THREE.Vector3;
  position: THREE.Vector3;
  carrierId: string | null;
  mesh: THREE.Group;
}

interface ImpactParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
}

export class MatchManager {
  config: MatchConfig;
  mapConfig: MapConfig;
  terrain: TerrainSystem;
  foliage: FoliageSystem;
  mapBuilder: MapBuilder;
  zone: ZoneSystem;
  player: PlayerController;
  bots: SniperAI[] = [];
  remotePlayers = new Map<string, RemotePlayerEntity>();
  phase: 'prep' | 'live' | 'killcam' | 'spectate' | 'ended' = 'prep';
  elapsedSec = 0;
  phaseTimer = 0;
  roundTimer = 360;
  scoreAlpha = 0;
  scoreBravo = 0;
  playerKills = 0;
  playerHeadshots = 0;
  playerDeaths = 0;
  playerLongestShot = 0;
  rangeTracerEnabled = true;
  rangeLastHitText = '';
  uavActive = false;
  uavTimer = 60;
  uavActiveRemaining = 0;
  uavBlips: { x: number; z: number }[] = [];
  killFeed: KillFeedEntry[] = [];
  hitMarker: 'none' | 'body' | 'head' | 'kill' = 'none';
  hitMarkerTimer = 0;
  topDownCanvas: HTMLCanvasElement;

  private readonly bullets: BulletState[] = [];
  private readonly tracerLines: { line: THREE.Line; life: number }[] = [];
  private readonly impacts: ImpactParticle[] = [];
  private readonly flags: CTFFlagEntity[] = [];
  private readonly worldGroup = new THREE.Group();
  private bulletSeq = 1;
  private killSeq = 1;
  private windDirRad = Math.random() * Math.PI * 2;
  private windSpeed = 2.0;
  private killcamKiller: SniperAI | null = null;
  private killcamInfo: HudSnapshot['killcamInfo'] = null;
  private spectateIdx = 0;
  private playerRespawnTimer = 0;
  private tutorialStep = 0;
  private tutorialTargetRanged = false;
  private tutorialTargetHit = false;
  private tutorialBotKilled = false;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private fpsValue = 60;
  private matchNewAchievements: string[] = [];
  private onMatchEnd?: (summary: MatchSummary) => void;
  private onTrinketToast?: (name: string) => void;
  private readonly mp: MultiplayerClient | null;
  private readonly mpUnsubs: (() => void)[] = [];
  private stateSendAccum = 0;
  private lastSentSig = '';
  private killcamRemotePos: THREE.Vector3 | null = null;

  constructor(
    private readonly engine: Engine,
    private readonly assetLoader: AssetLoader,
    private readonly audio: AudioManager,
    private readonly storage: StorageManager,
    config: MatchConfig,
    callbacks: {
      onMatchEnd?: (summary: MatchSummary) => void;
      onTrinketToast?: (name: string) => void;
      mp?: MultiplayerClient | null;
    } = {}
  ) {
    this.config = config;
    this.mp = config.isMultiplayer ? (callbacks.mp ?? null) : null;
    this.onMatchEnd = callbacks.onMatchEnd;
    this.onTrinketToast = callbacks.onTrinketToast;
    this.mapConfig = getMapConfig(config.mapId);
    this.windSpeed = this.mapConfig.windSpeed;
    if (config.onlineInit?.windDirRad !== undefined) {
      this.windDirRad = config.onlineInit.windDirRad;
    }

    this.engine.scene.add(this.worldGroup);
    this.engine.applyAtmosphere(this.mapConfig, config.timeOfDay, false);
    this.audio.setWindIntensity(this.windSpeed);

    // Build Terrain (4-layer PBR splat), 3D Foliage, Reflective Water & Shrinking Zone
    this.terrain = new TerrainSystem(this.mapConfig, assetLoader, this.engine.heightFogUniforms);
    this.foliage = new FoliageSystem(
      this.terrain,
      this.mapConfig,
      assetLoader,
      storage.profile.settings.grassDensityScale,
      this.engine.heightFogUniforms
    );
    this.mapBuilder = new MapBuilder(
      this.terrain,
      this.foliage,
      this.mapConfig,
      assetLoader,
      storage.profile.trinketsFound,
      this.engine.sunDirection
    );
    this.zone = new ZoneSystem(this.mapConfig.playableRadius);

    this.worldGroup.add(
      this.terrain.mesh,
      this.foliage.group,
      this.mapBuilder.group,
      this.zone.wallMesh
    );

    this.topDownCanvas = this.terrain.renderTopDownCanvas(512);

    // Spawn Player
    const pChar = new GhillieCharacter(assetLoader, storage.profile.camoLoadout);
    this.player = new PlayerController(
      pChar,
      storage.profile.camoLoadout,
      storage.profile.selectedRifle,
      storage.profile.selectedAttachments,
      storage.profile.selectedFinish,
      storage.profile.selectedFieldGear
    );
    this.worldGroup.add(pChar.root);

    this.setupMatch();
    this.bindMultiplayerEvents();
  }

  private bindMultiplayerEvents(): void {
    if (!this.mp || !this.mp.connected) return;

    this.mpUnsubs.push(
      this.mp.on('player_state', (msg) => {
        const id = String(msg.id ?? '');
        if (!id || id === this.mp!.clientId) return;
        const st = msg.state as RemotePlayerStatePayload | undefined;
        if (!st) return;
        let rp = this.remotePlayers.get(id);
        if (!rp) {
          const camo = st.camoLoadout ?? this.storage.profile.camoLoadout;
          const char = new GhillieCharacter(this.assetLoader, camo);
          this.worldGroup.add(char.root);
          rp = {
            id,
            name: String(msg.name ?? id),
            character: char,
            position: new THREE.Vector3(st.x, st.y, st.z),
            targetPosition: new THREE.Vector3(st.x, st.y, st.z),
            yaw: st.yaw,
            targetYaw: st.yaw,
            pitch: st.pitch ?? 0,
            stance: st.stance ?? 'crouch',
            speed: st.speed ?? 0,
            alive: st.alive !== false,
            isScoped: !!st.isScoped,
            onLadder: !!st.onLadder,
            camoKey: JSON.stringify(camo),
            kills: 0,
            deaths: 0,
            shotExposure: 0
          };
          this.remotePlayers.set(id, rp);
        } else {
          rp.targetPosition.set(st.x, st.y, st.z);
          rp.targetYaw = st.yaw;
          rp.pitch = st.pitch ?? 0;
          rp.stance = st.stance ?? 'crouch';
          rp.speed = st.speed ?? 0;
          rp.alive = st.alive !== false;
          rp.isScoped = !!st.isScoped;
          rp.onLadder = !!st.onLadder;
          if (st.camoLoadout) {
            const key = JSON.stringify(st.camoLoadout);
            if (key !== rp.camoKey) {
              rp.camoKey = key;
              rp.character.applyCamoLoadout(st.camoLoadout);
            }
          }
        }
      }),

      this.mp.on('player_shot', (msg) => {
        const id = String(msg.id ?? '');
        const origin = msg.origin as { x: number; y: number; z: number } | undefined;
        const velocity = msg.velocity as { x: number; y: number; z: number } | undefined;
        if (!origin || !velocity || id === this.mp!.clientId) return;
        const rp = this.remotePlayers.get(id);
        if (rp) {
          rp.shotExposure = 1.0;
          rp.character.rifle.triggerMuzzleFlash(!!msg.suppressed);
        }
        this.audio.playSpatial(
          msg.suppressed ? 'rifle_suppressed' : 'rifle_shot',
          origin,
          msg.suppressed ? 95 : 260,
          0.78,
          this.player.position
        );
        this.addTracerSegment(
          origin,
          { x: origin.x + velocity.x * 0.08, y: origin.y + velocity.y * 0.08, z: origin.z + velocity.z * 0.08 },
          '#fff3c4',
          0.14
        );
      }),

      this.mp.on('player_damaged', (msg) => {
        const dmg = Number(msg.damage ?? 25);
        this.audio.play('bullet_whizz', 0.72);
        this.player.takeDamage(dmg);
      }),

      this.mp.on('player_eliminated', (msg) => {
        const killerId = String(msg.killerId ?? '');
        const victimId = String(msg.victimId ?? '');
        const killerName = String(msg.killerName ?? 'Sniper');
        const victimName = String(msg.victimName ?? 'Sniper');
        const distance = Number(msg.distance ?? 0);
        const isHeadshot = Boolean(msg.isHeadshot);
        const isPlayerKiller = killerId === this.mp!.clientId;
        const isPlayerVictim = victimId === this.mp!.clientId;

        if (isPlayerKiller) {
          this.playerKills++;
          if (isHeadshot) this.playerHeadshots++;
          this.playerLongestShot = Math.max(this.playerLongestShot, distance);
          this.storage.profile.kills++;
          if (isHeadshot) this.storage.profile.headshots++;
          this.storage.profile.longestShot = Math.max(this.storage.profile.longestShot, distance);
          this.hitMarker = 'kill';
          this.hitMarkerTimer = 0.55;
          this.audio.play('headshot_confirm', 0.9);
        }

        const victimRp = this.remotePlayers.get(victimId);
        if (victimRp) {
          victimRp.alive = false;
          victimRp.deaths++;
        }
        const killerRp = this.remotePlayers.get(killerId);
        if (killerRp) killerRp.kills++;

        if (isPlayerVictim) {
          this.player.alive = false;
          this.playerDeaths++;
          this.killcamRemotePos = killerRp ? killerRp.position.clone() : null;
          this.killcamInfo = {
            killerName,
            distance,
            isHeadshot,
            rifleName: String(msg.rifleId ?? 'M24').toUpperCase(),
            camoSummary: 'Online Opponent',
            remainingSeconds: 4.5
          };
          this.phase = 'killcam';
          this.phaseTimer = 4.5;
        }

        this.killFeed.push({
          id: this.killSeq++,
          killerName,
          victimName,
          distanceMeters: distance,
          isHeadshot,
          isPlayerKiller,
          isPlayerVictim,
          timestamp: this.elapsedSec
        });
      }),

      this.mp.on('player_left', (msg) => {
        const id = String(msg.id ?? '');
        const rp = this.remotePlayers.get(id);
        if (rp) {
          this.worldGroup.remove(rp.character.root);
          this.remotePlayers.delete(id);
        }
      })
    );
  }

  private setupMatch(): void {
    const mode = this.config.mode;
    this.roundTimer = this.config.durationSeconds;
    const isBR = mode === 'battle_royale';
    const durScale = Math.max(0.5, this.config.durationSeconds / 360);
    this.zone.reset(isBR, durScale);

    // Position player according to mode
    if (mode === 'range') {
      const y = this.terrain.getGroundHeight(0, 2.2);
      this.player.spawnAt(0, y, 2.2, 0);
      this.player.stance = 'crouch';
      this.phase = 'live';
      this.phaseTimer = 0;
    } else if (mode === 'tutorial') {
      const y = this.terrain.getGroundHeight(0, 12);
      this.player.spawnAt(0, y, 12, 0);
      this.phase = 'live';
      this.tutorialStep = 0;
      this.tutorialTargetRanged = false;
      this.tutorialTargetHit = false;
      this.tutorialBotKilled = false;
      this.spawnBots(1, 'rookie', [{ x: 18, z: -85 }]);
    } else if (mode === 'tdm' || mode === 'ctf') {
      this.player.team = 1;
      const b1 = this.mapBuilder.flagBases[1];
      this.player.spawnAt(b1.x + 4, this.terrain.getHeight(b1.x + 4, b1.z + 4), b1.z + 4, -Math.PI / 4);
      this.phase = 'live';
      this.spawnTeamBots();
      if (mode === 'ctf') this.spawnCTFFlags();
    } else {
      const onlineSpawn = this.mp ? this.config.onlineInit?.spawns?.[this.mp.clientId] : undefined;
      const spawn = onlineSpawn
        ? { x: onlineSpawn.x, y: this.terrain.getHeight(onlineSpawn.x, onlineSpawn.z), z: onlineSpawn.z }
        : this.findSafeSpawn(0);
      this.player.spawnAt(spawn.x, spawn.y, spawn.z, onlineSpawn?.yaw ?? Math.atan2(-spawn.x, -spawn.z));
      this.player.team = 0;
      this.phase = isBR ? 'prep' : 'live';
      this.phaseTimer = isBR ? GAME_CONFIG.matchDefaults.battleRoyale.prepDuration : 0;

      if (this.mp && this.mp.currentRoom) {
        // Spawn real 3D RemotePlayers for every other human in the 5P lobby!
        for (const member of this.mp.currentRoom.roster) {
          if (member.id === this.mp.clientId) continue;
          const sp = this.config.onlineInit?.spawns?.[member.id] ?? { x: 25, z: -25, yaw: 0 };
          const sy = this.terrain.getHeight(sp.x, sp.z);
          const char = new GhillieCharacter(this.assetLoader, member.camoLoadout);
          char.root.position.set(sp.x, sy, sp.z);
          char.root.rotation.y = sp.yaw;
          this.worldGroup.add(char.root);
          this.remotePlayers.set(member.id, {
            id: member.id,
            name: member.name,
            character: char,
            position: new THREE.Vector3(sp.x, sy, sp.z),
            targetPosition: new THREE.Vector3(sp.x, sy, sp.z),
            yaw: sp.yaw,
            targetYaw: sp.yaw,
            pitch: 0,
            stance: 'crouch',
            speed: 0,
            alive: true,
            isScoped: false,
            onLadder: false,
            camoKey: JSON.stringify(member.camoLoadout),
            kills: 0,
            deaths: 0,
            shotExposure: 0
          });
        }
        const humanCount = this.mp.currentRoom.roster.length;
        const maxTotal = this.config.maxPlayers ?? this.mp.currentRoom.maxPlayers ?? 5;
        const botsNeeded = this.config.fillBots !== false ? Math.max(0, maxTotal - humanCount) : 0;
        this.spawnBots(botsNeeded, this.config.botDifficulty);
      } else {
        this.spawnBots(this.config.botCount, this.config.botDifficulty);
      }
    }

    this.uavTimer = GAME_CONFIG.matchDefaults.deathmatch.uavIntervalSeconds;
    this.uavActive = false;
  }

  private findSafeSpawn(team: 0 | 1 | 2): { x: number; y: number; z: number } {
    if (team === 1 || team === 2) {
      const b = this.mapBuilder.flagBases[team];
      const ox = (Math.random() - 0.5) * 18;
      const oz = (Math.random() - 0.5) * 18;
      const x = b.x + ox;
      const z = b.z + oz;
      return { x, y: this.terrain.getHeight(x, z), z };
    }
    const rMax = Math.min(200, this.mapConfig.playableRadius * 0.78);
    for (let i = 0; i < 25; i++) {
      const a = Math.random() * Math.PI * 2;
      const rad = 55 + Math.random() * (rMax - 55);
      const x = Math.cos(a) * rad;
      const z = Math.sin(a) * rad;
      if (this.terrain.getWaterDepth(x, z) > 0.25) continue;
      return { x, y: this.terrain.getHeight(x, z), z };
    }
    return { x: 0, y: this.terrain.getHeight(0, 40), z: 40 };
  }

  private spawnBots(
    count: number,
    difficulty: 'rookie' | 'hunter' | 'ghost',
    fixedCoords?: { x: number; z: number }[]
  ): void {
    for (let i = 0; i < count; i++) {
      const char = new GhillieCharacter(this.assetLoader, this.storage.profile.camoLoadout);
      const name = BOT_CALLSIGNS[i % BOT_CALLSIGNS.length];
      const bot = new SniperAI(`bot_${i}`, name, char, difficulty, 0);
      const pt = fixedCoords?.[i]
        ? { x: fixedCoords[i].x, y: this.terrain.getHeight(fixedCoords[i].x, fixedCoords[i].z), z: fixedCoords[i].z }
        : this.findSafeSpawn(0);
      bot.spawnAt(pt.x, pt.y, pt.z, this.terrain, this.zone);
      this.bots.push(bot);
      this.worldGroup.add(char.root);
    }
  }

  private spawnTeamBots(): void {
    const teamSize = Math.max(2, Math.round((this.config.botCount + 1) / 2));
    // Alpha allies (minus player)
    for (let i = 0; i < teamSize - 1; i++) {
      const char = new GhillieCharacter(this.assetLoader, this.storage.profile.camoLoadout);
      const bot = new SniperAI(`alpha_${i}`, `Alpha-${i + 2}`, char, this.config.botDifficulty, 1);
      const pt = this.findSafeSpawn(1);
      bot.spawnAt(pt.x, pt.y, pt.z, this.terrain, this.zone);
      this.bots.push(bot);
      this.worldGroup.add(char.root);
    }
    // Bravo enemies
    for (let i = 0; i < teamSize; i++) {
      const char = new GhillieCharacter(this.assetLoader, this.storage.profile.camoLoadout);
      const bot = new SniperAI(`bravo_${i}`, `Bravo-${i + 1}`, char, this.config.botDifficulty, 2);
      const pt = this.findSafeSpawn(2);
      bot.spawnAt(pt.x, pt.y, pt.z, this.terrain, this.zone);
      this.bots.push(bot);
      this.worldGroup.add(char.root);
    }
  }

  private spawnCTFFlags(): void {
    for (const team of [1, 2] as const) {
      const base = this.mapBuilder.flagBases[team].clone();
      base.y = this.terrain.getHeight(base.x, base.z);
      const group = new THREE.Group();
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.05, 4.2, 8),
        new THREE.MeshStandardMaterial({ color: '#d0d0d0', metalness: 0.7 })
      );
      pole.position.y = 2.1;
      const cloth = new THREE.Mesh(
        new THREE.BoxGeometry(1.5, 0.9, 0.06),
        new THREE.MeshStandardMaterial({
          color: team === 1 ? '#3fb55c' : '#d94832',
          emissive: team === 1 ? '#124a20' : '#4a140c',
          emissiveIntensity: 0.45
        })
      );
      cloth.position.set(0.78, 3.65, 0);
      group.add(pole, cloth);
      group.position.copy(base);
      this.worldGroup.add(group);
      this.flags.push({ team, basePos: base.clone(), position: base.clone(), carrierId: null, mesh: group });
    }
  }

  skipPrepPhase(): void {
    if (this.phase === 'prep') {
      this.phase = 'live';
      this.phaseTimer = 0;
    }
  }

  skipKillcam(): void {
    if (this.phase === 'killcam') {
      this.killcamInfo = null;
      if (this.config.mode === 'battle_royale') {
        this.phase = 'spectate';
      } else {
        this.respawnPlayer();
      }
    }
  }

  private respawnPlayer(): void {
    const pt = this.findSafeSpawn(this.player.team);
    this.player.spawnAt(pt.x, pt.y, pt.z, Math.atan2(-pt.x, -pt.z));
    this.phase = 'live';
    this.playerRespawnTimer = 0;
    this.mp?.sendRespawn();
  }

  update(dt: number, input: InputManager, overlayOpen: boolean): void {
    this.elapsedSec += dt;
    this.fpsAccum += dt;
    this.fpsFrames++;
    if (this.fpsAccum >= 0.4) {
      this.fpsValue = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    if (this.hitMarkerTimer > 0) {
      this.hitMarkerTimer -= dt;
      if (this.hitMarkerTimer <= 0) this.hitMarker = 'none';
    }

    // Update ambient world, foliage sway & real-time sniper grass parting!
    this.foliage.update(this.elapsedSec);
    this.foliage.setSniperPosition(this.player.position.x, this.player.position.y, this.player.position.z);
    this.mapBuilder.update(dt, this.elapsedSec, this.player.position);

    // Cycle live spectator camera target with Q / E when spectating
    if (this.phase === 'spectate') {
      if (input.wasPressed('KeyE') || input.wasPressed('ArrowRight')) this.spectateIdx++;
      if (input.wasPressed('KeyQ') || input.wasPressed('ArrowLeft')) this.spectateIdx = Math.max(0, this.spectateIdx - 1);
    }

    // Toggle trajectory tracer in shooting range with T
    if (this.config.mode === 'range' && input.wasPressed('KeyT')) {
      this.rangeTracerEnabled = !this.rangeTracerEnabled;
    }

    // Skip killcam with Space / E / Esc
    if (this.phase === 'killcam' && (input.wasPressed('Space') || input.wasPressed('KeyE') || input.wasPressed('Escape'))) {
      this.skipKillcam();
    }

    // Prep Phase countdown
    if (this.phase === 'prep') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0 || input.wasPressed('Space')) {
        this.skipPrepPhase();
      }
    } else if (this.phase === 'live') {
      if (this.config.mode !== 'range' && this.config.mode !== 'tutorial') {
        this.roundTimer = Math.max(0, this.roundTimer - dt);
      }
      const durScale = Math.max(0.5, this.config.durationSeconds / 360);
      this.zone.update(dt, this.elapsedSec, durScale);
    }

    // Update Player
    const settings = this.storage.profile.settings;
    const canPlayerControl = !overlayOpen && (this.phase === 'prep' || this.phase === 'live');
    const fire = this.player.update(
      dt,
      input,
      this.terrain,
      this.foliage,
      this.audio,
      this.engine.camera,
      settings.sensitivity,
      settings.scopedSensitivity,
      settings.fov,
      this.phase === 'live',
      !canPlayerControl
    );

    // Sync NVG atmosphere + shadows focus + spatial audio listener
    this.engine.setNvg(this.player.nvgActive);
    this.engine.updateShadowFocus(this.player.position.x, this.player.position.y, this.player.position.z);
    this.audio.updateListener(this.player.position, this.player.yaw);

    if (this.player.concealment.total >= 0.95 && this.phase === 'live') {
      if (this.storage.unlockAchievement('ghost_95')) this.matchNewAchievements.push('Invisible Man');
    }

    if (fire) {
      this.spawnBullet('player', fire, true);
      for (const b of this.bots) b.hearShot(fire.origin, fire.hearRadius);
      this.mp?.sendShot(fire.origin, fire.velocity, this.player.rifleId, fire.suppressed);
    }

    // Delta network sync: 20 Hz while moving/turning/aiming, 1 Hz heartbeat when motionless in stealth!
    if (this.mp && this.mp.connected) {
      this.stateSendAccum += dt;
      const sig = `${Math.round(this.player.position.x * 10)}_${Math.round(this.player.position.z * 10)}_${Math.round(this.player.yaw * 20)}_${this.player.stance}_${this.player.opticMode}_${this.player.alive}_${this.player.camoLoadout.body}_${this.player.camoLoadout.head}`;
      const changed = sig !== this.lastSentSig;
      if ((changed && this.stateSendAccum >= 0.05) || this.stateSendAccum >= 1.0) {
        this.stateSendAccum = 0;
        this.lastSentSig = sig;
        this.mp.sendState({
          x: Math.round(this.player.position.x * 100) / 100,
          y: Math.round(this.player.position.y * 100) / 100,
          z: Math.round(this.player.position.z * 100) / 100,
          yaw: Math.round(this.player.yaw * 1000) / 1000,
          pitch: Math.round(this.player.pitch * 1000) / 1000,
          stance: this.player.stance,
          speed: Math.round(this.player.speed * 100) / 100,
          alive: this.player.alive,
          isScoped: this.player.opticMode === 'scope',
          onLadder: this.player.onLadder,
          camoLoadout: this.player.camoLoadout,
          rifleId: this.player.rifleId
        });
      }
    }

    // Smoothly interpolate all 3D Remote Players & update scope glare / terrain slope
    for (const rp of this.remotePlayers.values()) {
      rp.shotExposure = Math.max(0, rp.shotExposure - dt * 0.42);
      rp.position.lerp(rp.targetPosition, Math.min(1, dt * 12));
      let dYaw = ((rp.targetYaw - rp.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      rp.yaw += dYaw * Math.min(1, dt * 12);
      rp.character.root.position.copy(rp.position);
      rp.character.root.rotation.y = rp.yaw;
      rp.character.alignToSlope(this.terrain.getNormal(rp.position.x, rp.position.z), dt);
      rp.character.updateAnimation(dt, rp.stance, rp.speed, rp.pitch, rp.onLadder, 0, rp.alive);
      rp.character.updateScopeGlare(this.engine.camera.position, rp.isScoped);
    }

    // Nearby hidden trinket pickup (E)
    const nearbyTrinket = this.findNearbyTrinket();
    if (nearbyTrinket && input.wasPressed('KeyE') && this.phase === 'live') {
      nearbyTrinket.collected = true;
      nearbyTrinket.mesh.visible = false;
      this.storage.discoverTrinket(nearbyTrinket.id);
      this.audio.play('trinket_find', 0.85);
      this.onTrinketToast?.(nearbyTrinket.name);
    }

    // Boundary damage outside shrinking zone
    if (this.phase === 'live' && this.player.alive && this.zone.active && !this.zone.isInside(this.player.position.x, this.player.position.z)) {
      const liner = this.player.fieldGear.includes('boundary_liner') ? 0.9 : 1.0;
      const killed = this.player.takeDamage(this.zone.getDamagePerSecond() * liner * dt);
      if (killed) this.handlePlayerEliminated(null, 0, false);
    }

    // Update AI bots
    const candidates = this.buildAITargetCandidates();
    for (const bot of this.bots) {
      if (!bot.alive) {
        if (this.config.mode === 'deathmatch' || this.config.mode === 'tdm' || this.config.mode === 'ctf') {
          bot.respawnTimer -= dt;
          if (bot.respawnTimer <= 0) {
            const pt = this.findSafeSpawn(bot.team);
            bot.spawnAt(pt.x, pt.y, pt.z, this.terrain, this.zone);
          }
        }
        bot.character.updateAnimation(dt, bot.stance, 0, 0, false, 0, false);
        continue;
      }

      if (this.phase === 'live' && this.zone.active && !this.zone.isInside(bot.position.x, bot.position.z)) {
        bot.takeDamage(this.zone.getDamagePerSecond() * dt * 0.8);
      }

      const botFire = bot.update(
        dt,
        this.elapsedSec,
        this.terrain,
        this.foliage,
        this.zone,
        candidates,
        this.engine.camera.position,
        this.phase === 'live'
      );
      if (botFire) {
        this.spawnBullet(bot.id, botFire, false);
        this.audio.playSpatial('rifle_shot', botFire.origin, 320, 0.72, this.player.position);
        for (const other of this.bots) {
          if (other.id !== bot.id) other.hearShot(botFire.origin, 220);
        }
      }
    }

    // Update Ballistic Projectiles
    this.updateBullets(dt);
    this.updateParticles(dt);

    // Optional UAV Sweep in Deathmatch (DISABLED by default for pure stealth tactical hunting!)
    if (
      this.config.mode === 'deathmatch' &&
      this.phase === 'live' &&
      GAME_CONFIG.matchDefaults.deathmatch.uavEnabled
    ) {
      this.uavTimer -= dt;
      if (this.uavTimer <= 0) {
        this.uavTimer = GAME_CONFIG.matchDefaults.deathmatch.uavIntervalSeconds;
        this.uavActive = true;
        this.uavActiveRemaining = GAME_CONFIG.matchDefaults.deathmatch.uavDurationSeconds;
        this.uavBlips = this.bots.filter((b) => b.alive).map((b) => ({ x: b.position.x, z: b.position.z }));
        this.audio.play('uav_ping', 0.65);
      }
      if (this.uavActive) {
        this.uavActiveRemaining -= dt;
        if (this.uavActiveRemaining <= 0) this.uavActive = false;
      }
    }

    // CTF Flags Logic
    if (this.config.mode === 'ctf' && this.phase === 'live') {
      this.updateCTFFlags();
    }

    // Interactive Tutorial Objective Tracking
    if (this.config.mode === 'tutorial') {
      this.updateTutorialProgress();
    }

    // Killcam / Spectate camera
    if (this.phase === 'killcam') {
      this.updateKillcamCamera(dt);
    } else if (this.phase === 'spectate') {
      this.updateSpectateCamera(dt);
    } else if (!this.player.alive && this.config.mode !== 'battle_royale' && this.phase === 'live') {
      this.playerRespawnTimer -= dt;
      if (this.playerRespawnTimer <= 0) this.respawnPlayer();
    }

    // Check match victory / completion conditions
    this.checkMatchEnd();

    // Trim old killfeed entries
    this.killFeed = this.killFeed.filter((k) => this.elapsedSec - k.timestamp < 8.5).slice(-4);
  }

  private buildAITargetCandidates(): AITargetCandidate[] {
    const list: AITargetCandidate[] = [];
    if (this.player.alive) {
      const eye = this.player.character.getEyeWorldPosition();
      list.push({
        id: 'player',
        position: { x: this.player.position.x, y: this.player.position.y, z: this.player.position.z },
        eyePos: { x: eye.x, y: eye.y, z: eye.z },
        team: this.player.team,
        concealment: this.player.concealment,
        isScoped: this.player.opticMode === 'scope',
        alive: true
      });
    }
    for (const b of this.bots) {
      if (!b.alive) continue;
      const eye = b.character.getEyeWorldPosition();
      list.push({
        id: b.id,
        position: { x: b.position.x, y: b.position.y, z: b.position.z },
        eyePos: { x: eye.x, y: eye.y, z: eye.z },
        team: b.team,
        concealment: b.getConcealment(this.terrain, this.foliage),
        isScoped: b.isAiming,
        alive: true
      });
    }
    return list;
  }

  private spawnBullet(ownerId: string, ev: FireEvent, isPlayerOwned: boolean): void {
    this.bullets.push({
      id: this.bulletSeq++,
      ownerId,
      position: { ...ev.origin },
      velocity: { ...ev.velocity },
      muzzleOrigin: { ...ev.origin },
      age: 0,
      maxLifetime: GAME_CONFIG.physics.maxBulletLifetime,
      headDamage: ev.headDamage,
      torsoDamage: ev.torsoDamage,
      limbDamage: ev.limbDamage,
      isPlayerOwned,
      alive: true
    });
  }

  private updateBullets(dt: number): void {
    const windVec = {
      x: Math.cos(this.windDirRad) * this.windSpeed,
      y: 0,
      z: Math.sin(this.windDirRad) * this.windSpeed
    };
    const substeps = GAME_CONFIG.physics.bulletSubsteps;
    const subDt = dt / substeps;

    for (const bullet of this.bullets) {
      if (!bullet.alive) continue;
      for (let s = 0; s < substeps && bullet.alive; s++) {
        const { prev, next } = stepProjectile(
          bullet,
          subDt,
          windVec,
          GAME_CONFIG.physics.gravity,
          GAME_CONFIG.physics.airDrag
        );

        // Optional crisp visual tracer in Shooting Range (or subtle air streak)
        if (this.config.mode === 'range' && this.rangeTracerEnabled && bullet.isPlayerOwned) {
          this.addTracerSegment(prev, next, '#ffe188', 2.2);
        } else if (bullet.age < 0.45) {
          this.addTracerSegment(prev, next, '#fff3c4', 0.08);
        }

        // Check tutorial target stand hit
        if (this.config.mode === 'tutorial' && bullet.isPlayerOwned) {
          const ty = this.terrain.getGroundHeight(0, -125) + 1.1;
          const d = distance3D(next, { x: 0, y: ty, z: -125 });
          if (d < 1.8) {
            this.tutorialTargetHit = true;
            this.hitMarker = 'head';
            this.hitMarkerTimer = 0.45;
            this.audio.play('headshot_confirm', 0.8);
            this.spawnImpact(next, '#d9534f');
            bullet.alive = false;
            break;
          }
        }

        // Check shooting range 11 targets (100m..1609m!)
        if (this.config.mode === 'range' && bullet.isPlayerOwned) {
          let hitRange = false;
          for (const tgt of this.mapBuilder.rangeTargets) {
            const c = { x: tgt.hitCenter.x, y: tgt.hitCenter.y, z: tgt.hitCenter.z };
            const hit = checkHitboxes(prev, next, [{ part: 'head', center: c, radius: tgt.hitRadius }]);
            if (hit) {
              tgt.hitCount++;
              this.hitMarker = 'head';
              this.hitMarkerTimer = 0.55;
              this.audio.play('headshot_confirm', 0.9);
              this.spawnImpact(hit.point, '#e0c060');
              const dist = Math.round(distance3D(bullet.muzzleOrigin, hit.point));
              const dropCm = Math.round((hit.point.y - tgt.baseY) * 100);
              this.rangeLastHitText = `HIT ${tgt.distanceMeters === 1609 ? '1 MILE' : tgt.distanceMeters + 'm'} · Actual ${dist}m · Offset ${dropCm >= 0 ? '+' : ''}${dropCm}cm`;
              if (!this.storage.profile.rangeTargetsHit.includes(tgt.distanceMeters)) {
                this.storage.profile.rangeTargetsHit.push(tgt.distanceMeters);
                this.storage.save();
              }
              if (tgt.distanceMeters >= 1000) this.storage.unlockAchievement('shot_1000m');
              if (this.storage.profile.rangeTargetsHit.length >= 11) {
                if (this.storage.unlockAchievement('clean_sweep')) {
                  this.rangeLastHitText += ' · CLEAN SWEEP UNLOCKED!';
                }
              }
              bullet.alive = false;
              hitRange = true;
              break;
            }
          }
          if (hitRange) break;
        }

        // Check hits against Remote Online Players (5-player PvP!)
        if (bullet.isPlayerOwned && this.remotePlayers.size > 0) {
          let hitRemote = false;
          for (const rp of this.remotePlayers.values()) {
            if (!rp.alive) continue;
            const res = checkHitboxes(prev, next, rp.character.getHitboxes());
            if (res) {
              const dmg = res.part === 'head' ? bullet.headDamage : res.part === 'torso' ? bullet.torsoDamage : bullet.limbDamage;
              const dist = Math.round(distance3D(bullet.muzzleOrigin, res.point));
              this.spawnImpact(res.point, res.part === 'head' ? '#d94832' : '#9c6644');
              this.hitMarker = res.part === 'head' ? 'head' : 'body';
              this.hitMarkerTimer = 0.4;
              this.audio.play(res.part === 'head' ? 'headshot_confirm' : 'hit_confirm', 0.85);
              this.mp?.sendHit(rp.id, dmg, res.part, dist, this.player.rifleId);
              bullet.alive = false;
              hitRemote = true;
              break;
            }
          }
          if (hitRemote) break;
        }

        // Check hits against AI bots
        let entityHit = false;
        for (const bot of this.bots) {
          if (!bot.alive || bot.id === bullet.ownerId) continue;
          const res = checkHitboxes(prev, next, bot.character.getHitboxes());
          if (res) {
            const dmg = res.part === 'head' ? bullet.headDamage : res.part === 'torso' ? bullet.torsoDamage : bullet.limbDamage;
            const killed = bot.takeDamage(dmg);
            const dist = Math.round(distance3D(bullet.muzzleOrigin, res.point));
            this.spawnImpact(res.point, res.part === 'head' ? '#d94832' : '#9c6644');
            if (bullet.isPlayerOwned) {
              this.hitMarker = killed ? 'kill' : res.part === 'head' ? 'head' : 'body';
              this.hitMarkerTimer = 0.4;
              this.audio.play(res.part === 'head' || killed ? 'headshot_confirm' : 'hit_confirm', 0.85);
            }
            if (killed) {
              this.handleBotEliminated(bot, bullet.ownerId, dist, res.part === 'head');
            }
            bullet.alive = false;
            entityHit = true;
            break;
          }
        }
        if (entityHit) break;

        // Check hits against Player
        if (!bullet.isPlayerOwned && this.player.alive && this.config.mode !== 'range') {
          const res = checkHitboxes(prev, next, this.player.character.getHitboxes());
          if (res) {
            const dmg = res.part === 'head' ? bullet.headDamage : res.part === 'torso' ? bullet.torsoDamage : bullet.limbDamage;
            const killer = this.bots.find((b) => b.id === bullet.ownerId) ?? null;
            const dist = Math.round(distance3D(bullet.muzzleOrigin, res.point));
            this.audio.play('bullet_whizz', 0.65);
            const killed = this.player.takeDamage(dmg);
            if (killed) {
              this.handlePlayerEliminated(killer, dist, res.part === 'head');
            }
            bullet.alive = false;
            break;
          }
        }

        // Check terrain & solid obstacle collision
        const envHit = this.terrain.raycastSegment(prev, next, 2);
        if (envHit) {
          this.spawnImpact(envHit.point, envHit.surface === 'snow' ? '#dce5ef' : '#9e9278');
          if (this.config.mode === 'range' && bullet.isPlayerOwned) {
            const d = Math.round(distance3D(bullet.muzzleOrigin, envHit.point));
            this.rangeLastHitText = `IMPACT at ${d}m (${envHit.surface})`;
          }
          bullet.alive = false;
          break;
        }
      }
    }

    for (let i = this.bullets.length - 1; i >= 0; i--) {
      if (!this.bullets[i].alive) this.bullets.splice(i, 1);
    }
  }

  private handleBotEliminated(bot: SniperAI, killerId: string, distance: number, headshot: boolean): void {
    bot.deaths++;
    bot.respawnTimer = 4.0;
    const isPlayer = killerId === 'player';
    const killerBot = this.bots.find((b) => b.id === killerId);
    const killerName = isPlayer ? this.storage.profile.settings.playerName : killerBot?.name ?? 'Sniper';

    if (killerBot) killerBot.kills++;
    if (isPlayer) {
      this.playerKills++;
      if (headshot) this.playerHeadshots++;
      this.playerLongestShot = Math.max(this.playerLongestShot, distance);
      this.storage.profile.kills++;
      if (headshot) this.storage.profile.headshots++;
      this.storage.profile.longestShot = Math.max(this.storage.profile.longestShot, distance);
      this.storage.profile.rifleXp[this.player.rifleId] =
        (this.storage.profile.rifleXp[this.player.rifleId] ?? 0) + GAME_CONFIG.xp.killBase;
      if (this.storage.unlockAchievement('first_kill')) this.matchNewAchievements.push('First Kill Cartridge');
      if (this.storage.profile.headshots >= 3 && this.storage.unlockAchievement('headshot_3')) {
        this.matchNewAchievements.push('Steady Breathing');
      }
      if (distance >= 500 && this.storage.unlockAchievement('shot_500m')) {
        this.matchNewAchievements.push('500 m Compass');
      }
      if (this.config.mode === 'tutorial') this.tutorialBotKilled = true;
      if (this.config.mode === 'tdm') this.scoreAlpha++;
    } else if (killerBot) {
      if (killerBot.team === 1) this.scoreAlpha++;
      if (killerBot.team === 2) this.scoreBravo++;
    }

    this.killFeed.push({
      id: this.killSeq++,
      killerName,
      victimName: bot.name,
      distanceMeters: distance,
      isHeadshot: headshot,
      isPlayerKiller: isPlayer,
      isPlayerVictim: false,
      timestamp: this.elapsedSec
    });
  }

  private handlePlayerEliminated(killer: SniperAI | null, distance: number, headshot: boolean): void {
    this.playerDeaths++;
    this.storage.profile.deaths++;
    if (killer?.team === 2 && this.config.mode === 'tdm') this.scoreBravo++;

    this.killFeed.push({
      id: this.killSeq++,
      killerName: killer ? killer.name : 'Zone Boundary',
      victimName: this.storage.profile.settings.playerName,
      distanceMeters: distance,
      isHeadshot: headshot,
      isPlayerKiller: false,
      isPlayerVictim: true,
      timestamp: this.elapsedSec
    });

    if (killer) {
      this.killcamKiller = killer;
      const rCfg = getRifleConfig(killer.rifleId);
      const camoPreset = getCamoPreset(killer.camoLoadout.body);
      this.killcamInfo = {
        killerName: killer.name,
        distance,
        isHeadshot: headshot,
        rifleName: rCfg.name,
        camoSummary: camoPreset.name,
        remainingSeconds: 4.5
      };
      this.phase = 'killcam';
      this.phaseTimer = 4.5;
    } else {
      this.playerRespawnTimer = 3.5;
      if (this.config.mode === 'battle_royale') this.phase = 'spectate';
    }
  }

  private updateKillcamCamera(dt: number): void {
    this.phaseTimer -= dt;
    if (this.killcamInfo) this.killcamInfo.remainingSeconds = Math.max(0, this.phaseTimer);
    const kPos = this.killcamKiller ? this.killcamKiller.position : this.killcamRemotePos;
    if (kPos) {
      const angle = this.elapsedSec * 0.45;
      this.engine.camera.position.set(kPos.x + Math.cos(angle) * 5.2, kPos.y + 2.4, kPos.z + Math.sin(angle) * 5.2);
      this.engine.camera.lookAt(kPos.x, kPos.y + 0.6, kPos.z);
    }
    if (this.phaseTimer <= 0) this.skipKillcam();
  }

  private updateSpectateCamera(_dt: number): void {
    const targets: { name: string; pos: THREE.Vector3 }[] = [];
    for (const r of this.remotePlayers.values()) {
      if (r.alive) targets.push({ name: r.name, pos: r.position });
    }
    for (const b of this.bots) {
      if (b.alive) targets.push({ name: b.name, pos: b.position });
    }
    if (targets.length === 0) return;
    const tgt = targets[this.spectateIdx % targets.length];
    const a = this.elapsedSec * 0.28;
    this.engine.camera.position.set(
      tgt.pos.x + Math.cos(a) * 5.8,
      tgt.pos.y + 2.6,
      tgt.pos.z + Math.sin(a) * 5.8
    );
    this.engine.camera.lookAt(tgt.pos.x, tgt.pos.y + 0.7, tgt.pos.z);
  }

  private updateCTFFlags(): void {
    for (const flag of this.flags) {
      if (flag.carrierId === null) {
        // Check pickup by opposing team
        if (this.player.alive && this.player.team !== flag.team && this.player.position.distanceTo(flag.position) < 2.6) {
          flag.carrierId = 'player';
        }
        // Check capture by returning to own base
      } else if (flag.carrierId === 'player') {
        if (!this.player.alive) {
          flag.carrierId = null;
          flag.position.copy(flag.basePos);
        } else {
          flag.position.copy(this.player.position).add(new THREE.Vector3(0, 1.4, 0));
          const ownBase = this.mapBuilder.flagBases[this.player.team as 1 | 2];
          if (this.player.position.distanceTo(ownBase) < 4.5) {
            this.scoreAlpha++;
            flag.carrierId = null;
            flag.position.copy(flag.basePos);
            this.audio.play('trinket_find', 0.9);
            this.storage.unlockAchievement('ctf_cap');
          }
        }
      }
      flag.mesh.position.copy(flag.position);
    }
  }

  private updateTutorialProgress(): void {
    if (this.tutorialStep === 0 && this.player.stance === 'prone' && this.player.concealment.total >= 0.72) {
      this.tutorialStep = 1;
      this.audio.play('trinket_find', 0.7);
    } else if (this.tutorialStep === 1 && this.player.opticMode === 'binoculars' && (this.player.rangefinderDistance ?? 0) > 60) {
      this.tutorialTargetRanged = true;
      this.tutorialStep = 2;
      this.audio.play('trinket_find', 0.7);
    } else if (this.tutorialStep === 2 && this.tutorialTargetHit) {
      this.tutorialStep = 3;
      this.audio.play('trinket_find', 0.7);
    } else if (this.tutorialStep === 3 && this.tutorialBotKilled) {
      this.storage.profile.tutorialCompleted = true;
      this.storage.unlockAchievement('tutorial_grad');
      this.finishMatch(true, 'Tutorial Complete — You are ready for the hunt!');
    }
    void this.tutorialTargetRanged;
  }

  private checkMatchEnd(): void {
    if (this.phase === 'ended' || this.config.mode === 'range' || this.config.mode === 'tutorial') return;

    if (this.config.mode === 'battle_royale') {
      const aliveBots = this.bots.filter((b) => b.alive).length;
      const aliveRemotes = Array.from(this.remotePlayers.values()).filter((r) => r.alive).length;
      const aliveOthers = aliveBots + aliveRemotes;
      if (this.player.alive && aliveOthers === 0 && (this.bots.length + this.remotePlayers.size) > 0) {
        this.storage.profile.brWins++;
        this.storage.profile.brMatches++;
        if (this.storage.unlockAchievement('last_standing')) this.matchNewAchievements.push('Last One Standing Tag');
        this.finishMatch(true, 'Last Sniper Standing');
      } else if (!this.player.alive && (this.phase === 'spectate' || aliveOthers <= 1)) {
        this.storage.profile.brMatches++;
        this.finishMatch(false, 'Eliminated from Round');
      }
    } else if (this.config.mode === 'deathmatch') {
      if (this.playerKills >= GAME_CONFIG.matchDefaults.deathmatch.scoreLimit || this.roundTimer <= 0) {
        const won = this.playerKills >= Math.max(0, ...this.bots.map((b) => b.kills));
        this.storage.profile.dmMatches++;
        if (won) {
          this.storage.profile.dmWins++;
          this.storage.unlockAchievement('dm_winner');
        }
        this.finishMatch(won, won ? 'Deathmatch Victory' : 'Match Time Expired');
      }
    } else if (this.config.mode === 'tdm' && (this.scoreAlpha >= 20 || this.scoreBravo >= 20 || this.roundTimer <= 0)) {
      this.finishMatch(this.scoreAlpha >= this.scoreBravo, this.scoreAlpha >= this.scoreBravo ? 'Alpha Squad Victory' : 'Bravo Squad Victory');
    } else if (this.config.mode === 'ctf' && (this.scoreAlpha >= 3 || this.scoreBravo >= 3 || this.roundTimer <= 0)) {
      this.finishMatch(this.scoreAlpha >= this.scoreBravo, this.scoreAlpha >= this.scoreBravo ? 'Flag Capture Victory' : 'Match Ended');
    }
  }

  private finishMatch(victory: boolean, reason: string): void {
    this.phase = 'ended';
    const xp =
      this.playerKills * GAME_CONFIG.xp.killBase +
      this.playerHeadshots * GAME_CONFIG.xp.headshotBonus +
      Math.floor(this.playerLongestShot / 100) * GAME_CONFIG.xp.longRangeBonusPer100m +
      (victory ? GAME_CONFIG.xp.winBonus : 0);
    this.storage.addXp(xp);
    const aliveOthers = this.bots.filter((b) => b.alive).length;
    this.onMatchEnd?.({
      victory,
      mode: this.config.mode,
      mapName: this.mapConfig.name,
      placement: victory ? 1 : aliveOthers + 1,
      totalParticipants: this.bots.length + 1,
      kills: this.playerKills,
      headshots: this.playerHeadshots,
      longestShot: this.playerLongestShot,
      xpEarned: xp,
      reason,
      newAchievements: this.matchNewAchievements
    });
  }

  private addTracerSegment(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }, color: string, life: number): void {
    const geo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(a.x, a.y, a.z),
      new THREE.Vector3(b.x, b.y, b.z)
    ]);
    const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.72 });
    const line = new THREE.Line(geo, mat);
    this.worldGroup.add(line);
    this.tracerLines.push({ line, life });
  }

  private spawnImpact(pos: { x: number; y: number; z: number }, color: string): void {
    const geo = new THREE.BoxGeometry(0.16, 0.16, 0.16);
    const mat = new THREE.MeshBasicMaterial({ color });
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(pos.x, pos.y, pos.z);
      this.worldGroup.add(m);
      this.impacts.push({
        mesh: m,
        vel: new THREE.Vector3((Math.random() - 0.5) * 6, 2 + Math.random() * 4, (Math.random() - 0.5) * 6),
        life: 0.45 + Math.random() * 0.25
      });
    }
  }

  private updateParticles(dt: number): void {
    for (let i = this.tracerLines.length - 1; i >= 0; i--) {
      const t = this.tracerLines[i];
      t.life -= dt;
      if (t.life <= 0) {
        this.worldGroup.remove(t.line);
        t.line.geometry.dispose();
        (t.line.material as THREE.Material).dispose();
        this.tracerLines.splice(i, 1);
      } else {
        (t.line.material as THREE.LineBasicMaterial).opacity = Math.min(0.75, t.life * 2.5);
      }
    }

    for (let i = this.impacts.length - 1; i >= 0; i--) {
      const p = this.impacts[i];
      p.life -= dt;
      p.vel.y -= 12 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      if (p.life <= 0) {
        this.worldGroup.remove(p.mesh);
        this.impacts.splice(i, 1);
      }
    }
  }

  private findNearbyTrinket() {
    for (const t of this.mapBuilder.trinkets) {
      if (!t.collected && this.player.position.distanceTo(t.position) < 3.6) return t;
    }
    return null;
  }

  getHudSnapshot(): HudSnapshot {
    const cfg = getRifleConfig(this.player.rifleId);
    const nearby = this.findNearbyTrinket();
    const tutorialTexts = [
      '1/4 · Press TAB (or G) to match your camo, then Z/Ctrl to go prone in tall grass (>72% concealment).',
      '2/4 · Press B (or 2) for Rangefinder Binoculars and scan past 60m to measure target distance.',
      '3/4 · Press RMB for Sniper Scope, adjust zeroing (PgUp/PgDn), and hit the distant red target stand.',
      '4/4 · Locate and eliminate the concealed patrol sniper to graduate!'
    ];

    const flags: FlagHudState[] = this.flags.map((f) => ({
      team: f.team,
      worldX: f.position.x,
      worldY: f.position.y,
      worldZ: f.position.z,
      carrierName: f.carrierId === 'player' ? this.storage.profile.settings.playerName : f.carrierId,
      distance: Math.round(this.player.position.distanceTo(f.position)),
      isAtBase: f.carrierId === null
    }));

    return {
      mode: this.config.mode,
      mapId: this.mapConfig.id,
      mapName: this.mapConfig.name,
      phase: this.phase,
      phaseTimer: Math.max(0, this.phaseTimer),
      roundTimer: this.roundTimer,
      zoneStage: this.zone.stageIndex + 1,
      zoneShrinking: this.zone.shrinking,
      zoneCountdown: Math.max(0, this.zone.timer),
      inSafeZone: this.zone.isInside(this.player.position.x, this.player.position.z),
      distanceToSafe: Math.max(0, Math.round(this.zone.distanceToEdge(this.player.position.x, this.player.position.z))),
      aliveCount:
        this.bots.filter((b) => b.alive).length +
        Array.from(this.remotePlayers.values()).filter((r) => r.alive).length +
        (this.player.alive ? 1 : 0),
      totalCount: this.bots.length + this.remotePlayers.size + 1,
      scoreAlpha: this.scoreAlpha,
      scoreBravo: this.scoreBravo,
      playerKills: this.playerKills,
      playerDeaths: this.playerDeaths,
      health: Math.round(this.player.health),
      maxHealth: this.player.maxHealth,
      stamina: Math.round(this.player.stamina),
      maxStamina: this.player.maxStamina,
      breath: Math.round(this.player.breath),
      maxBreath: this.player.maxBreath,
      holdingBreath: this.player.holdingBreath,
      stance: this.player.stance,
      speed: this.player.speed,
      submergedWarning: this.player.submergedWarning,
      onLadder: this.player.onLadder,
      headingDeg: (((-this.player.yaw * 180) / Math.PI) % 360 + 360) % 360,
      opticMode: this.player.opticMode,
      zoomLevel: this.player.getZoomLevel(),
      zeroingMeters: this.player.getZeroingMeters(),
      nvgActive: this.player.nvgActive,
      rifleId: this.player.rifleId,
      rifleName: cfg.name,
      ammoInMag: this.player.ammoInMag,
      magSize: this.player.magSize,
      reserveAmmo: this.player.reserveAmmo,
      reloading: this.player.reloading,
      boltProgress: this.player.boltTimer > 0 ? 1 - this.player.boltTimer / this.player.boltDuration : 0,
      windSpeed: this.windSpeed,
      windDirRad: this.windDirRad,
      rangefinderDistance: this.player.rangefinderDistance,
      rangefinderSurface: this.player.rangefinderSurface,
      rangefinderBearing: this.player.rangefinderBearing,
      rangefinderElevDeg: this.player.rangefinderElevDeg,
      swayOffsetX: this.player.swayOffsetX,
      swayOffsetY: this.player.swayOffsetY,
      concealment: this.player.concealment,
      uavActive: this.uavActive,
      uavWarningSeconds: !this.uavActive && this.uavTimer <= 8 ? Math.ceil(this.uavTimer) : 0,
      uavNextIn: Math.max(0, Math.ceil(this.uavTimer)),
      nearbyTrinketName: nearby ? nearby.name : null,
      killFeed: this.killFeed,
      tutorialStep: this.tutorialStep,
      tutorialText: tutorialTexts[this.tutorialStep] ?? '',
      tutorialProgress: `${this.tutorialStep}/4`,
      rangeHitsCount: this.storage.profile.rangeTargetsHit.length,
      rangeLastHitText: this.rangeLastHitText,
      rangeTracerEnabled: this.rangeTracerEnabled,
      killcamInfo: this.killcamInfo,
      spectateTargetName: this.bots.filter((b) => b.alive)[this.spectateIdx % Math.max(1, this.bots.filter((b) => b.alive).length)]?.name ?? null,
      hitMarker: this.hitMarker,
      damageFlash: this.player.getDamageFlash(),
      flags,
      fps: this.fpsValue
    };
  }

  dispose(): void {
    this.mpUnsubs.forEach((fn) => fn());
    this.mpUnsubs.length = 0;
    this.engine.scene.remove(this.worldGroup);
  }
}
