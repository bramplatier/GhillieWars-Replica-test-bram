import {
  GAME_CONFIG,
  MAPS_CONFIG
} from '../core/ConfigData';
import type { StorageManager } from '../core/StorageManager';
import type { MultiplayerClient, RoomSummary } from '../modes/MultiplayerClient';
import type {
  GameModeId,
  GraphicsQuality,
  MapId,
  MatchConfig,
  ReticleStyle,
  TimeOfDay
} from '../types/game';

type MenuPanel = 'none' | 'play' | 'multiplayer' | 'career' | 'settings';

export interface MainMenuCallbacks {
  onStartMatch: (config: MatchConfig) => void;
  onOpenCustomize: () => void;
  onSettingsChanged: () => void;
}

export class MainMenu {
  private readonly el: HTMLDivElement;
  private activePanel: MenuPanel = 'none';
  private selectedMode: GameModeId = 'battle_royale';
  private selectedMap: MapId = 'forest_ravine';
  private selectedTime: TimeOfDay = 'day';
  private selectedBots = 7;
  private selectedDiff: 'rookie' | 'hunter' | 'ghost' = 'hunter';
  private rooms: RoomSummary[] = [];
  private mpStatus = 'Disconnected';

  constructor(
    container: HTMLElement,
    private readonly storage: StorageManager,
    private readonly mp: MultiplayerClient,
    private readonly callbacks: MainMenuCallbacks
  ) {
    this.el = document.createElement('div');
    this.el.className = 'menu-shell';
    container.appendChild(this.el);

    this.mp.on('rooms_list', (msg) => {
      this.rooms = (msg.rooms as RoomSummary[]) ?? [];
      if (this.activePanel === 'multiplayer') this.render();
    });
    this.mp.on('room_joined', () => {
      this.mpStatus = `In Room ${this.mp.currentRoom?.code ?? ''}`;
      if (this.activePanel === 'multiplayer') this.render();
    });
    this.mp.on('match_started', (msg) => {
      const r = msg.room as RoomSummary | undefined;
      if (r) {
        this.callbacks.onStartMatch({
          mode: r.mode as GameModeId,
          mapId: r.mapId as MapId,
          timeOfDay: r.timeOfDay as TimeOfDay,
          botCount: 5,
          durationSeconds: 360,
          botDifficulty: 'hunter',
          isMultiplayer: true,
          roomCode: r.code
        });
      }
    });
    this.mp.on('error', (msg) => {
      this.mpStatus = String(msg.message ?? 'Error');
      if (this.activePanel === 'multiplayer') this.render();
    });

    this.render();
  }

  setVisible(visible: boolean): void {
    this.el.style.display = visible ? 'grid' : 'none';
    if (visible) this.render();
  }

  private render(): void {
    const p = this.storage.profile;
    this.el.innerHTML = `
      <div class="menu-rail">
        <div>
          <h1 class="logo-stack">GHILLIE<br/>WARS</h1>
          <div class="logo-sub">${GAME_CONFIG.tagline}</div>
          <nav class="menu-nav">
            <button class="menu-btn primary" id="mm-quick">
              <span>Quick Hunt</span><span class="hint">BR · FOREST</span>
            </button>
            <button class="menu-btn" id="mm-play">
              <span>Play / Custom Match</span><span class="hint">5 MAPS</span>
            </button>
            <button class="menu-btn" id="mm-tutorial">
              <span>Learn the Hunt</span><span class="hint">TUTORIAL</span>
            </button>
            <button class="menu-btn" id="mm-range">
              <span>Shooting Range</span><span class="hint">100M–1MI</span>
            </button>
            <button class="menu-btn" id="mm-customize">
              <span>Customize</span><span class="hint">3D STUDIO</span>
            </button>
            <button class="menu-btn" id="mm-mp">
              <span>Multiplayer</span><span class="hint">LAN / WS</span>
            </button>
            <button class="menu-btn" id="mm-career">
              <span>Career & Trinkets</span><span class="hint">LVL ${p.level}</span>
            </button>
            <button class="menu-btn" id="mm-settings">
              <span>Settings</span><span class="hint">GFX / AUDIO</span>
            </button>
          </nav>
        </div>
        <div class="career-chip">
          <div>
            <div style="color:var(--khaki);font-weight:700">${p.settings.playerName}</div>
            <div>LVL ${p.level} · ${p.xp} XP · ${p.kills} KILLS · BEST ${p.longestShot}m</div>
          </div>
        </div>
      </div>
      <div class="menu-right">
        ${this.renderRightPanel()}
      </div>
    `;

    this.bindRailEvents();
    this.bindPanelEvents();
  }

  private renderRightPanel(): string {
    if (this.activePanel === 'none') {
      return `
        <div style="text-align:right;text-shadow:0 2px 12px rgba(0,0,0,0.9);max-width:440px;margin-left:auto;">
          <div class="badge" style="margin-bottom:8px;">REPLICA OF STEAM APP 5211690</div>
          <p style="font-size:13px;color:rgba(234,231,220,0.88);line-height:1.5;margin:0;">
            One life per round. Everyone carries the same rifle and camouflage options.
            Match all five body zones to your terrain, range targets with binoculars, and make every shot count.
          </p>
        </div>
      `;
    }

    if (this.activePanel === 'play') {
      const maps = MAPS_CONFIG.filter((m) => m.id !== 'tutorial' && m.id !== 'shooting_range');
      return `
        <div class="menu-panel">
          <div class="panel-title"><span>Match Setup</span><button class="pill" data-close>Close</button></div>
          <div class="pill-row">
            ${(
              [
                ['battle_royale', 'Battle Royale'],
                ['deathmatch', 'Deathmatch'],
                ['tdm', 'Team DM'],
                ['ctf', 'Capture Flag']
              ] as [GameModeId, string][]
            )
              .map(
                ([id, label]) =>
                  `<button class="pill ${this.selectedMode === id ? 'active' : ''}" data-mode="${id}">${label}</button>`
              )
              .join('')}
          </div>
          <div class="grid-2" style="margin-bottom:14px;">
            ${maps
              .map(
                (m) => `
                <div class="card ${this.selectedMap === m.id ? 'selected' : ''}" data-map="${m.id}">
                  <h4>${m.name}</h4>
                  <p>${m.subtitle}</p>
                </div>`
              )
              .join('')}
          </div>
          <div class="form-row">
            <span>Time of Day</span>
            <select id="play-time">
              ${(['day', 'overcast', 'dusk', 'night'] as TimeOfDay[])
                .map((t) => `<option value="${t}" ${this.selectedTime === t ? 'selected' : ''}>${t.toUpperCase()}</option>`)
                .join('')}
            </select>
          </div>
          <div class="form-row">
            <span>Bot Snipers (${this.selectedBots})</span>
            <input type="range" id="play-bots" min="1" max="15" value="${this.selectedBots}" />
          </div>
          <div class="form-row">
            <span>AI Skill</span>
            <select id="play-diff">
              <option value="rookie" ${this.selectedDiff === 'rookie' ? 'selected' : ''}>Rookie</option>
              <option value="hunter" ${this.selectedDiff === 'hunter' ? 'selected' : ''}>Hunter</option>
              <option value="ghost" ${this.selectedDiff === 'ghost' ? 'selected' : ''}>Ghost</option>
            </select>
          </div>
          <button class="menu-btn primary" id="play-deploy" style="margin-top:14px;">
            <span>Deploy Into Hunt</span><span class="hint">${this.selectedMap.replace('_', ' ').toUpperCase()}</span>
          </button>
        </div>
      `;
    }

    if (this.activePanel === 'multiplayer') {
      const room = this.mp.currentRoom;
      return `
        <div class="menu-panel">
          <div class="panel-title"><span>Multiplayer Browser</span><button class="pill" data-close>Close</button></div>
          <div class="form-row">
            <span>Server: <code>${this.storage.profile.settings.serverUrl}</code></span>
            <span class="badge">${this.mpStatus}</span>
          </div>
          <div style="display:flex;gap:8px;margin:12px 0;">
            <button class="pill active" id="mp-connect">${this.mp.connected ? 'Refresh Rooms' : 'Connect Server'}</button>
            <button class="pill" id="mp-create">Create Room</button>
            <input type="text" id="mp-code" placeholder="Room Code" style="width:120px;text-transform:uppercase;" />
            <button class="pill" id="mp-join">Join Code</button>
          </div>
          ${
            room
              ? `<div class="card selected" style="margin-bottom:12px;">
                  <h4>ROOM ${room.code} — ${room.name}</h4>
                  <p>${room.mapId} · ${room.mode} · ${room.playerCount}/${room.maxPlayers} players</p>
                  <div style="margin-top:8px;display:flex;gap:8px;">
                    ${this.mp.isHost ? `<button class="pill active" id="mp-start">Start Match</button>` : `<span class="badge">Waiting for host...</span>`}
                    <button class="pill" id="mp-leave">Leave</button>
                  </div>
                </div>`
              : ''
          }
          <div style="display:flex;flex-direction:column;gap:6px;">
            ${
              this.rooms.length === 0
                ? `<p style="font-size:12px;color:var(--muted);">No active rooms found. Start the local server with <code>npm run server</code> or <code>play.bat</code> to host LAN/online lobbies, or play any mode immediately vs tactical AI bots!</p>`
                : this.rooms
                    .map(
                      (r) => `<div class="card" data-join-code="${r.code}">
                        <h4>${r.name} (${r.code})</h4>
                        <p>${r.mapId} · ${r.mode} · ${r.playerCount}/${r.maxPlayers}</p>
                      </div>`
                    )
                    .join('')
            }
          </div>
        </div>
      `;
    }

    if (this.activePanel === 'career') {
      const p = this.storage.profile;
      return `
        <div class="menu-panel">
          <div class="panel-title"><span>Career & Field Rewards</span><button class="pill" data-close>Close</button></div>
          <div class="grid-3" style="margin-bottom:14px;">
            <div class="card"><h4>BR Wins</h4><p style="font-size:18px;color:var(--khaki)">${p.brWins} / ${p.brMatches}</p></div>
            <div class="card"><h4>Kills / HS</h4><p style="font-size:18px;color:var(--khaki)">${p.kills} / ${p.headshots}</p></div>
            <div class="card"><h4>Longest Shot</h4><p style="font-size:18px;color:var(--khaki)">${p.longestShot}m</p></div>
          </div>
          <div style="font-size:12px;color:var(--khaki);margin-bottom:6px;text-transform:uppercase;letter-spacing:1px;">
            Achievements (${p.achievements.length}/${GAME_CONFIG.achievements.length}) · Trinkets (${p.trinketsFound.length}/15) · Range (${p.rangeTargetsHit.length}/11)
          </div>
          <div class="grid-2">
            ${GAME_CONFIG.achievements
              .map((a) => {
                const got = p.achievements.includes(a.id);
                return `<div class="card ${got ? 'selected' : ''}" style="opacity:${got ? 1 : 0.6}">
                  <h4>${got ? '★ ' : ''}${a.name}</h4>
                  <p>${a.desc} (+${a.xp} XP)</p>
                </div>`;
              })
              .join('')}
          </div>
        </div>
      `;
    }

    // Settings panel
    const s = this.storage.profile.settings;
    return `
      <div class="menu-panel">
        <div class="panel-title"><span>Settings</span><button class="pill" data-close>Close</button></div>
        <div class="form-row">
          <span>Callsign</span>
          <input type="text" id="set-name" value="${s.playerName}" maxlength="20" />
        </div>
        <div class="form-row">
          <span>Graphics Quality</span>
          <select id="set-gfx">
            ${(['low', 'balanced', 'high'] as GraphicsQuality[])
              .map((q) => `<option value="${q}" ${s.graphicsQuality === q ? 'selected' : ''}>${q.toUpperCase()}</option>`)
              .join('')}
          </select>
        </div>
        <div class="form-row">
          <span>Shadows</span>
          <input type="checkbox" id="set-shadows" ${s.shadowsEnabled ? 'checked' : ''} />
        </div>
        <div class="form-row">
          <span>Grass Density (${Math.round(s.grassDensityScale * 100)}%)</span>
          <input type="range" id="set-grass" min="0.4" max="1.3" step="0.1" value="${s.grassDensityScale}" />
        </div>
        <div class="form-row">
          <span>Reticle Style</span>
          <select id="set-reticle">
            ${(['mildot', 'bdc', 'nvg'] as ReticleStyle[])
              .map((r) => `<option value="${r}" ${s.reticleStyle === r ? 'selected' : ''}>${r.toUpperCase()}</option>`)
              .join('')}
          </select>
        </div>
        <div class="form-row">
          <span>Master Volume (${Math.round(s.masterVolume * 100)}%)</span>
          <input type="range" id="set-vol" min="0" max="1" step="0.05" value="${s.masterVolume}" />
        </div>
        <div class="form-row">
          <span>Mouse Sensitivity (${s.sensitivity.toFixed(1)})</span>
          <input type="range" id="set-sens" min="0.3" max="2.5" step="0.1" value="${s.sensitivity}" />
        </div>
        <div class="form-row">
          <span>Bullseye Menu Cursor</span>
          <input type="checkbox" id="set-cursor" ${s.bullseyeCursor ? 'checked' : ''} />
        </div>
        <div class="form-row">
          <span>Unlock All Rifles & Gear (Level Playing Field)</span>
          <input type="checkbox" id="set-unlock" ${s.sandboxUnlockAll ? 'checked' : ''} />
        </div>
      </div>
    `;
  }

  private bindRailEvents(): void {
    this.el.querySelector('#mm-quick')?.addEventListener('click', () => {
      this.callbacks.onStartMatch({
        mode: 'battle_royale',
        mapId: 'forest_ravine',
        timeOfDay: 'day',
        botCount: 7,
        durationSeconds: 360,
        botDifficulty: 'hunter'
      });
    });
    this.el.querySelector('#mm-tutorial')?.addEventListener('click', () => {
      this.callbacks.onStartMatch({
        mode: 'tutorial',
        mapId: 'tutorial',
        timeOfDay: 'day',
        botCount: 1,
        durationSeconds: 900,
        botDifficulty: 'rookie'
      });
    });
    this.el.querySelector('#mm-range')?.addEventListener('click', () => {
      this.callbacks.onStartMatch({
        mode: 'range',
        mapId: 'shooting_range',
        timeOfDay: 'day',
        botCount: 0,
        durationSeconds: 3600,
        botDifficulty: 'rookie'
      });
    });
    this.el.querySelector('#mm-customize')?.addEventListener('click', () => this.callbacks.onOpenCustomize());
    this.el.querySelector('#mm-play')?.addEventListener('click', () => {
      this.activePanel = this.activePanel === 'play' ? 'none' : 'play';
      this.render();
    });
    this.el.querySelector('#mm-mp')?.addEventListener('click', () => {
      this.activePanel = this.activePanel === 'multiplayer' ? 'none' : 'multiplayer';
      this.render();
    });
    this.el.querySelector('#mm-career')?.addEventListener('click', () => {
      this.activePanel = this.activePanel === 'career' ? 'none' : 'career';
      this.render();
    });
    this.el.querySelector('#mm-settings')?.addEventListener('click', () => {
      this.activePanel = this.activePanel === 'settings' ? 'none' : 'settings';
      this.render();
    });
  }

  private bindPanelEvents(): void {
    this.el.querySelector('[data-close]')?.addEventListener('click', () => {
      this.activePanel = 'none';
      this.render();
    });

    // Play panel
    this.el.querySelectorAll('[data-mode]').forEach((b) =>
      b.addEventListener('click', () => {
        this.selectedMode = b.getAttribute('data-mode') as GameModeId;
        this.render();
      })
    );
    this.el.querySelectorAll('[data-map]').forEach((c) =>
      c.addEventListener('click', () => {
        this.selectedMap = c.getAttribute('data-map') as MapId;
        this.render();
      })
    );
    this.el.querySelector('#play-time')?.addEventListener('change', (e) => {
      this.selectedTime = (e.target as HTMLSelectElement).value as TimeOfDay;
    });
    this.el.querySelector('#play-bots')?.addEventListener('input', (e) => {
      this.selectedBots = Number((e.target as HTMLInputElement).value);
      this.render();
    });
    this.el.querySelector('#play-diff')?.addEventListener('change', (e) => {
      this.selectedDiff = (e.target as HTMLSelectElement).value as 'rookie' | 'hunter' | 'ghost';
    });
    this.el.querySelector('#play-deploy')?.addEventListener('click', () => {
      this.callbacks.onStartMatch({
        mode: this.selectedMode,
        mapId: this.selectedMap,
        timeOfDay: this.selectedTime,
        botCount: this.selectedBots,
        durationSeconds: this.selectedMode === 'battle_royale' ? 360 : 600,
        botDifficulty: this.selectedDiff
      });
    });

    // Multiplayer panel
    this.el.querySelector('#mp-connect')?.addEventListener('click', async () => {
      if (!this.mp.connected) {
        this.mpStatus = 'Connecting...';
        this.render();
        const ok = await this.mp.connect(this.storage.profile.settings.serverUrl);
        this.mpStatus = ok ? 'Connected' : 'Server offline (npm run server)';
      }
      if (this.mp.connected) this.mp.listRooms();
      this.render();
    });
    this.el.querySelector('#mp-create')?.addEventListener('click', async () => {
      if (!this.mp.connected) {
        const ok = await this.mp.connect(this.storage.profile.settings.serverUrl);
        if (!ok) {
          this.mpStatus = 'Server offline';
          this.render();
          return;
        }
      }
      this.mp.createRoom({
        name: `${this.storage.profile.settings.playerName}'s Lobby`,
        playerName: this.storage.profile.settings.playerName,
        mapId: this.selectedMap,
        mode: this.selectedMode,
        timeOfDay: this.selectedTime
      });
    });
    this.el.querySelector('#mp-join')?.addEventListener('click', () => {
      const code = (this.el.querySelector('#mp-code') as HTMLInputElement)?.value ?? '';
      if (code.trim()) this.mp.joinRoom(code, this.storage.profile.settings.playerName);
    });
    this.el.querySelectorAll('[data-join-code]').forEach((card) =>
      card.addEventListener('click', () => {
        const code = card.getAttribute('data-join-code')!;
        this.mp.joinRoom(code, this.storage.profile.settings.playerName);
      })
    );
    this.el.querySelector('#mp-start')?.addEventListener('click', () => this.mp.startRoom());
    this.el.querySelector('#mp-leave')?.addEventListener('click', () => {
      this.mp.leaveRoom();
      this.mpStatus = 'Connected';
      this.render();
    });

    // Settings panel
    const applySet = () => {
      this.storage.save();
      this.callbacks.onSettingsChanged();
    };
    this.el.querySelector('#set-name')?.addEventListener('change', (e) => {
      this.storage.profile.settings.playerName = (e.target as HTMLInputElement).value.trim() || 'GhostSniper';
      applySet();
    });
    this.el.querySelector('#set-gfx')?.addEventListener('change', (e) => {
      this.storage.profile.settings.graphicsQuality = (e.target as HTMLSelectElement).value as GraphicsQuality;
      applySet();
    });
    this.el.querySelector('#set-shadows')?.addEventListener('change', (e) => {
      this.storage.profile.settings.shadowsEnabled = (e.target as HTMLInputElement).checked;
      applySet();
    });
    this.el.querySelector('#set-grass')?.addEventListener('change', (e) => {
      this.storage.profile.settings.grassDensityScale = Number((e.target as HTMLInputElement).value);
      applySet();
      this.render();
    });
    this.el.querySelector('#set-reticle')?.addEventListener('change', (e) => {
      this.storage.profile.settings.reticleStyle = (e.target as HTMLSelectElement).value as ReticleStyle;
      applySet();
    });
    this.el.querySelector('#set-vol')?.addEventListener('input', (e) => {
      this.storage.profile.settings.masterVolume = Number((e.target as HTMLInputElement).value);
      applySet();
    });
    this.el.querySelector('#set-sens')?.addEventListener('input', (e) => {
      this.storage.profile.settings.sensitivity = Number((e.target as HTMLInputElement).value);
      applySet();
    });
    this.el.querySelector('#set-cursor')?.addEventListener('change', (e) => {
      this.storage.profile.settings.bullseyeCursor = (e.target as HTMLInputElement).checked;
      applySet();
    });
    this.el.querySelector('#set-unlock')?.addEventListener('change', (e) => {
      this.storage.profile.settings.sandboxUnlockAll = (e.target as HTMLInputElement).checked;
      applySet();
    });
  }

  dispose(): void {
    this.el.remove();
  }
}
