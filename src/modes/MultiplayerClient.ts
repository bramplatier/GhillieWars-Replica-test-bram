export interface RoomSummary {
  code: string;
  name: string;
  mapId: string;
  mode: string;
  timeOfDay: string;
  playerCount: number;
  maxPlayers: number;
  started: boolean;
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private listeners = new Map<string, Set<(msg: Record<string, unknown>) => void>>();
  connected = false;
  clientId = '';
  currentRoom: RoomSummary | null = null;
  isHost = false;

  connect(url: string): Promise<boolean> {
    return new Promise((resolve) => {
      try {
        this.ws = new WebSocket(url);
      } catch {
        resolve(false);
        return;
      }
      const timeout = window.setTimeout(() => resolve(false), 1800);

      this.ws.onopen = () => {
        window.clearTimeout(timeout);
        this.connected = true;
        resolve(true);
      };
      this.ws.onerror = () => {
        window.clearTimeout(timeout);
        this.connected = false;
        resolve(false);
      };
      this.ws.onclose = () => {
        this.connected = false;
        this.currentRoom = null;
        this.emit('disconnected', {});
      };
      this.ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
          if (msg.type === 'welcome') this.clientId = String(msg.id ?? '');
          if (msg.type === 'room_joined') {
            this.currentRoom = msg.room as RoomSummary;
            this.isHost = !!msg.host;
          }
          if (msg.type === 'host_promoted') this.isHost = true;
          this.emit(String(msg.type), msg);
        } catch {
          // ignore invalid frame
        }
      };
    });
  }

  on(type: string, cb: (msg: Record<string, unknown>) => void): void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(cb);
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

  createRoom(opts: { name: string; playerName: string; mapId: string; mode: string; timeOfDay: string; maxPlayers?: number }): void {
    this.send({ type: 'create_room', ...opts });
  }

  joinRoom(code: string, playerName: string): void {
    this.send({ type: 'join_room', code, playerName });
  }

  startRoom(): void {
    this.send({ type: 'start_room' });
  }

  leaveRoom(): void {
    this.send({ type: 'leave_room' });
    this.currentRoom = null;
    this.isHost = false;
  }

  disconnect(): void {
    this.ws?.close();
    this.ws = null;
    this.connected = false;
  }
}
