/**
 * Single-Port HTTP + WebSocket Multiplayer Server for Ghillie Wars Replica (5-Player Online).
 *
 * Serves:
 *  - Static built frontend from ./dist on http://localhost:3001 (one link for friends!)
 *  - WebSocket multiplayer endpoint on both /ws and /
 *
 * Features:
 *  - 5-player tuned rooms (configurable maxPlayers 2..8, default 5)
 *  - Live roster (callsign, ready status, 5-zone camo swatches, alive/health, kills/deaths)
 *  - Host room settings (map, mode, timeOfDay, maxPlayers, fillBots, durationSeconds)
 *  - Synchronized match start (matchSeed, zoneAngle, windDirRad, per-player spawns)
 *  - 20Hz state relay, shot relay, authoritative PvP hit/damage/elimination tracking & chat
 *
 * Run: npm run host  (or node server/multiplayerServer.mjs)
 */

import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { WebSocketServer } from 'ws';

const PORT = Number(process.env.PORT || 3001);
const DIST_DIR = path.resolve(process.cwd(), 'dist');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.wav': 'audio/wav',
  '.ico': 'image/x-icon'
};

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  if (urlPath === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, rooms: rooms.size }));
    return;
  }
  const safePath = path.normalize(urlPath === '/' ? '/index.html' : urlPath).replace(/^(\.\.[\/\\])+/, '');
  let filePath = path.join(DIST_DIR, safePath);
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST_DIR, 'index.html');
  }
  if (!fs.existsSync(filePath)) {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('Ghillie Wars MP Server running. Build dist/ with "npm run build" or open Vite dev server.');
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
});

const wss = new WebSocketServer({ noServer: true, maxPayload: 16384 });
const MAX_ROOMS = 64;
const MAX_CONN_PER_IP = 12;
const ipConnCounts = new Map();

function cleanText(raw, maxLen, fallback = '') {
  const s = String(raw ?? fallback)
    .replace(/[\x00-\x1F\x7F<>]/g, '')
    .trim()
    .slice(0, maxLen);
  return s || fallback;
}

function finiteNum(val, fallback = 0, min = -2500, max = 2500) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function sanitizePlayerState(player, rawState) {
  if (!rawState || typeof rawState !== 'object') return null;
  const now = Date.now();
  let x = finiteNum(rawState.x, player.state?.x || 0, -1200, 1200);
  let y = finiteNum(rawState.y, player.state?.y || 0, -80, 400);
  let z = finiteNum(rawState.z, player.state?.z || 0, -1200, 1200);

  // Authoritative Anti-Speedhack / Teleport Guard (clamps impossible speed jumps > 16 m/s)
  if (player.lastStateAt && player.state && player.alive) {
    const dtSec = Math.max(0.02, Math.min(1.5, (now - player.lastStateAt) / 1000));
    const maxStep = dtSec * 16.0 + 2.5;
    const dx = x - player.state.x;
    const dz = z - player.state.z;
    const distXZ = Math.hypot(dx, dz);
    if (distXZ > maxStep) {
      const ratio = maxStep / distXZ;
      x = player.state.x + dx * ratio;
      z = player.state.z + dz * ratio;
      player.speedClamps = (player.speedClamps || 0) + 1;
    }
  }
  player.lastStateAt = now;

  const validStances = ['stand', 'crouch', 'kneel', 'prone'];
  const stance = validStances.includes(rawState.stance) ? rawState.stance : 'crouch';
  return {
    x, y, z,
    yaw: finiteNum(rawState.yaw, 0, -100, 100),
    pitch: finiteNum(rawState.pitch, 0, -3.2, 3.2),
    stance,
    speed: finiteNum(rawState.speed, 0, 0, 20),
    alive: Boolean(rawState.alive),
    isScoped: Boolean(rawState.isScoped),
    camoLoadout: rawState.camoLoadout
  };
}

server.on('upgrade', (request, socket, head) => {
  const reqPath = (request.url || '/').split('?')[0];
  if (reqPath === '/' || reqPath === '/ws') {
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  } else {
    socket.destroy();
  }
});

/**
 * @typedef {Object} PlayerRecord
 * @property {string} id
 * @property {string} name
 * @property {any} ws
 * @property {boolean} ready
 * @property {number} health
 * @property {boolean} alive
 * @property {number} kills
 * @property {number} deaths
 * @property {any} camoLoadout
 * @property {any} state
 */

/**
 * @type {Map<string, {
 *   code: string,
 *   hostId: string,
 *   name: string,
 *   mapId: string,
 *   mode: string,
 *   timeOfDay: string,
 *   maxPlayers: number,
 *   fillBots: boolean,
 *   durationSeconds: number,
 *   started: boolean,
 *   players: Map<string, PlayerRecord>
 * }>}
 */
const rooms = new Map();
/** @type {Map<string, { code: string, playerId: string, timer: NodeJS.Timeout }>} */
const disconnectSessions = new Map();
let clientSeq = 1;

function makeToken() {
  return `${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}

function makeRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return rooms.has(code) ? makeRoomCode() : code;
}

function send(ws, payload) {
  if (ws && ws.readyState === 1) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcast(room, payload, excludeId = null) {
  for (const [id, p] of room.players) {
    if (id !== excludeId) send(p.ws, payload);
  }
}

function defaultCamo() {
  return {
    head: 'dry_grass',
    body: 'dry_grass',
    hands: 'dry_grass',
    legs: 'forest_moss',
    feet: 'forest_dirt'
  };
}

function serializeRoom(r) {
  return {
    code: r.code,
    hostId: r.hostId,
    name: r.name,
    mapId: r.mapId,
    mode: r.mode,
    timeOfDay: r.timeOfDay,
    weather: r.weather || 'clear',
    maxPlayers: r.maxPlayers,
    fillBots: r.fillBots,
    durationSeconds: r.durationSeconds,
    roundNumber: r.roundNumber || 1,
    uavEnabled: Boolean(r.uavEnabled),
    playerCount: r.players.size,
    started: r.started,
    voteState: r.voteState || null,
    roster: Array.from(r.players.values()).map((p) => ({
      id: p.id,
      name: p.name,
      ready: p.ready,
      isHost: p.id === r.hostId,
      camoLoadout: p.camoLoadout,
      alive: p.alive,
      kills: p.kills,
      deaths: p.deaths,
      roundWins: p.roundWins || 0,
      team: p.team || 0,
      role: p.role || 'none',
      disconnected: Boolean(p.disconnected)
    }))
  };
}

const VOTE_MAP_POOL = ['forest_ravine', 'meadows', 'snow_mountains', 'factory_desert', 'coast_dunes', 'destroyed_city', 'swamp', 'rocky_mountains'];

// Authoritative lag-compensated rewind helper (1.5s rolling history buffer per sniper)
function pushPositionHistory(player, state) {
  if (!state || typeof state.x !== 'number') return;
  const now = Date.now();
  if (!player.history) player.history = [];
  player.history.push({ t: now, x: state.x, y: state.y || 0, z: state.z || 0, stance: state.stance || 'crouch' });
  const cutoff = now - 1500;
  while (player.history.length > 2 && player.history[0].t < cutoff) player.history.shift();
}

function sampleRewoundPosition(player, targetTimeMs) {
  const hist = player.history;
  if (!hist || hist.length === 0) return player.state || { x: 0, y: 0, z: 0, stance: 'crouch' };
  if (targetTimeMs <= hist[0].t) return hist[0];
  if (targetTimeMs >= hist[hist.length - 1].t) return hist[hist.length - 1];
  for (let i = hist.length - 1; i > 0; i--) {
    const b = hist[i], a = hist[i - 1];
    if (targetTimeMs >= a.t && targetTimeMs <= b.t) {
      const f = (targetTimeMs - a.t) / Math.max(1, b.t - a.t);
      return {
        x: a.x + (b.x - a.x) * f,
        y: a.y + (b.y - a.y) * f,
        z: a.z + (b.z - a.z) * f,
        stance: b.stance
      };
    }
  }
  return hist[hist.length - 1];
}

function verifyLagCompensatedHit(attacker, target, msg) {
  const now = Date.now();
  // Fire-rate anti-spam sanity guard (fastest semi-auto VSS is 420ms -> allow 280ms network jitter margin)
  if (attacker.lastHitAt && now - attacker.lastHitAt < 250) return false;
  attacker.lastHitAt = now;

  const halfRtt = Math.min(450, Math.round((attacker.rttMs || 40) * 0.5));
  const rewindPos = sampleRewoundPosition(target, now - halfRtt);

  // If client supplied hitPos and server has target movement history, validate proximity to rewound hitbox!
  if (msg.hitPos && typeof msg.hitPos.x === 'number' && target.history && target.history.length > 0) {
    const dx = msg.hitPos.x - rewindPos.x;
    const dz = msg.hitPos.z - rewindPos.z;
    const dy = (msg.hitPos.y || rewindPos.y) - (rewindPos.y + 0.9);
    const err = Math.hypot(dx, dy, dz);
    if (err > 4.5) return false; // Reject blatant teleport/spoofed hits beyond generous lag envelope
  }
  return true;
}

function startMapVote(room, winnerId, winnerName) {
  const shuffled = [...VOTE_MAP_POOL].sort(() => Math.random() - 0.5);
  const candidates = shuffled.includes('destroyed_city')
    ? shuffled.slice(0, 3)
    : ['destroyed_city', shuffled[0], shuffled[1]];
  const counts = {};
  candidates.forEach((m) => { counts[m] = 0; });
  room.voteState = {
    candidates,
    votes: {},
    counts,
    endsAt: Date.now() + 15000,
    winnerId,
    winnerName,
    roundNumber: room.roundNumber || 1
  };
  broadcast(room, {
    type: 'round_over',
    winnerId,
    winnerName,
    roundNumber: room.roundNumber || 1,
    voteState: room.voteState,
    room: serializeRoom(room)
  });
}

function getWinningVoteMap(room) {
  const vs = room.voteState;
  if (!vs) return room.mapId;
  let best = room.mapId;
  let bestCount = -1;
  for (const m of vs.candidates) {
    const c = vs.counts[m] || 0;
    if (c > bestCount) {
      bestCount = c;
      best = m;
    }
  }
  return bestCount > 0 ? best : vs.candidates[0] || room.mapId;
}

function assignTeamsAndRoles(room) {
  const ids = Array.from(room.players.keys());
  const teams = {};
  const roles = {};
  if (room.mode === 'team_snipers') {
    ids.forEach((id, i) => {
      const t = i % 2 === 0 ? 1 : 2;
      teams[id] = t;
      roles[id] = 'none';
      room.players.get(id).team = t;
      room.players.get(id).role = 'none';
    });
  } else if (room.mode === 'hide_seek') {
    const seekerCount = ids.length >= 4 ? 2 : 1;
    const shuffled = [...ids].sort(() => Math.random() - 0.5);
    shuffled.forEach((id, i) => {
      const role = i < seekerCount ? 'hunter' : 'hider';
      const t = role === 'hunter' ? 2 : 1;
      teams[id] = t;
      roles[id] = role;
      room.players.get(id).team = t;
      room.players.get(id).role = role;
    });
  } else {
    ids.forEach((id) => {
      teams[id] = 0;
      roles[id] = 'none';
      room.players.get(id).team = 0;
      room.players.get(id).role = 'none';
    });
  }
  return { teams, roles };
}

function pushRoomUpdate(room) {
  broadcast(room, { type: 'room_updated', room: serializeRoom(room) });
}

function generateSpawns(room) {
  const spawns = {};
  const ids = Array.from(room.players.keys());
  const n = ids.length;
  const radius = room.mapId === 'factory_desert' ? 68 : 78;
  const baseAngle = Math.random() * Math.PI * 2;
  ids.forEach((id, i) => {
    const a = baseAngle + (i / Math.max(1, n)) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
    const r = radius * (0.78 + Math.random() * 0.22);
    const x = Math.round(Math.cos(a) * r * 10) / 10;
    const z = Math.round(Math.sin(a) * r * 10) / 10;
    spawns[id] = { x, z, yaw: Math.atan2(x, z) };
  });
  return spawns;
}

wss.on('connection', (ws, request) => {
  const clientIp = String(request?.socket?.remoteAddress || 'unknown');
  const curIpConns = ipConnCounts.get(clientIp) || 0;
  if (curIpConns >= MAX_CONN_PER_IP) {
    send(ws, { type: 'error', message: 'Too many connections from this IP.' });
    ws.close(1008, 'IP limit');
    return;
  }
  ipConnCounts.set(clientIp, curIpConns + 1);

  let clientId = `p_${clientSeq++}`;
  const sessionToken = makeToken();
  /** @type {string | null} */
  let currentRoomCode = null;
  let playerName = `Sniper-${clientSeq - 1}`;

  // Per-socket token bucket rate limiter (55 msgs/s sustained, 95 burst)
  let rlTokens = 95;
  let rlLastRefill = Date.now();
  let rlWarnedAt = 0;

  send(ws, { type: 'welcome', id: clientId, sessionToken });

  ws.on('message', (raw) => {
    const now = Date.now();
    rlTokens = Math.min(95, rlTokens + ((now - rlLastRefill) / 1000) * 55);
    rlLastRefill = now;
    if (rlTokens < 1) {
      if (now - rlWarnedAt > 2000) {
        rlWarnedAt = now;
        send(ws, { type: 'error', message: 'Rate limit exceeded.' });
      }
      return;
    }
    rlTokens -= 1;

    let msg;
    try {
      msg = JSON.parse(String(raw));
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;

    switch (msg.type) {
      case 'ping': {
        const now = Date.now();
        const room = currentRoomCode ? rooms.get(currentRoomCode) : null;
        const p = room?.players.get(clientId);
        if (p && typeof msg.t === 'number') {
          const est = Math.abs(now - msg.t);
          if (est < 2000) p.rttMs = est;
        }
        send(ws, { type: 'pong', t: msg.t, serverTime: now });
        break;
      }

      case 'reconnect_room': {
        const tok = String(msg.sessionToken || '');
        const pending = disconnectSessions.get(tok);
        if (!pending) {
          send(ws, { type: 'error', message: 'Reconnect session expired.' });
          return;
        }
        const room = rooms.get(pending.code);
        const rec = room?.players.get(pending.playerId);
        if (!room || !rec) {
          disconnectSessions.delete(tok);
          send(ws, { type: 'error', message: 'Room no longer exists.' });
          return;
        }
        clearTimeout(pending.timer);
        disconnectSessions.delete(tok);
        clientId = rec.id;
        playerName = rec.name;
        rec.ws = ws;
        rec.disconnected = false;
        currentRoomCode = room.code;
        send(ws, { type: 'room_joined', id: clientId, room: serializeRoom(room), host: room.hostId === clientId, reconnected: true });
        pushRoomUpdate(room);
        break;
      }

      case 'list_rooms': {
        send(ws, {
          type: 'rooms_list',
          rooms: Array.from(rooms.values()).map(serializeRoom)
        });
        break;
      }

      case 'create_room': {
        if (rooms.size >= MAX_ROOMS) {
          send(ws, { type: 'error', message: 'Server room capacity reached.' });
          return;
        }
        leaveCurrentRoom();
        const code = makeRoomCode();
        playerName = cleanText(msg.playerName, 22, playerName);
        const maxPlayers = Math.min(8, Math.max(2, Number(msg.maxPlayers) || 5));
        const room = {
          code,
          hostId: clientId,
          name: cleanText(msg.name, 36, `${playerName}'s 5P Hunt`),
          mapId: String(msg.mapId || 'forest_ravine'),
          mode: String(msg.mode || 'battle_royale'),
          timeOfDay: String(msg.timeOfDay || 'day'),
          weather: String(msg.weather || 'clear'),
          maxPlayers,
          fillBots: msg.fillBots !== undefined ? Boolean(msg.fillBots) : true,
          uavEnabled: Boolean(msg.uavEnabled),
          roundNumber: 1,
          voteState: null,
          durationSeconds: Math.min(900, Math.max(120, Number(msg.durationSeconds) || 270)),
          started: false,
          players: new Map()
        };
        room.players.set(clientId, {
          id: clientId,
          name: playerName,
          ws,
          ready: true,
          health: 100,
          alive: true,
          kills: 0,
          deaths: 0,
          roundWins: 0,
          sessionToken,
          camoLoadout: msg.camoLoadout || defaultCamo(),
          state: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, stance: 'crouch', speed: 0, alive: true, isScoped: false }
        });
        rooms.set(code, room);
        currentRoomCode = code;
        send(ws, { type: 'room_joined', room: serializeRoom(room), host: true });
        break;
      }

      case 'join_room': {
        leaveCurrentRoom();
        const code = String(msg.code || '').toUpperCase().trim();
        const room = rooms.get(code);
        if (!room) {
          send(ws, { type: 'error', message: `Room ${code} not found.` });
          return;
        }
        if (room.players.size >= room.maxPlayers) {
          send(ws, { type: 'error', message: `Room is full (${room.maxPlayers}/${room.maxPlayers}).` });
          return;
        }
        playerName = String(msg.playerName || playerName).slice(0, 22);
        room.players.set(clientId, {
          id: clientId,
          name: playerName,
          ws,
          ready: false,
          health: 100,
          alive: true,
          kills: 0,
          deaths: 0,
          roundWins: 0,
          sessionToken,
          camoLoadout: msg.camoLoadout || defaultCamo(),
          state: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, stance: 'crouch', speed: 0, alive: true, isScoped: false }
        });
        currentRoomCode = code;
        send(ws, { type: 'room_joined', room: serializeRoom(room), host: room.hostId === clientId });
        broadcast(room, { type: 'player_joined', id: clientId, name: playerName }, clientId);
        pushRoomUpdate(room);
        break;
      }

      case 'update_room_settings': {
        const room = currentRoomCode ? rooms.get(currentRoomCode) : null;
        if (!room || room.hostId !== clientId) return;
        if (typeof msg.mapId === 'string') room.mapId = msg.mapId;
        if (typeof msg.mode === 'string') room.mode = msg.mode;
        if (typeof msg.timeOfDay === 'string') room.timeOfDay = msg.timeOfDay;
        if (typeof msg.weather === 'string') room.weather = msg.weather;
        if (typeof msg.fillBots === 'boolean') room.fillBots = msg.fillBots;
        if (msg.maxPlayers !== undefined) {
          room.maxPlayers = Math.min(8, Math.max(Math.max(2, room.players.size), Number(msg.maxPlayers) || 5));
        }
        if (msg.durationSeconds !== undefined) {
          room.durationSeconds = Math.min(900, Math.max(120, Number(msg.durationSeconds) || 270));
        }
        pushRoomUpdate(room);
        break;
      }

      case 'set_ready': {
        const room = currentRoomCode ? rooms.get(currentRoomCode) : null;
        if (!room) return;
        const p = room.players.get(clientId);
        if (!p) return;
        p.ready = Boolean(msg.ready);
        if (msg.camoLoadout) p.camoLoadout = msg.camoLoadout;
        pushRoomUpdate(room);
        break;
      }

      case 'start_room':
      case 'next_round': {
        const room = currentRoomCode ? rooms.get(currentRoomCode) : null;
        if (!room || room.hostId !== clientId) return;
        if (msg.type === 'next_round') {
          room.roundNumber = (room.roundNumber || 1) + 1;
          if (room.voteState) {
            room.mapId = getWinningVoteMap(room);
          }
          if (typeof msg.mapId === 'string') room.mapId = msg.mapId;
        } else {
          room.roundNumber = 1;
        }
        room.voteState = null;
        room.started = true;
        for (const p of room.players.values()) {
          p.health = 100;
          p.alive = true;
        }
        const { teams, roles } = assignTeamsAndRoles(room);
        const init = {
          matchSeed: Math.floor(Math.random() * 1000000),
          roundNumber: room.roundNumber,
          zoneAngle: Math.random() * Math.PI * 2,
          windDirRad: Math.random() * Math.PI * 2,
          weather: room.weather || 'clear',
          timeOfDay: room.timeOfDay || 'day',
          teams,
          roles,
          spawns: generateSpawns(room)
        };
        broadcast(room, { type: 'match_started', room: serializeRoom(room), init });
        break;
      }

      case 'vote_map': {
        const room = currentRoomCode ? rooms.get(currentRoomCode) : null;
        if (!room || !room.voteState) return;
        const mapId = String(msg.mapId || '');
        if (!room.voteState.candidates.includes(mapId)) return;
        room.voteState.votes[clientId] = mapId;
        const counts = {};
        room.voteState.candidates.forEach((m) => { counts[m] = 0; });
        Object.values(room.voteState.votes).forEach((m) => {
          counts[m] = (counts[m] || 0) + 1;
        });
        room.voteState.counts = counts;
        broadcast(room, { type: 'vote_update', voteState: room.voteState });
        break;
      }

      case 'env_event': {
        const room = currentRoomCode ? rooms.get(currentRoomCode) : null;
        if (!room) return;
        broadcast(room, { type: 'env_event', id: clientId, event: msg.event }, clientId);
        break;
      }

      case 'rtc_signal': {
        const room = currentRoomCode ? rooms.get(currentRoomCode) : null;
        if (!room) return;
        const target = room.players.get(String(msg.targetId || ''));
        if (!target) return;
        send(target.ws, {
          type: 'rtc_signal',
          fromId: clientId,
          signal: msg.signal
        });
        break;
      }

      case 'state': {
        const room = currentRoomCode ? rooms.get(currentRoomCode) : null;
        if (!room) return;
        const p = room.players.get(clientId);
        if (!p) return;
        const safeState = sanitizePlayerState(p, msg.state);
        if (!safeState) return;
        p.state = safeState;
        pushPositionHistory(p, safeState);
        if (safeState.camoLoadout) p.camoLoadout = safeState.camoLoadout;
        broadcast(
          room,
          { type: 'player_state', id: clientId, name: p.name, state: safeState },
          clientId
        );
        break;
      }

      case 'shot': {
        const room = currentRoomCode ? rooms.get(currentRoomCode) : null;
        if (!room) return;
        broadcast(
          room,
          {
            type: 'player_shot',
            id: clientId,
            origin: msg.origin,
            velocity: msg.velocity,
            rifleId: msg.rifleId || 'm24',
            suppressed: Boolean(msg.suppressed)
          },
          clientId
        );
        break;
      }

      case 'hit': {
        const room = currentRoomCode ? rooms.get(currentRoomCode) : null;
        if (!room) return;
        const attacker = room.players.get(clientId);
        const target = room.players.get(String(msg.targetId || ''));
        if (!attacker || !target || !target.alive) return;
        if (!verifyLagCompensatedHit(attacker, target, msg)) return;

        // Authoritative damage table by body part (never trust arbitrary client damage > 100)
        const part = String(msg.part || 'torso');
        const maxPartDmg = part === 'head' ? 100 : (part === 'torso' ? 98 : 62);
        const dmg = Math.max(1, Math.min(maxPartDmg, Number(msg.damage) || 50));
        target.health = Math.max(0, target.health - dmg);
        const distance = Math.round(Number(msg.distance) || 0);
        const isHeadshot = msg.part === 'head';

        if (target.health <= 0) {
          target.alive = false;
          target.deaths++;
          attacker.kills++;
          broadcast(room, {
            type: 'player_eliminated',
            killerId: attacker.id,
            killerName: attacker.name,
            victimId: target.id,
            victimName: target.name,
            distance,
            isHeadshot,
            rifleId: String(msg.rifleId || 'm24'),
            room: serializeRoom(room)
          });

          // Authoritative round-end detection for Battle Royale, Team Snipers & Hide & Seek!
          if (!room.fillBots && room.players.size >= 2) {
            const alivePlayers = Array.from(room.players.values()).filter((p) => p.alive);
            if (room.mode === 'battle_royale' && alivePlayers.length === 1) {
              const winner = alivePlayers[0];
              winner.roundWins = (winner.roundWins || 0) + 1;
              startMapVote(room, winner.id, winner.name);
            } else if (room.mode === 'team_snipers') {
              const aAlive = alivePlayers.filter((p) => p.team === 1).length;
              const bAlive = alivePlayers.filter((p) => p.team === 2).length;
              if (aAlive === 0 || bAlive === 0) {
                const winTeam = aAlive > 0 ? 1 : 2;
                alivePlayers.forEach((p) => { if (p.team === winTeam) p.roundWins = (p.roundWins || 0) + 1; });
                startMapVote(room, `team_${winTeam}`, winTeam === 1 ? 'Alpha Squad' : 'Bravo Squad');
              }
            } else if (room.mode === 'hide_seek') {
              const hidersAlive = alivePlayers.filter((p) => p.role === 'hider').length;
              if (hidersAlive === 0) {
                Array.from(room.players.values()).forEach((p) => { if (p.role === 'hunter') p.roundWins = (p.roundWins || 0) + 1; });
                startMapVote(room, 'hunters', 'Hunters');
              }
            }
          }
        } else {
          send(target.ws, {
            type: 'player_damaged',
            attackerId: attacker.id,
            attackerName: attacker.name,
            damage: dmg,
            health: target.health,
            part: msg.part || 'torso'
          });
        }
        break;
      }

      case 'respawn': {
        const room = currentRoomCode ? rooms.get(currentRoomCode) : null;
        if (!room) return;
        const p = room.players.get(clientId);
        if (!p) return;
        p.health = 100;
        p.alive = true;
        break;
      }

      case 'chat': {
        const room = currentRoomCode ? rooms.get(currentRoomCode) : null;
        if (!room) return;
        const text = cleanText(msg.text, 140, '');
        if (!text) return;
        broadcast(room, {
          type: 'chat',
          id: clientId,
          name: playerName,
          text,
          timestamp: Date.now()
        });
        break;
      }

      case 'leave_room': {
        leaveCurrentRoom(true);
        break;
      }
    }
  });

  function leaveCurrentRoom(permanent = false) {
    if (!currentRoomCode) return;
    const room = rooms.get(currentRoomCode);
    if (!room) {
      currentRoomCode = null;
      return;
    }
    const rec = room.players.get(clientId);
    // Grace window (30s) so accidentally dropped players can reconnect to their seat!
    if (!permanent && rec && rec.sessionToken && room.started) {
      rec.disconnected = true;
      const tok = rec.sessionToken;
      const code = currentRoomCode;
      const timer = setTimeout(() => {
        disconnectSessions.delete(tok);
        const r = rooms.get(code);
        if (!r) return;
        const p = r.players.get(rec.id);
        if (p && p.disconnected) {
          r.players.delete(rec.id);
          broadcast(r, { type: 'player_left', id: rec.id, name: rec.name });
          if (r.players.size === 0) rooms.delete(code);
          else pushRoomUpdate(r);
        }
      }, 30000);
      disconnectSessions.set(tok, { code, playerId: rec.id, timer });
      currentRoomCode = null;
      return;
    }

    room.players.delete(clientId);
    broadcast(room, { type: 'player_left', id: clientId, name: playerName });
    if (room.players.size === 0) {
      rooms.delete(currentRoomCode);
    } else {
      if (room.hostId === clientId) {
        const nextHost = room.players.keys().next().value;
        if (nextHost) {
          room.hostId = nextHost;
          room.players.get(nextHost).ready = true;
          send(room.players.get(nextHost).ws, { type: 'host_promoted' });
        }
      }
      pushRoomUpdate(room);
    }
    currentRoomCode = null;
  }

  ws.on('close', () => {
    const rem = (ipConnCounts.get(clientIp) || 1) - 1;
    if (rem <= 0) ipConnCounts.delete(clientIp);
    else ipConnCounts.set(clientIp, rem);
    leaveCurrentRoom(false);
  });
});

process.on('SIGINT', () => { wss.close(); server.close(); process.exit(0); });
process.on('SIGTERM', () => { wss.close(); server.close(); process.exit(0); });

server.listen(PORT, '0.0.0.0', () => {
  console.log(`\n================================================`);
  console.log(` Ghillie Wars 5-Player Online Server`);
  console.log(` Local:   http://localhost:${PORT}`);
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        console.log(` LAN/5P:  http://${net.address}:${PORT}`);
      }
    }
  }
  console.log(`================================================\n`);
});
