import * as THREE from 'three';
import { getRifleConfig } from '../core/ConfigData';
import { computeZeroingPitch, distance3D } from '../physics/Ballistics';
import { getWeatherAudioMasking } from '../core/AudioManager';
import {
  computeConcealment,
  computeSpottingChance,
  getBestCamoForSurface,
  getEnvironmentVisibilityFactor,
  makeUniformCamo
} from '../physics/Concealment';
import type {
  CamoLoadout,
  ConcealmentBreakdown,
  PlayerRole,
  RifleId,
  Stance,
  TeamId,
  TimeOfDay,
  Vec3,
  WeatherType
} from '../types/game';
import type { FoliageSystem } from '../world/FoliageSystem';
import type { TerrainSystem } from '../world/TerrainSystem';
import type { ZoneSystem } from '../world/ZoneSystem';
import { GhillieCharacter } from './GhillieCharacter';
import type { FireEvent } from './PlayerController';

type AIState = 'move_to_cover' | 'hide_scan' | 'aiming' | 'relocate';

export interface AITargetCandidate {
  id: string;
  position: Vec3;
  eyePos: Vec3;
  team: TeamId;
  concealment: ConcealmentBreakdown;
  isScoped: boolean;
  alive: boolean;
}

export class SniperAI {
  readonly id: string;
  readonly name: string;
  readonly character: GhillieCharacter;
  position = new THREE.Vector3();
  yaw = 0;
  stance: Stance = 'crouch';
  team: TeamId = 0;
  role: PlayerRole = 'none';
  health = 100;
  alive = true;
  rifleId: RifleId = 'm24';
  camoLoadout: CamoLoadout;
  isAiming = false;
  kills = 0;
  deaths = 0;
  respawnTimer = 0;
  shotExposure = 0;
  speed = 0;

  private state: AIState = 'move_to_cover';
  private targetPos = new THREE.Vector3();
  private stateTimer = 0;
  private aimTimer = 0;
  private boltTimer = 0;
  private lastKnownEnemyPos: THREE.Vector3 | null = null;
  private scanYawCenter = 0;
  private difficulty: 'rookie' | 'hunter' | 'ghost';

  constructor(
    id: string,
    name: string,
    character: GhillieCharacter,
    difficulty: 'rookie' | 'hunter' | 'ghost',
    team: TeamId = 0
  ) {
    this.id = id;
    this.name = name;
    this.character = character;
    this.difficulty = difficulty;
    this.team = team;
    this.camoLoadout = makeUniformCamo('dry_grass');
  }

  spawnAt(x: number, y: number, z: number, terrain: TerrainSystem, zone: ZoneSystem): void {
    this.position.set(x, y, z);
    this.yaw = Math.atan2(-x, -z);
    this.health = 100;
    this.alive = true;
    this.stance = 'crouch';
    this.isAiming = false;
    this.boltTimer = 0;
    this.aimTimer = 0;
    this.shotExposure = 0;
    this.respawnTimer = 0;
    this.character.root.visible = true;
    this.character.root.position.copy(this.position);

    // Match initial camo to local terrain surface (skilled bots match better!)
    const surf = terrain.getSurfaceType(x, z, y);
    const best = getBestCamoForSurface(surf);
    this.camoLoadout = makeUniformCamo(best);
    if (this.difficulty === 'rookie') {
      this.camoLoadout.head = 'dry_grass';
      this.camoLoadout.legs = 'forest_dirt';
    }
    this.character.applyCamoLoadout(this.camoLoadout);
    this.pickCoverDestination(terrain, zone);
  }

  hearShot(pos: Vec3, radius: number, weather: WeatherType = 'clear'): void {
    if (!this.alive) return;
    const maskedRadius = radius * (1 - getWeatherAudioMasking(weather) * 0.45);
    if (distance3D(this.position, pos) <= maskedRadius) {
      this.lastKnownEnemyPos = new THREE.Vector3(pos.x, pos.y, pos.z);
      if (this.state === 'hide_scan') {
        this.scanYawCenter = Math.atan2(-(pos.x - this.position.x), -(pos.z - this.position.z));
      }
    }
  }

  hearNoise(pos: Vec3, radius: number, weather: WeatherType = 'clear'): void {
    if (!this.alive) return;
    const maskedRadius = radius * (1 - getWeatherAudioMasking(weather));
    if (distance3D(this.position, pos) <= maskedRadius) {
      this.lastKnownEnemyPos = new THREE.Vector3(pos.x, pos.y, pos.z);
      if (this.state === 'hide_scan') {
        this.scanYawCenter = Math.atan2(-(pos.x - this.position.x), -(pos.z - this.position.z));
      }
    }
  }

  takeDamage(amount: number): boolean {
    if (!this.alive) return false;
    this.health = Math.max(0, this.health - amount);
    if (this.health <= 0) {
      this.alive = false;
      this.isAiming = false;
      return true;
    }
    this.state = 'relocate';
    this.stateTimer = 4.0;
    return false;
  }

  getConcealment(
    terrain: TerrainSystem,
    foliage: FoliageSystem,
    weather: WeatherType = 'clear',
    timeOfDay: TimeOfDay = 'day'
  ): ConcealmentBreakdown {
    const shade = Math.max(
      foliage.getShadeFactor(this.position.x, this.position.z),
      timeOfDay === 'night' ? 0.88 : timeOfDay === 'dusk' ? 0.56 : timeOfDay === 'overcast' || timeOfDay === 'morning' ? 0.42 : 0.08
    );
    return computeConcealment({
      loadout: this.camoLoadout,
      surface: terrain.getSurfaceType(this.position.x, this.position.z, this.position.y),
      stance: this.stance,
      speed: this.speed,
      foliageDensity: foliage.getFoliageDensityAt(this.position.x, this.position.z),
      shotExposure: this.shotExposure,
      glareExposure: this.isAiming ? 0.7 : 0,
      shadowFactor: shade,
      weatherVisibility: getEnvironmentVisibilityFactor(weather, timeOfDay)
    });
  }

  update(
    dt: number,
    elapsedSec: number,
    terrain: TerrainSystem,
    foliage: FoliageSystem,
    zone: ZoneSystem,
    candidates: AITargetCandidate[],
    observerPos: THREE.Vector3,
    canFight: boolean,
    weather: WeatherType = 'clear',
    timeOfDay: TimeOfDay = 'day'
  ): FireEvent | null {
    this.shotExposure = Math.max(0, this.shotExposure - dt * 0.45);
    if (!this.alive) {
      this.character.updateAnimation(dt, this.stance, 0, 0, false, 0, false);
      this.character.updateScopeGlare(observerPos, false);
      return null;
    }

    if (this.boltTimer > 0) this.boltTimer = Math.max(0, this.boltTimer - dt);
    this.stateTimer -= dt;

    // Force relocation if outside safe zone!
    if (zone.active && !zone.isInside(this.position.x, this.position.z) && this.state !== 'move_to_cover') {
      this.pickCoverDestination(terrain, zone, foliage);
      this.state = 'move_to_cover';
    }

    let fireEvent: FireEvent | null = null;
    const eyePos = this.character.getEyeWorldPosition();

    // Detection check using computeSpottingChance() + TRUE foliage LOS obstruction + weather visibility!
    let spottedTarget: AITargetCandidate | null = null;
    let bestScore = -1;
    const weatherVis = getEnvironmentVisibilityFactor(weather, timeOfDay);
    if (canFight && this.role !== 'hider') {
      const diffThresh = this.difficulty === 'ghost' ? 0.14 : this.difficulty === 'hunter' ? 0.22 : 0.34;
      for (const c of candidates) {
        if (!c.alive || c.id === this.id) continue;
        if (this.team !== 0 && c.team === this.team) continue;
        const dist = distance3D(eyePos, c.eyePos);
        if (dist > 290 * weatherVis) continue;

        // 1. Real foliage obstruction check through bushes, brambles, thorn shrubs, saplings & reeds!
        const foliageOcc = foliage.getFoliageObstruction(
          { x: eyePos.x, y: eyePos.y, z: eyePos.z },
          c.eyePos
        );
        const effConc = Math.max(0.02, c.concealment.total - (c.isScoped ? 0.16 : 0));
        const spotChance = computeSpottingChance(effConc, dist, 'scope', foliageOcc, weatherVis);
        if (spotChance < diffThresh) continue;

        // 2. Solid terrain / building / boulder / log / tree trunk LOS check
        const blocked = terrain.raycastSegment(
          { x: eyePos.x, y: eyePos.y, z: eyePos.z },
          c.eyePos,
          12
        );
        if (blocked && blocked.t < 0.93) continue;

        if (spotChance > bestScore) {
          bestScore = spotChance;
          spottedTarget = c;
        }
      }
    }

    if (spottedTarget && this.state !== 'relocate') {
      this.state = 'aiming';
      this.isAiming = true;
      this.speed = 0;
      const dx = spottedTarget.eyePos.x - this.position.x;
      const dz = spottedTarget.eyePos.z - this.position.z;
      const desiredYaw = Math.atan2(-dx, -dz);
      this.yaw = lerpAngle(this.yaw, desiredYaw, Math.min(1, dt * 3.8));
      this.stance = 'prone';
      this.aimTimer += dt;

      // Telegraph ADS with visible scope glare so attentive players can spot & counter-snipe!
      const reqAimTime = this.difficulty === 'ghost' ? 1.1 : this.difficulty === 'hunter' ? 1.8 : 2.6;
      if (this.aimTimer >= reqAimTime && this.boltTimer <= 0) {
        this.aimTimer = 0;
        fireEvent = this.fireAt(eyePos, spottedTarget.eyePos);
        this.state = 'relocate';
        this.stateTimer = 3.5;
        this.pickCoverDestination(terrain, zone);
      }
    } else {
      this.aimTimer = 0;
      this.isAiming = false;

      if (this.state === 'move_to_cover' || this.state === 'relocate') {
        const dx = this.targetPos.x - this.position.x;
        const dz = this.targetPos.z - this.position.z;
        const d = Math.hypot(dx, dz);
        if (d < 3.0 || (this.state === 'relocate' && this.stateTimer <= 0)) {
          this.state = 'hide_scan';
          this.stateTimer = 8 + Math.random() * 10;
          this.stance = 'prone';
          this.scanYawCenter = this.yaw;
          this.speed = 0;
          // Adapt camo to new hiding spot!
          const surf = terrain.getSurfaceType(this.position.x, this.position.z, this.position.y);
          this.camoLoadout = makeUniformCamo(getBestCamoForSurface(surf));
          this.character.applyCamoLoadout(this.camoLoadout);
        } else {
          const moveSpd = this.state === 'relocate' ? 3.8 : 2.8;
          this.speed = moveSpd;
          this.stance = this.state === 'relocate' ? 'stand' : 'crouch';
          this.yaw = lerpAngle(this.yaw, Math.atan2(-dx, -dz), Math.min(1, dt * 4));
          const nx = this.position.x + (dx / d) * moveSpd * dt;
          const nz = this.position.z + (dz / d) * moveSpd * dt;
          const res = terrain.resolveHorizontalCollision(nx, this.position.y, nz, 0.36, 1.5);
          this.position.x = res.x;
          this.position.z = res.z;
          this.position.y = terrain.getHeight(this.position.x, this.position.z, this.position.y);
        }
      } else {
        // Hide still & scan horizon patiently!
        this.speed = 0;
        this.stance = 'prone';
        if (this.lastKnownEnemyPos) {
          this.scanYawCenter = Math.atan2(
            -(this.lastKnownEnemyPos.x - this.position.x),
            -(this.lastKnownEnemyPos.z - this.position.z)
          );
          this.lastKnownEnemyPos = null;
        }
        this.yaw = this.scanYawCenter + Math.sin(elapsedSec * 0.42 + this.position.x * 0.1) * 0.85;
        if (this.stateTimer <= 0) {
          this.pickCoverDestination(terrain, zone);
          this.state = 'move_to_cover';
        }
      }
    }

    this.character.root.position.copy(this.position);
    this.character.root.rotation.y = this.yaw;
    this.character.alignToSlope(terrain.getNormal(this.position.x, this.position.z), dt);
    this.character.updateAnimation(dt, this.stance, this.speed, 0, false, this.boltTimer > 0 ? 0.5 : 0, true);
    this.character.updateScopeGlare(observerPos, this.isAiming);
    return fireEvent;
  }

  private pickCoverDestination(terrain: TerrainSystem, zone: ZoneSystem, foliage?: FoliageSystem): void {
    const r = Math.max(20, zone.active ? zone.currentRadius * 0.8 : 190);
    let bestX = 0;
    let bestZ = 0;
    let bestDensity = -1;
    for (let i = 0; i < 6; i++) {
      const a = Math.random() * Math.PI * 2;
      const rad = Math.sqrt(Math.random()) * r;
      const tx = zone.centerX + Math.cos(a) * rad;
      const tz = zone.centerZ + Math.sin(a) * rad;
      const d = foliage ? foliage.getFoliageDensityAt(tx, tz) : 0;
      if (d > bestDensity) {
        bestDensity = d;
        bestX = tx;
        bestZ = tz;
      }
    }
    const ty = terrain.getGroundHeight(bestX, bestZ);
    this.targetPos.set(bestX, ty, bestZ);
  }

  private fireAt(eye: Vec3, target: Vec3): FireEvent {
    const cfg = getRifleConfig(this.rifleId);
    this.boltTimer = cfg.boltTime * 1.45;
    this.shotExposure = 1.0;
    this.character.rifle.triggerMuzzleFlash(false);

    const dist = distance3D(eye, target);
    const pitch = computeZeroingPitch(dist, cfg.muzzleVelocity, 9.81);
    const spread = this.difficulty === 'ghost' ? 0.008 : this.difficulty === 'hunter' ? 0.017 : 0.032;

    const dir = new THREE.Vector3(target.x - eye.x, target.y - eye.y, target.z - eye.z).normalize();
    dir.y += Math.sin(pitch) * 0.92;
    dir.x += (Math.random() - 0.5) * spread;
    dir.y += (Math.random() - 0.5) * spread;
    dir.z += (Math.random() - 0.5) * spread;
    dir.normalize();

    return {
      origin: { x: eye.x + dir.x * 0.6, y: eye.y + dir.y * 0.6, z: eye.z + dir.z * 0.6 },
      velocity: {
        x: dir.x * cfg.muzzleVelocity,
        y: dir.y * cfg.muzzleVelocity,
        z: dir.z * cfg.muzzleVelocity
      },
      headDamage: cfg.headDamage * 0.85,
      torsoDamage: this.difficulty === 'rookie' ? 38 : this.difficulty === 'hunter' ? 52 : 70,
      limbDamage: 28,
      suppressed: false,
      hearRadius: 260
    };
  }
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return a + diff * t;
}
