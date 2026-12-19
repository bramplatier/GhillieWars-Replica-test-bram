/**
 * Lightweight WebSocket Multiplayer Room Server for Ghillie Wars Replica.
 * Supports:
 *  - Public Server Browser listing
 *  - Creating rooms with 6-character join codes
 *  - Joining rooms by code
 *  - Syncing sniper transforms, stances, 5-zone camo loadouts, shots & eliminations
 *
 * Run: node server/multiplayerServer.mjs
 */

import { WebSocketServer } from 'ws';

const PORT = Number(process.env.PORT || 3001);
const wss = new WebSocketServer({ port: PORT });

/** @type {Map<string, { code: string, hostId: string, name: string, mapId: string, mode: string, timeOfDay: string, maxPlayers: number, started: boolean, players: Map<string, any> }>} */
const rooms = new Map();
let clientSeq = 1;

function makeRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return rooms.has(code) ? makeRoomCode() : code;
}

function send(ws, payload) {
  if (ws.readyState === 1) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcast(room, payload, excludeId = null) {
  for (const [id, p] of room.players) {
    if (id !== excludeId) send(p.ws, payload);
  }
}

function serializeRoomSummary(r) {
  return {
    code: r.code,
    name: r.name,
    mapId: r.mapId,
    mode: r.mode,
    timeOfDay: r.timeOfDay,
    playerCount: r.players.size,
    maxPlayers: r.maxPlayers,
    started: r.started
  };
}

wss.on('connection', (ws) => {
  const clientId = `p_${clientSeq++}`;
  /** @type {string | null} */
  let currentRoomCode = null;
  let playerName = `Sniper-${clientId}`;

  send(ws, { type: 'welcome', id: clientId });

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(String(raw));
    } catch {
      return;
    }

    switch (msg.type) {
      case 'list_rooms': {
        send(ws, {
          type: 'rooms_list',
          rooms: Array.from(rooms.values()).map(serializeRoomSummary)
        });
        break;
      }

      case 'create_room': {
        const code = makeRoomCode();
        playerName = String(msg.playerName || playerName).slice(0, 24);
        const room = {
          code,
          hostId: clientId,
          name: String(msg.name || `${playerName}'s Hunt`).slice(0, 36),
          mapId: String(msg.mapId || 'forest_ravine'),
          mode: String(msg.mode || 'battle_royale'),
          timeOfDay: String(msg.timeOfDay || 'day'),
          maxPlayers: Math.min(16, Math.max(2, Number(msg.maxPlayers) || 8)),
          started: false,
          players: new Map()
        };
        room.players.set(clientId, {
          id: clientId,
          name: playerName,
          ws,
          state: { x: 0, y: 0, z: 0, yaw: 0, stance: 'stand', alive: true }
        });
        rooms.set(code, room);
        currentRoomCode = code;
        send(ws, { type: 'room_joined', room: serializeRoomSummary(room), host: true });
        break;
      }

      case 'join_room': {
        const code = String(msg.code || '').toUpperCase().trim();
        const room = rooms.get(code);
        if (!room) {
          send(ws, { type: 'error', message: `Room ${code} not found.` });
          return;
        }
        if (room.players.size >= room.maxPlayers) {
          send(ws, { type: 'error', message: 'Room is full.' });
          return;
        }
        playerName = String(msg.playerName || playerName).slice(0, 24);
        room.players.set(clientId, {
          id: clientId,
          name: playerName,
          ws,
          state: { x: 0, y: 0, z: 0, yaw: 0, stance: 'stand', alive: true }
        });
        currentRoomCode = code;
        send(ws, { type: 'room_joined', room: serializeRoomSummary(room), host: room.hostId === clientId });
        broadcast(room, { type: 'player_joined', id: clientId, name: playerName }, clientId);
        break;
      }

      case 'start_room': {
        const room = currentRoomCode ? rooms.get(currentRoomCode) : null;
        if (!room || room.hostId !== clientId) return;
        room.started = true;
        broadcast(room, { type: 'match_started', room: serializeRoomSummary(room) });
        break;
      }

      case 'state': {
        const room = currentRoomCode ? rooms.get(currentRoomCode) : null;
        if (!room) return;
        const p = room.players.get(clientId);
        if (p) {
          p.state = msg.state;
          broadcast(room, { type: 'player_state', id: clientId, name: p.name, state: msg.state }, clientId);
        }
        break;
      }

      case 'shot': {
        const room = currentRoomCode ? rooms.get(currentRoomCode) : null;
        if (!room) return;
        broadcast(room, { type: 'player_shot', id: clientId, origin: msg.origin, velocity: msg.velocity }, clientId);
        break;
      }

      case 'leave_room': {
        leaveCurrentRoom();
        break;
      }
    }
  });

  function leaveCurrentRoom() {
    if (!currentRoomCode) return;
    const room = rooms.get(currentRoomCode);
    if (!room) {
      currentRoomCode = null;
      return;
    }
    room.players.delete(clientId);
    broadcast(room, { type: 'player_left', id: clientId });
    if (room.players.size === 0) {
      rooms.delete(currentRoomCode);
    } else if (room.hostId === clientId) {
      const nextHost = room.players.keys().next().value;
      if (nextHost) {
        room.hostId = nextHost;
        send(room.players.get(nextHost).ws, { type: 'host_promoted' });
      }
    }
    currentRoomCode = null;
  }

  ws.on('close', leaveCurrentRoom);
});

console.log(`[Ghillie Wars MP Server] Listening on ws://localhost:${PORT}`);
