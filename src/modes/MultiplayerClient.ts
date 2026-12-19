import type {
  AttachmentId,
  CamoLoadout,
  FinishId,
  MapId,
  OnlineMatchInit,
  RemotePlayerRosterEntry,
  RifleId,
  RoundVoteState,
  Stance,
  SurfaceType,
  TimeOfDay,
  Vec3,
  WeatherType
} from '../types/game';

export interface RoomSummary {
  code: string;
  hostId: string;
  name: string;
  mapId: string;
  mode: string;
  timeOfDay: string;
  weather?: WeatherType;
  maxPlayers: number;
  fillBots: boolean;
  durationSeconds: number;
  roundNumber?: number;
  playerCount: number;
  started: boolean;
  voteState?: RoundVoteState | null;
  roster: RemotePlayerRosterEntry[];
}

export interface RemotePlayerStatePayload {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  stance: Stance;
  speed: number;
  alive: boolean;
  isScoped: boolean;
  onLadder?: boolean;
  camoLoadout?: CamoLoadout;
  rifleId?: RifleId;
  attachments?: AttachmentId[];
  finishId?: FinishId;
  hasHoneycomb?: boolean;
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private listeners = new Map<string, Set<(msg: Record<string, unknown>) => void>>();
  connected = false;
  clientId = '';
  sessionToken = '';
  currentRoom: RoomSummary | null = null;
  isHost = false;
  lastInit: OnlineMatchInit | null = null;

  /**
   * Smart auto-connect: tries same-origin `/ws` first (works seamlessly for Vite proxy,
   * single-port `npm run host`, LAN IP sharing, and HTTPS tunnels), then falls back to `:3001`.
   */
  async connectSmart(preferredUrl?: string): Promise<boolean> {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const candidates = [
      `${proto}//${location.host}/ws`,
      preferredUrl || `ws://${location.hostname || 'localhost'}:3001`
    ];
    for (const url of candidates) {
      const ok = await this.connect(url);
      if (ok) return true;
    }
    return false;
  }

  connect(url: string): Promise<boolean> {
    this.disconnect();
    return new Promise((resolve) => {
      try {
        this.ws = new WebSocket(url);
      } catch {
        resolve(false);
        return;
      }
      let settled = false;
      const done = (val: boolean) => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timeout);
          resolve(val);
        }
      };
      const timeout = window.setTimeout(() => {
        this.ws?.close();
        done(false);
      }, 1500);

      this.ws.onopen = () => {
        this.connected = true;
        done(true);
      };
      this.ws.onerror = () => {
        this.connected = false;
        done(false);
      };
      this.ws.onclose = () => {
        this.connected = false;
        this.currentRoom = null;
        this.emit('disconnected', {});
      };
      this.ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
          if (msg.type === 'welcome') {
            this.clientId = String(msg.id ?? '');
            this.sessionToken = String(msg.sessionToken ?? '');
            if (this.sessionToken) {
              try { sessionStorage.setItem('gw_session_token', this.sessionToken); } catch { /* ignore */ }
            }
          }
          if (msg.type === 'room_joined' || msg.type === 'room_updated') {
            if (msg.type === 'room_joined' && typeof msg.id === 'string' && msg.id) {
              this.clientId = msg.id;
            }
            this.currentRoom = msg.room as RoomSummary;
            this.isHost = this.currentRoom.hostId === this.clientId;
          }
          if (msg.type === 'host_promoted') this.isHost = true;
          if (msg.type === 'match_started') {
            this.currentRoom = msg.room as RoomSummary;
            this.lastInit = (msg.init as OnlineMatchInit) ?? null;
          }
          this.emit(String(msg.type), msg);
        } catch {
          // ignore malformed frame
        }
      };
    });
  }

  on(type: string, cb: (msg: Record<string, unknown>) => void): () => void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(cb);
    return () => set!.delete(cb);
  }

  private emit(type: string, msg: Record<string, unknown>): void {
    this.listeners.get(type)?.forEach((cb) => cb(msg));
  }

  send(payload: Record<string, unknown>): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  listRooms(): void {
    this.send({ type: 'list_rooms' });
  }

  createRoom(opts: {
    name: string;
    playerName: string;
    mapId: string;
    mode: string;
    timeOfDay: TimeOfDay | string;
    weather?: WeatherType;
    maxPlayers?: number;
    fillBots?: boolean;
    camoLoadout?: CamoLoadout;
  }): void {
    this.send({ type: 'create_room', maxPlayers: 5, fillBots: true, weather: 'clear', ...opts });
  }

  joinRoom(code: string, playerName: string, camoLoadout?: CamoLoadout): void {
    this.send({ type: 'join_room', code: code.toUpperCase().trim(), playerName, camoLoadout });
  }

  updateSettings(patch: {
    mapId?: string;
    mode?: string;
    timeOfDay?: string;
    weather?: WeatherType;
    maxPlayers?: number;
    fillBots?: boolean;
    durationSeconds?: number;
  }): void {
    this.send({ type: 'update_room_settings', ...patch });
  }

  setReady(ready: boolean, camoLoadout?: CamoLoadout): void {
    this.send({ type: 'set_ready', ready, camoLoadout });
  }

  startRoom(): void {
    this.send({ type: 'start_room' });
  }

  nextRound(mapId?: MapId): void {
    this.send({ type: 'next_round', mapId });
  }

  voteMap(mapId: MapId): void {
    this.send({ type: 'vote_map', mapId });
  }

  sendEnvEvent(ev: { kind: 'step' | 'rustle' | 'twig_snap' | 'trail' | 'decoy' | 'smoke'; x: number; y: number; z: number; surface?: SurfaceType; volume?: number; isProne?: boolean }): void {
    this.send({ type: 'env_event', event: ev });
  }

  sendRtcSignal(targetId: string, signal: unknown): void {
    this.send({ type: 'rtc_signal', targetId, signal });
  }

  reconnectWithStoredToken(): void {
    try {
      const tok = sessionStorage.getItem('gw_session_token');
      if (tok) this.send({ type: 'reconnect_room', sessionToken: tok });
    } catch {
      // ignore
    }
  }

  sendState(state: RemotePlayerStatePayload): void {
    this.send({ type: 'state', state });
  }

  sendShot(origin: Vec3, velocity: Vec3, rifleId: RifleId, suppressed: boolean): void {
    this.send({ type: 'shot', origin, velocity, rifleId, suppressed });
  }

  sendHit(targetId: string, damage: number, part: 'head' | 'torso' | 'limb', distance: number, rifleId: RifleId): void {
    this.send({ type: 'hit', targetId, damage, part, distance, rifleId });
  }

  sendChat(text: string): void {
    this.send({ type: 'chat', text });
  }

  sendRespawn(): void {
    this.send({ type: 'respawn' });
  }

  getInviteUrl(): string {
    if (!this.currentRoom) return location.href;
    const url = new URL(location.href);
    url.searchParams.set('room', this.currentRoom.code);
    return url.toString();
  }

  leaveRoom(): void {
    this.send({ type: 'leave_room' });
    this.currentRoom = null;
    this.isHost = false;
  }

  disconnect(): void {
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.close();
      this.ws = null;
    }
    this.connected = false;
    this.currentRoom = null;
  }
}
