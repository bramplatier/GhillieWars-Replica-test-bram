import {
  GAME_CONFIG,
  getCamoPreset,
  MAPS_CONFIG
} from '../core/ConfigData';
import type { StorageManager } from '../core/StorageManager';
import type { MultiplayerClient, RoomSummary } from '../modes/MultiplayerClient';
import type {
  GameModeId,
  GraphicsQuality,
  MapId,
  MatchConfig,
  OnlineMatchInit,
  ReticleStyle,
  TimeOfDay,
  WeatherType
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
  private selectedWeather: WeatherType = 'clear';
  private selectedBots = 4; // Tuned for 5 total snipers (Player + 4 Bots)
  private selectedDiff: 'rookie' | 'hunter' | 'ghost' = 'hunter';
  private mpMaxPlayers = 5;
  private mpFillBots = true;
  private rooms: RoomSummary[] = [];
  private mpStatus = 'Not Connected';
  private inviteCopied = false;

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
      this.mpStatus = `Lobby ${this.mp.currentRoom?.code ?? ''}`;
      if (this.activePanel === 'multiplayer') this.render();
    });
    this.mp.on('room_updated', () => {
      if (this.activePanel === 'multiplayer') this.render();
    });
    this.mp.on('match_started', (msg) => {
      const r = msg.room as RoomSummary | undefined;
      const init = msg.init as OnlineMatchInit | undefined;
      if (r) {
        this.callbacks.onStartMatch({
          mode: r.mode as GameModeId,
          mapId: r.mapId as MapId,
          timeOfDay: (init?.timeOfDay ?? r.timeOfDay) as TimeOfDay,
          weather: (init?.weather ?? r.weather ?? 'clear') as WeatherType,
          botCount: r.fillBots ? Math.max(0, r.maxPlayers - r.playerCount) : 0,
          durationSeconds: r.durationSeconds || 270,
          botDifficulty: 'hunter',
          isMultiplayer: true,
          roomCode: r.code,
          fillBots: r.fillBots,
          maxPlayers: r.maxPlayers,
          onlineInit: init
        });
      }
    });
    this.mp.on('error', (msg) => {
      this.mpStatus = String(msg.message ?? 'Error');
      if (this.activePanel === 'multiplayer') this.render();
    });

    this.render();
  }

  async openMultiplayerAndJoin(roomCode?: string): Promise<void> {
    this.activePanel = 'multiplayer';
    this.mpStatus = 'Connecting...';
    this.render();
    const ok = await this.mp.connectSmart(this.storage.profile.settings.serverUrl);
    if (!ok) {
      this.mpStatus = 'Server offline (run host-5p.bat)';
      this.render();
      return;
    }
    this.mpStatus = 'Connected';
    if (roomCode) {
      this.mp.joinRoom(roomCode, this.storage.profile.settings.playerName, this.storage.profile.camoLoadout);
    } else {
      this.mp.listRooms();
    }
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
              <span>Quick Hunt (5P)</span><span class="hint">BR · FOREST</span>
            </button>
            <button class="menu-btn" id="mm-mp" style="border-color:rgba(110,196,119,0.55);">
              <span>5-Player Online Lobby</span><span class="hint">HOST / JOIN</span>
            </button>
            <button class="menu-btn" id="mm-play">
              <span>Custom Match</span><span class="hint">6 MAPS</span>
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
        <div style="text-align:right;text-shadow:0 2px 14px rgba(0,0,0,0.9);max-width:460px;margin-left:auto;">
          <div class="badge" style="margin-bottom:8px;">5-PLAYER TACTICAL SNIPER HUNT</div>
          <p style="font-size:13px;color:rgba(234,231,220,0.92);line-height:1.5;margin:0;">
            Tuned for tight <strong>5-player online hunts</strong> in dense grass, ferns, wildflowers, and layered forest canopies.
            Blend all five camo zones into your surroundings — hold still and vanish.
          </p>
        </div>
      `;
    }

    if (this.activePanel === 'play') {
      const maps = MAPS_CONFIG.filter((m) => m.id !== 'tutorial' && m.id !== 'shooting_range');
      return `
        <div class="menu-panel">
          <div class="panel-title"><span>Custom Match Setup</span><button class="pill" data-close>Close</button></div>
          <div class="pill-row">
            ${(
              [
                ['battle_royale', 'Sniper Hunt (BR 5P)'],
                ['team_snipers', 'Team Snipers (2v3)'],
                ['hide_seek', 'Hide & Seek'],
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
              ${(['morning', 'day', 'overcast', 'dusk', 'night'] as TimeOfDay[])
                .map((t) => `<option value="${t}" ${this.selectedTime === t ? 'selected' : ''}>${t.toUpperCase()}</option>`)
                .join('')}
            </select>
          </div>
          <div class="form-row">
            <span>Weather Conditions</span>
            <select id="play-weather">
              ${(['clear', 'overcast', 'mist', 'rain', 'heavy_rain', 'snow'] as WeatherType[])
                .map((w) => `<option value="${w}" ${this.selectedWeather === w ? 'selected' : ''}>${w.replace('_', ' ').toUpperCase()}</option>`)
                .join('')}
            </select>
          </div>
          <div class="form-row">
            <span>Opposing Bots (${this.selectedBots} → ${this.selectedBots + 1} Total Snipers)</span>
            <input type="range" id="play-bots" min="1" max="9" value="${this.selectedBots}" />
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
      const maps = MAPS_CONFIG.filter((m) => m.id !== 'tutorial' && m.id !== 'shooting_range');

      if (room) {
        const myEntry = room.roster.find((p) => p.id === this.mp.clientId);
        const seats = Array.from({ length: room.maxPlayers }, (_, i) => room.roster[i] ?? null);
        return `
          <div class="menu-panel" style="max-width:740px;">
            <div class="panel-title">
              <span>ROOM ${room.code} · ${room.playerCount}/${room.maxPlayers} ONLINE</span>
              <button class="pill" id="mp-leave">Leave</button>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
              <button class="pill active" id="mp-copy-invite">${this.inviteCopied ? '✓ Invite Link Copied!' : 'Copy Invite Link'}</button>
              <span class="badge">${room.mapId.replace('_', ' ')}</span>
              <span class="badge">${room.mode.replace('_', ' ')}</span>
              <span class="badge">${room.fillBots ? 'BOT FILL ON' : 'HUMANS ONLY'}</span>
            </div>

            <div style="display:flex;flex-direction:column;gap:6px;margin-bottom:14px;">
              ${seats
                .map((seat, idx) => {
                  if (!seat) {
                    return `<div class="card" style="opacity:0.45;display:flex;justify-content:space-between;align-items:center;padding:8px 12px;">
                      <span>SEAT ${idx + 1}/${room.maxPlayers} · <em>${room.fillBots ? 'AI Bot Standby' : 'Open Slot'}</em></span>
                      <span class="badge">EMPTY</span>
                    </div>`;
                  }
                  const sw = getCamoPreset(seat.camoLoadout.body).swatch;
                  return `<div class="card ${seat.id === this.mp.clientId ? 'selected' : ''}" style="display:flex;justify-content:space-between;align-items:center;padding:8px 12px;">
                    <div style="display:flex;gap:10px;align-items:center;">
                      <div class="swatch" style="width:18px;height:18px;background:${sw};"></div>
                      <strong>${seat.name}</strong>
                      ${seat.isHost ? '<span class="badge">HOST</span>' : ''}
                    </div>
                    <span class="badge" style="color:${seat.ready ? '#6ec477' : '#e09b38'};">${seat.ready ? 'READY' : 'NOT READY'}</span>
                  </div>`;
                })
                .join('')}
            </div>

            ${
              this.mp.isHost
                ? `<div style="border-top:1px solid var(--border-subtle);padding-top:10px;margin-bottom:12px;">
                    <div class="form-row">
                      <span>Map</span>
                      <select id="mp-host-map">
                        ${maps.map((m) => `<option value="${m.id}" ${room.mapId === m.id ? 'selected' : ''}>${m.name}</option>`).join('')}
                      </select>
                    </div>
                    <div class="form-row">
                      <span>Mode</span>
                      <select id="mp-host-mode">
                        <option value="battle_royale" ${room.mode === 'battle_royale' ? 'selected' : ''}>Sniper Hunt (1 Life)</option>
                        <option value="team_snipers" ${room.mode === 'team_snipers' ? 'selected' : ''}>Team Snipers (2v3)</option>
                        <option value="hide_seek" ${room.mode === 'hide_seek' ? 'selected' : ''}>Hide & Seek</option>
                        <option value="deathmatch" ${room.mode === 'deathmatch' ? 'selected' : ''}>Deathmatch</option>
                      </select>
                    </div>
                    <div class="form-row">
                      <span>Weather</span>
                      <select id="mp-host-weather">
                        ${(['clear', 'overcast', 'mist', 'rain', 'heavy_rain', 'snow'] as WeatherType[])
                          .map((w) => `<option value="${w}" ${(room.weather ?? 'clear') === w ? 'selected' : ''}>${w.replace('_', ' ').toUpperCase()}</option>`)
                          .join('')}
                      </select>
                    </div>
                    <div class="form-row">
                      <span>Max Players (${room.maxPlayers})</span>
                      <input type="range" id="mp-host-max" min="2" max="8" value="${room.maxPlayers}" />
                    </div>
                    <div class="form-row">
                      <span>Fill Empty Seats with AI Bots</span>
                      <input type="checkbox" id="mp-host-bots" ${room.fillBots ? 'checked' : ''} />
                    </div>
                  </div>`
                : ''
            }

            <div style="display:flex;gap:10px;">
              ${
                this.mp.isHost
                  ? `<button class="menu-btn primary" id="mp-start"><span>Start ${room.maxPlayers}-Player Match</span><span class="hint">${room.playerCount} HUMAN</span></button>`
                  : `<button class="menu-btn primary" id="mp-ready">${myEntry?.ready ? 'Cancel Ready' : 'Ready Up'}</button>`
              }
            </div>
          </div>
        `;
      }

      return `
        <div class="menu-panel">
          <div class="panel-title"><span>5-Player Online Lobby</span><button class="pill" data-close>Close</button></div>
          <div class="form-row">
            <span>Shareable 1-port host via <code>host-5p.bat</code> or <code>npm run host</code></span>
            <span class="badge">${this.mpStatus}</span>
          </div>
          <div class="form-row">
            <span>Lobby Capacity</span>
            <select id="mp-cap">
              ${[2, 3, 4, 5, 6, 8].map((n) => `<option value="${n}" ${this.mpMaxPlayers === n ? 'selected' : ''}>${n} Players${n === 5 ? ' (Recommended)' : ''}</option>`).join('')}
            </select>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin:12px 0;">
            <button class="pill active" id="mp-create">Create 5P Room</button>
            <button class="pill" id="mp-connect">${this.mp.connected ? 'Refresh Rooms' : 'Connect Server'}</button>
            <input type="text" id="mp-code" placeholder="CODE" maxlength="6" style="width:110px;text-transform:uppercase;" />
            <button class="pill" id="mp-join">Join Code</button>
          </div>
          <div style="display:flex;flex-direction:column;gap:6px;">
            ${
              this.rooms.length === 0
                ? `<p style="font-size:12px;color:var(--muted);line-height:1.45;">
                    No open lobbies found. Start <code>host-5p.bat</code> (or <code>npm run host</code>) to host a single-port 5-player game and share the invite link with up to 4 friends!
                  </p>`
                : this.rooms
                    .map(
                      (r) => `<div class="card" data-join-code="${r.code}">
                        <h4>${r.name} · <span style="color:var(--khaki)">${r.code}</span></h4>
                        <p>${r.mapId.replace('_', ' ')} · ${r.mode} · ${r.playerCount}/${r.maxPlayers} players</p>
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
            Achievements (${p.achievements.length}/${GAME_CONFIG.achievements.length}) · Trinkets (${p.trinketsFound.length}/18) · Range (${p.rangeTargetsHit.length}/11)
          </div>
          <div class="grid-2" style="margin-bottom:14px;">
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
          <div style="font-size:12px;color:var(--khaki);margin-bottom:6px;text-transform:uppercase;letter-spacing:1px;">
            Recent Match History (${p.matchHistory.length}/15)
          </div>
          <div style="display:flex;flex-direction:column;gap:4px;">
            ${
              p.matchHistory.length === 0
                ? `<p style="font-size:12px;color:var(--muted);">No completed matches recorded yet.</p>`
                : p.matchHistory
                    .slice(0, 6)
                    .map(
                      (mh) => `<div class="card" style="display:flex;justify-content:space-between;align-items:center;padding:6px 10px;">
                        <span><strong style="color:${mh.victory ? '#6ec477' : '#d94e34'}">${mh.victory ? 'WIN' : `#${mh.placement}`}</strong> · ${mh.mapName} (${mh.weather.replace('_', ' ')})</span>
                        <span style="font-size:11px;color:var(--muted);">${mh.kills}K / ${mh.headshots}HS · ${mh.longestShot}m</span>
                      </div>`
                    )
                    .join('')
            }
          </div>
        </div>
      `;
    }

    const s = this.storage.profile.settings;
    return `
      <div class="menu-panel">
        <div class="panel-title"><span>Settings</span><button class="pill" data-close>Close</button></div>
        <div class="form-row">
          <span>Callsign</span>
          <input type="text" id="set-name" value="${s.playerName}" maxlength="20" />
        </div>
        <div class="form-row">
          <span>Graphics Quality (Bloom + God Rays)</span>
          <select id="set-gfx">
            ${(['low', 'balanced', 'high', 'ultra'] as GraphicsQuality[])
              .map((q) => `<option value="${q}" ${s.graphicsQuality === q ? 'selected' : ''}>${q.toUpperCase()}${q === 'ultra' ? ' (4K Shadows)' : ''}</option>`)
              .join('')}
          </select>
        </div>
        <div class="form-row">
          <span>Shadows</span>
          <input type="checkbox" id="set-shadows" ${s.shadowsEnabled ? 'checked' : ''} />
        </div>
        <div class="form-row">
          <span>Grass & Bush Density (${Math.round(s.grassDensityScale * 100)}%)</span>
          <input type="range" id="set-grass" min="0.4" max="1.25" step="0.05" value="${s.grassDensityScale}" />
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
        <div class="form-row">
          <span>Push-to-Talk Voice Chat [U] (Optional Mic)</span>
          <input type="checkbox" id="set-voice" ${s.voiceEnabled ? 'checked' : ''} />
        </div>
        <div class="form-row">
          <span>Cinematic Bullet-Cam (Solo Headshots / 90m+)</span>
          <input type="checkbox" id="set-killcam" ${s.killCamEnabled !== false ? 'checked' : ''} />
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
        botCount: 4, // 5 total snipers!
        durationSeconds: 270,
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
      if (this.activePanel === 'multiplayer') {
        this.activePanel = 'none';
        this.render();
      } else {
        this.openMultiplayerAndJoin();
      }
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
    this.el.querySelector('#play-weather')?.addEventListener('change', (e) => {
      this.selectedWeather = (e.target as HTMLSelectElement).value as WeatherType;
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
        weather: this.selectedWeather,
        botCount: this.selectedBots,
        durationSeconds: this.selectedMode === 'battle_royale' ? 270 : 480,
        botDifficulty: this.selectedDiff
      });
    });

    // Multiplayer Lobby events
    this.el.querySelector('#mp-cap')?.addEventListener('change', (e) => {
      this.mpMaxPlayers = Number((e.target as HTMLSelectElement).value);
    });
    this.el.querySelector('#mp-connect')?.addEventListener('click', async () => {
      if (!this.mp.connected) {
        this.mpStatus = 'Connecting...';
        this.render();
        const ok = await this.mp.connectSmart(this.storage.profile.settings.serverUrl);
        this.mpStatus = ok ? 'Connected' : 'Server offline (run host-5p.bat)';
      }
      if (this.mp.connected) this.mp.listRooms();
      this.render();
    });
    this.el.querySelector('#mp-create')?.addEventListener('click', async () => {
      if (!this.mp.connected) {
        const ok = await this.mp.connectSmart(this.storage.profile.settings.serverUrl);
        if (!ok) {
          this.mpStatus = 'Server offline (run host-5p.bat)';
          this.render();
          return;
        }
      }
      this.mp.createRoom({
        name: `${this.storage.profile.settings.playerName}'s ${this.mpMaxPlayers}P Hunt`,
        playerName: this.storage.profile.settings.playerName,
        mapId: this.selectedMap,
        mode: this.selectedMode,
        timeOfDay: this.selectedTime,
        weather: this.selectedWeather,
        maxPlayers: this.mpMaxPlayers,
        fillBots: this.mpFillBots,
        camoLoadout: this.storage.profile.camoLoadout
      });
    });
    this.el.querySelector('#mp-join')?.addEventListener('click', () => {
      const code = (this.el.querySelector('#mp-code') as HTMLInputElement)?.value ?? '';
      if (code.trim()) {
        this.mp.joinRoom(code, this.storage.profile.settings.playerName, this.storage.profile.camoLoadout);
      }
    });
    this.el.querySelectorAll('[data-join-code]').forEach((card) =>
      card.addEventListener('click', () => {
        const code = card.getAttribute('data-join-code')!;
        this.mp.joinRoom(code, this.storage.profile.settings.playerName, this.storage.profile.camoLoadout);
      })
    );
    this.el.querySelector('#mp-copy-invite')?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(this.mp.getInviteUrl());
        this.inviteCopied = true;
        this.render();
        window.setTimeout(() => {
          this.inviteCopied = false;
          if (this.activePanel === 'multiplayer') this.render();
        }, 2200);
      } catch {
        this.inviteCopied = false;
      }
    });
    this.el.querySelector('#mp-host-map')?.addEventListener('change', (e) => {
      this.mp.updateSettings({ mapId: (e.target as HTMLSelectElement).value });
    });
    this.el.querySelector('#mp-host-mode')?.addEventListener('change', (e) => {
      this.mp.updateSettings({ mode: (e.target as HTMLSelectElement).value });
    });
    this.el.querySelector('#mp-host-weather')?.addEventListener('change', (e) => {
      this.mp.updateSettings({ weather: (e.target as HTMLSelectElement).value as WeatherType });
    });
    this.el.querySelector('#mp-host-max')?.addEventListener('change', (e) => {
      this.mp.updateSettings({ maxPlayers: Number((e.target as HTMLInputElement).value) });
    });
    this.el.querySelector('#mp-host-bots')?.addEventListener('change', (e) => {
      this.mp.updateSettings({ fillBots: (e.target as HTMLInputElement).checked });
    });
    this.el.querySelector('#mp-ready')?.addEventListener('click', () => {
      const me = this.mp.currentRoom?.roster.find((p) => p.id === this.mp.clientId);
      this.mp.setReady(!me?.ready, this.storage.profile.camoLoadout);
    });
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
    this.el.querySelector('#set-voice')?.addEventListener('change', (e) => {
      this.storage.profile.settings.voiceEnabled = (e.target as HTMLInputElement).checked;
      applySet();
    });
    this.el.querySelector('#set-killcam')?.addEventListener('change', (e) => {
      this.storage.profile.settings.killCamEnabled = (e.target as HTMLInputElement).checked;
      applySet();
    });
  }

  dispose(): void {
    this.el.remove();
  }
}
