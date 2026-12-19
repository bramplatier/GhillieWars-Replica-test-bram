import * as THREE from 'three';
import './ui/styles.css';
import { AssetLoader } from './core/AssetLoader';
import { AudioManager } from './core/AudioManager';
import { getMapConfig } from './core/ConfigData';
import { Engine } from './core/Engine';
import { InputManager } from './core/InputManager';
import { StorageManager } from './core/StorageManager';
import { VoiceChatManager } from './core/VoiceChatManager';
import { GhillieCharacter } from './entities/GhillieCharacter';
import { MatchManager } from './modes/MatchManager';
import { MultiplayerClient } from './modes/MultiplayerClient';
import { CustomizeScreen } from './ui/CustomizeScreen';
import { MainMenu } from './ui/MainMenu';
import { OpticsOverlay } from './ui/OpticsOverlay';
import { QuickCamoOverlay } from './ui/QuickCamoOverlay';
import { TacticalHUD } from './ui/TacticalHUD';
import { TacticalMapOverlay } from './ui/TacticalMapOverlay';
import type { MapId, MatchConfig, MatchSummary, RoundVoteState } from './types/game';
import { FoliageSystem } from './world/FoliageSystem';
import { MapBuilder } from './world/MapBuilder';
import { TerrainSystem } from './world/TerrainSystem';

type AppState = 'menu' | 'customize' | 'playing';

class GhillieWarsApp {
  private readonly engine: Engine;
  private readonly input: InputManager;
  private readonly audio: AudioManager;
  private readonly storage: StorageManager;
  private readonly assetLoader: AssetLoader;
  private readonly mp: MultiplayerClient;
  private readonly voice: VoiceChatManager;
  private readonly uiRoot: HTMLElement;
  private readonly optics: OpticsOverlay;
  private readonly hud: TacticalHUD;
  private readonly mapOverlay: TacticalMapOverlay;
  private readonly quickCamo: QuickCamoOverlay;
  private mainMenu!: MainMenu;
  private customize!: CustomizeScreen;

  private dioramaGroup = new THREE.Group();
  private dioramaFoliage: FoliageSystem | null = null;
  private match: MatchManager | null = null;
  private state: AppState = 'menu';
  private paused = false;
  private scoreboardOpen = false;
  private chatOpen = false;
  private activeVote: RoundVoteState | null = null;
  private pauseEl: HTMLDivElement;
  private summaryEl: HTMLDivElement;
  private scoreboardEl: HTMLDivElement;
  private chatInputEl: HTMLInputElement;
  private lastTime = performance.now();
  private elapsedSec = 0;

  constructor() {
    const gameCanvas = document.getElementById('game-canvas') as HTMLCanvasElement;
    const opticsCanvas = document.getElementById('optics-canvas') as HTMLCanvasElement;
    this.uiRoot = document.getElementById('ui-root')!;

    this.engine = new Engine(gameCanvas);
    this.assetLoader = new AssetLoader();
    this.assetLoader.setMaxAnisotropy(this.engine.renderer.capabilities.getMaxAnisotropy());
    this.input = new InputManager(gameCanvas);
    this.audio = new AudioManager();
    this.storage = new StorageManager();
    this.mp = new MultiplayerClient();
    this.voice = new VoiceChatManager(this.mp);

    this.optics = new OpticsOverlay(opticsCanvas);
    this.hud = new TacticalHUD(this.uiRoot);
    this.hud.setVisible(false);

    this.mapOverlay = new TacticalMapOverlay(this.uiRoot);
    this.quickCamo = new QuickCamoOverlay(
      this.uiRoot,
      (nextLoadout) => {
        this.storage.profile.camoLoadout = nextLoadout;
        this.storage.save();
        this.match?.player.setCamo(nextLoadout);
      },
      () => {
        if (this.state === 'playing' && !this.paused) this.input.requestPointerLock();
      }
    );

    this.pauseEl = document.createElement('div');
    this.pauseEl.className = 'modal-backdrop';
    this.pauseEl.style.display = 'none';
    this.uiRoot.appendChild(this.pauseEl);

    this.summaryEl = document.createElement('div');
    this.summaryEl.className = 'modal-backdrop';
    this.summaryEl.style.display = 'none';
    this.uiRoot.appendChild(this.summaryEl);

    this.scoreboardEl = document.createElement('div');
    this.scoreboardEl.className = 'modal-backdrop';
    this.scoreboardEl.style.display = 'none';
    this.uiRoot.appendChild(this.scoreboardEl);

    this.chatInputEl = document.createElement('input');
    this.chatInputEl.type = 'text';
    this.chatInputEl.maxLength = 140;
    this.chatInputEl.placeholder = 'Say something to the lobby... (Enter to send, Esc to cancel)';
    this.chatInputEl.style.cssText = 'position:fixed;bottom:112px;left:20px;width:320px;display:none;z-index:40;background:rgba(12,16,13,0.92);border:1px solid var(--khaki);color:var(--cream);padding:6px 10px;border-radius:4px;font-size:12px;';
    this.uiRoot.appendChild(this.chatInputEl);
    this.chatInputEl.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        this.match?.sendChatMessage(this.chatInputEl.value);
        this.closeChat();
      } else if (e.key === 'Escape') {
        this.closeChat();
      }
    });

    // Live 5-Player Map Voting & Auto-Reconnect events
    this.mp.on('round_over', (msg) => {
      this.activeVote = (msg.voteState as RoundVoteState | undefined) ?? null;
      if (this.state === 'playing' && this.activeVote) this.renderVoteModal();
    });
    this.mp.on('vote_update', (msg) => {
      this.activeVote = (msg.voteState as RoundVoteState | undefined) ?? null;
      if (this.state === 'playing' && this.activeVote) this.renderVoteModal();
    });
    this.mp.on('disconnected', () => {
      if (this.state === 'playing' && this.match?.config.isMultiplayer) {
        this.showToast('Connection lost — attempting reconnect...');
        window.setTimeout(async () => {
          if (!this.mp.connected && this.state === 'playing') {
            const ok = await this.mp.connectSmart(this.storage.profile.settings.serverUrl);
            if (ok) this.mp.reconnectWithStoredToken();
          }
        }, 2500);
      }
    });

    // Click game canvas to lock pointer during active play
    gameCanvas.addEventListener('click', () => {
      this.audio.unlock();
      if (this.state === 'playing' && !this.isOverlayOpen()) {
        this.input.requestPointerLock();
      }
    });

    this.boot();
  }

  private async boot(): Promise<void> {
    await this.assetLoader.preloadAll();
    this.applySettings();
    this.buildMenuDiorama();

    this.mainMenu = new MainMenu(this.uiRoot, this.storage, this.mp, {
      onStartMatch: (cfg) => this.startMatch(cfg),
      onOpenCustomize: () => this.openCustomize(),
      onSettingsChanged: () => this.applySettings()
    });

    this.customize = new CustomizeScreen(this.uiRoot, this.assetLoader, this.storage, () => {
      this.returnToMenu();
    });
    this.engine.scene.add(this.customize.sceneGroup);

    this.lastTime = performance.now();
    requestAnimationFrame(this.loop);

    // Auto-join 5-player room when opened via ?room=XXXXXX invite link!
    const roomParam = new URLSearchParams(location.search).get('room');
    if (roomParam && roomParam.trim().length >= 4) {
      this.mainMenu.openMultiplayerAndJoin(roomParam.trim().toUpperCase());
    }
  }

  /**
   * Builds a lush live 3D Forest Ravine sniper diorama evoking the official Steam header!
   */
  private buildMenuDiorama(): void {
    const forestCfg = getMapConfig('forest_ravine');
    this.engine.applyAtmosphere(forestCfg, 'day', false);

    const terrain = new TerrainSystem(forestCfg, this.assetLoader, this.engine.heightFogUniforms);
    const foliage = new FoliageSystem(terrain, forestCfg, this.assetLoader, 1.0, this.engine.heightFogUniforms);
    const builder = new MapBuilder(terrain, foliage, forestCfg, this.assetLoader, [], this.engine.sunDirection);
    this.dioramaFoliage = foliage;

    // Hidden organic ghillie sniper nestled beside jagged boulders in thick dry reeds & wildflowers!
    const sniper = new GhillieCharacter(this.assetLoader, {
      head: 'dry_grass',
      body: 'dry_grass',
      hands: 'dry_grass',
      legs: 'forest_moss',
      feet: 'forest_dirt'
    });
    const sy = terrain.getGroundHeight(10, -4);
    sniper.root.position.set(10, sy, -4);
    sniper.root.rotation.y = -0.6;
    sniper.alignToSlope(terrain.getNormal(10, -4), 1);
    sniper.updateAnimation(0.1, 'prone', 0, 0, false, 0, true);

    this.dioramaGroup.add(terrain.mesh, foliage.group, builder.group, sniper.root);
    this.engine.scene.add(this.dioramaGroup);
  }

  private applySettings(): void {
    const s = this.storage.profile.settings;
    this.engine.applyGraphics(s.graphicsQuality, s.shadowsEnabled);
    this.audio.setVolume(s.masterVolume);
    document.body.classList.toggle('bullseye-cursor', s.bullseyeCursor);
    if (s.voiceEnabled && !this.voice.enabled) {
      this.voice.enable().catch(() => {});
    } else if (!s.voiceEnabled && this.voice.enabled) {
      this.voice.disable();
    }
  }

  private isOverlayOpen(): boolean {
    return (
      this.paused ||
      this.scoreboardOpen ||
      this.chatOpen ||
      this.mapOverlay.isVisible() ||
      this.quickCamo.isVisible() ||
      this.summaryEl.style.display === 'flex'
    );
  }

  private closeChat(): void {
    this.chatOpen = false;
    this.chatInputEl.value = '';
    this.chatInputEl.style.display = 'none';
    if (this.state === 'playing' && !this.isOverlayOpen()) this.input.requestPointerLock();
  }

  private renderScoreboard(): void {
    if (!this.match) return;
    const snap = this.match.getHudSnapshot();
    this.scoreboardEl.innerHTML = `
      <div class="modal-box" style="width:560px;">
        <div class="panel-title"><span>${snap.mapName} · ${snap.mode.replace('_', ' ').toUpperCase()}</span><span class="badge">${snap.weather.replace('_', ' ')}</span></div>
        <div style="display:flex;flex-direction:column;gap:6px;">
          ${snap.scoreboard
            .map(
              (r) => `<div class="card ${r.isLocal ? 'selected' : ''}" style="display:flex;justify-content:space-between;align-items:center;padding:8px 12px;">
                <div>
                  <strong>${r.name}</strong>
                  ${r.isBot ? '<span class="badge">BOT</span>' : ''}
                  ${r.team === 1 ? '<span class="badge" style="color:#6ec477">ALPHA</span>' : r.team === 2 ? '<span class="badge" style="color:#e0684f">BRAVO</span>' : ''}
                  ${r.role !== 'none' ? `<span class="badge">${r.role.toUpperCase()}</span>` : ''}
                  ${r.disconnected ? '<span class="badge" style="color:#e09b38">DC</span>' : ''}
                </div>
                <div style="font-family:var(--mono);font-size:12px;">
                  <span style="color:${r.alive ? '#6ec477' : '#d94e34'};margin-right:10px;">${r.alive ? 'ALIVE' : 'OUT'}</span>
                  <span>${r.kills}K / ${r.deaths}D${r.roundWins > 0 ? ` · ${r.roundWins}W` : ''}</span>
                </div>
              </div>`
            )
            .join('')}
        </div>
        <p style="text-align:center;font-size:11px;color:var(--muted);margin:12px 0 0;">Press [F1] or [ESC] to close</p>
      </div>
    `;
  }

  private renderVoteModal(): void {
    const vs = this.activeVote;
    if (!vs) return;
    document.exitPointerLock?.();
    this.summaryEl.style.display = 'flex';
    this.summaryEl.innerHTML = `
      <div class="modal-box" style="width:520px;text-align:center;">
        <div class="badge" style="margin-bottom:8px;">ROUND ${vs.roundNumber} COMPLETE</div>
        <h2 style="margin:4px 0 12px;color:#6ec477;">WINNER: ${vs.winnerName ?? '—'}</h2>
        <div style="font-size:12px;color:var(--khaki);margin-bottom:8px;letter-spacing:1px;">VOTE NEXT MAP (5-PLAYER LOBBY)</div>
        <div class="grid-3" style="margin-bottom:16px;">
          ${vs.candidates
            .map(
              (mId) => `<div class="card ${vs.votes[this.mp.clientId] === mId ? 'selected' : ''}" data-vote-map="${mId}" style="cursor:pointer;">
                <h4>${getMapConfig(mId).name}</h4>
                <p style="color:var(--khaki);font-weight:700;">${vs.counts[mId] ?? 0} vote(s)</p>
              </div>`
            )
            .join('')}
        </div>
        <div style="display:flex;gap:10px;justify-content:center;">
          ${this.mp.isHost ? `<button class="menu-btn primary" id="vote-next" style="width:auto;padding:10px 22px;">Start Next Round</button>` : `<span class="badge">Waiting for Host...</span>`}
          <button class="menu-btn" id="vote-menu" style="width:auto;padding:10px 22px;">Main Menu</button>
        </div>
      </div>
    `;
    this.summaryEl.querySelectorAll('[data-vote-map]').forEach((el) =>
      el.addEventListener('click', () => {
        this.mp.voteMap(el.getAttribute('data-vote-map') as MapId);
      })
    );
    this.summaryEl.querySelector('#vote-next')?.addEventListener('click', () => {
      this.mp.nextRound();
    });
    this.summaryEl.querySelector('#vote-menu')?.addEventListener('click', () => this.returnToMenu());
  }

  private openCustomize(): void {
    this.audio.unlock();
    this.state = 'customize';
    this.mainMenu.setVisible(false);
    this.dioramaGroup.visible = false;
    this.engine.applyAtmosphere(getMapConfig('forest_ravine'), 'day', false);
    this.customize.open();
  }

  private returnToMenu(): void {
    if (this.match) {
      this.match.dispose();
      this.match = null;
    }
    this.paused = false;
    this.scoreboardOpen = false;
    this.chatOpen = false;
    this.activeVote = null;
    this.pauseEl.style.display = 'none';
    this.summaryEl.style.display = 'none';
    this.scoreboardEl.style.display = 'none';
    this.chatInputEl.style.display = 'none';
    this.mapOverlay.hide();
    this.quickCamo.close();
    this.customize.close();
    this.hud.setVisible(false);
    this.input.setGameplayActive(false);

    // Clear optics canvas
    const optCanvas = document.getElementById('optics-canvas') as HTMLCanvasElement;
    optCanvas.getContext('2d')?.clearRect(0, 0, optCanvas.width, optCanvas.height);

    this.state = 'menu';
    this.dioramaGroup.visible = true;
    this.engine.applyAtmosphere(getMapConfig('forest_ravine'), 'day', false);
    this.mainMenu.setVisible(true);
  }

  private startMatch(cfg: MatchConfig): void {
    this.audio.unlock();
    if (this.match) {
      this.match.dispose();
      this.match = null;
    }
    this.dioramaGroup.visible = false;
    this.mainMenu.setVisible(false);
    this.customize.close();
    this.summaryEl.style.display = 'none';
    this.scoreboardEl.style.display = 'none';
    this.scoreboardOpen = false;
    this.activeVote = null;
    this.pauseEl.style.display = 'none';
    this.paused = false;
    this.closeChat();

    this.match = new MatchManager(this.engine, this.assetLoader, this.audio, this.storage, cfg, {
      onMatchEnd: (summary) => this.showMatchSummary(summary),
      onTrinketToast: (name) => this.showToast(`TRINKET DISCOVERED: ${name} (+150 XP)`),
      mp: cfg.isMultiplayer ? this.mp : null
    });

    if (cfg.isMultiplayer && this.voice.enabled && this.mp.currentRoom) {
      this.voice.connectToPeers(this.mp.currentRoom.roster.map((r) => r.id)).catch(() => {});
    }

    this.state = 'playing';
    this.hud.setVisible(true);
    this.input.setGameplayActive(true);
    this.input.requestPointerLock();
  }

  private togglePause(): void {
    this.paused = !this.paused;
    this.pauseEl.style.display = this.paused ? 'flex' : 'none';
    if (this.paused) {
      document.exitPointerLock?.();
      this.pauseEl.innerHTML = `
        <div class="modal-box" style="width:380px;text-align:center;">
          <div class="panel-title" style="justify-content:center;"><span>Paused</span></div>
          <div style="display:flex;flex-direction:column;gap:8px;">
            <button class="menu-btn primary" id="pz-resume">Resume Hunt</button>
            <button class="menu-btn" id="pz-camo">Change Camouflage</button>
            <button class="menu-btn" id="pz-restart">Restart Match</button>
            <button class="menu-btn" id="pz-menu">Return to Menu</button>
          </div>
        </div>
      `;
      this.pauseEl.querySelector('#pz-resume')?.addEventListener('click', () => this.togglePause());
      this.pauseEl.querySelector('#pz-camo')?.addEventListener('click', () => {
        this.togglePause();
        if (this.match) {
          this.quickCamo.open(
            this.match.player.camoLoadout,
            this.match.player.concealment.surface,
            Math.round(this.match.player.concealment.total * 100)
          );
        }
      });
      this.pauseEl.querySelector('#pz-restart')?.addEventListener('click', () => {
        if (this.match) this.startMatch(this.match.config);
      });
      this.pauseEl.querySelector('#pz-menu')?.addEventListener('click', () => this.returnToMenu());
    } else {
      this.input.requestPointerLock();
    }
  }

  private showMatchSummary(summary: MatchSummary): void {
    document.exitPointerLock?.();
    this.summaryEl.style.display = 'flex';
    this.summaryEl.innerHTML = `
      <div class="modal-box" style="width:480px;text-align:center;">
        <div class="badge" style="margin-bottom:8px;">${summary.mode.replace('_', ' ').toUpperCase()} · ${summary.mapName}</div>
        <h2 style="margin:4px 0 6px;font-size:34px;letter-spacing:3px;color:${summary.victory ? '#6ec477' : '#d94e34'}">
          ${summary.victory ? 'VICTORY' : 'ELIMINATED'}
        </h2>
        <p style="margin:0 0 18px;color:var(--muted);font-size:13px;">${summary.reason} · Rank #${summary.placement}/${summary.totalParticipants}</p>
        <div class="grid-3" style="margin-bottom:16px;">
          <div class="card"><h4>Kills</h4><p style="font-size:20px;color:var(--cream)">${summary.kills}</p></div>
          <div class="card"><h4>Headshots</h4><p style="font-size:20px;color:var(--cream)">${summary.headshots}</p></div>
          <div class="card"><h4>XP Earned</h4><p style="font-size:20px;color:var(--khaki)">+${summary.xpEarned}</p></div>
        </div>
        ${summary.newAchievements.length > 0 ? `<div style="margin-bottom:14px;color:var(--khaki);font-size:12px;">Unlocked: ${summary.newAchievements.join(', ')}</div>` : ''}
        <div style="display:flex;gap:10px;justify-content:center;">
          <button class="menu-btn primary" id="sum-rematch" style="width:auto;padding:12px 24px;">Play Again</button>
          <button class="menu-btn" id="sum-menu" style="width:auto;padding:12px 24px;">Main Menu</button>
        </div>
      </div>
    `;
    this.summaryEl.querySelector('#sum-rematch')?.addEventListener('click', () => {
      if (this.match) this.startMatch(this.match.config);
    });
    this.summaryEl.querySelector('#sum-menu')?.addEventListener('click', () => this.returnToMenu());
  }

  private showToast(text: string): void {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = text;
    document.body.appendChild(el);
    window.setTimeout(() => el.remove(), 3400);
  }

  private loop = (now: number): void => {
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.elapsedSec += dt;
    this.engine.updateAtmosphereTime(this.elapsedSec);

    if (this.state === 'menu') {
      // Smooth cinematic orbital camera around hidden dry-grass sniper
      this.dioramaFoliage?.update(this.elapsedSec);
      const a = 0.28 + Math.sin(this.elapsedSec * 0.12) * 0.42;
      const dist = 10.2;
      const tx = 10;
      const tz = -4;
      this.engine.camera.position.set(tx + Math.sin(a) * dist, 4.1, tz + Math.cos(a) * dist);
      this.engine.camera.lookAt(tx, 1.15, tz);
      this.engine.camera.fov = 50;
      this.engine.camera.updateProjectionMatrix();
      this.engine.render();
    } else if (this.state === 'customize') {
      this.customize.update(dt, this.engine.camera);
      this.engine.render();
    } else if (this.state === 'playing' && this.match) {
      // Global in-match toggle keys (skip while typing in chat!)
      if (!this.chatOpen) {
        if (this.input.wasPressed('KeyH')) {
          this.storage.profile.settings.showHud = !this.storage.profile.settings.showHud;
          this.storage.save();
        }
        if (this.input.wasPressed('F1')) {
          this.scoreboardOpen = !this.scoreboardOpen;
          this.scoreboardEl.style.display = this.scoreboardOpen ? 'flex' : 'none';
          if (this.scoreboardOpen) {
            document.exitPointerLock?.();
            this.renderScoreboard();
          } else {
            this.input.requestPointerLock();
          }
        }
        if (this.input.wasPressed('Enter') && !this.paused && !this.quickCamo.isVisible() && !this.mapOverlay.isVisible()) {
          this.chatOpen = true;
          this.chatInputEl.style.display = 'block';
          document.exitPointerLock?.();
          this.chatInputEl.focus();
        }
        if (this.input.wasPressed('KeyM') && !this.paused && !this.quickCamo.isVisible()) {
          this.mapOverlay.toggle(this.match);
          if (this.mapOverlay.isVisible()) document.exitPointerLock?.();
          else this.input.requestPointerLock();
        }
        if ((this.input.wasPressed('Tab') || this.input.wasPressed('KeyG')) && !this.paused && !this.mapOverlay.isVisible()) {
          if (this.quickCamo.isVisible()) {
            this.quickCamo.close();
          } else {
            document.exitPointerLock?.();
            this.quickCamo.open(
              this.match.player.camoLoadout,
              this.match.player.concealment.surface,
              Math.round(this.match.player.concealment.total * 100)
            );
          }
        }
        // Push-to-Talk Voice Chat (hold U)
        if (this.voice.enabled) {
          const ptt = this.input.isDown('KeyU');
          this.voice.setTransmit(ptt);
          this.match.setPttActive(ptt);
        }
        if (this.input.wasPressed('Escape')) {
          if (this.scoreboardOpen) {
            this.scoreboardOpen = false;
            this.scoreboardEl.style.display = 'none';
            this.input.requestPointerLock();
          } else if (this.quickCamo.isVisible()) this.quickCamo.close();
          else if (this.mapOverlay.isVisible()) {
            this.mapOverlay.hide();
            this.input.requestPointerLock();
          } else if (this.match.phase !== 'killcam' && this.summaryEl.style.display !== 'flex') {
            this.togglePause();
          }
        }
      }

      this.match.update(dt, this.input, this.isOverlayOpen());
      const snap = this.match.getHudSnapshot();
      this.engine.render();
      this.optics.render(snap, this.storage.profile.settings.reticleStyle);
      this.hud.render(snap, this.storage.profile.settings.showHud);
      if (this.mapOverlay.isVisible()) this.mapOverlay.draw(this.match);
    }

    this.input.endFrame();
    requestAnimationFrame(this.loop);
  };
}

new GhillieWarsApp();
