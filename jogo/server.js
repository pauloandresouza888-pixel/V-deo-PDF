// Bairro Vivo — servidor HTTP + WebSocket.
// Serve o jogo estático e sincroniza os jogadores em tempo real.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

import {
  W, H, HOUSE_IDS, LOT_BY_ID, WORLD_VERSION, defaultHouseFurniture, SPOTS, LOOT_SPOTS, buildGrid,
} from './shared/world.js';
import { PathFinder } from './shared/path.js';
import { NPCS, npcPlan } from './shared/npcs.js';
import { weatherAt } from './shared/weather.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const DATA = path.join(ROOT, 'data');
const SAVES = path.join(DATA, 'saves');
fs.mkdirSync(SAVES, { recursive: true });

// ─────────────────────────────────────────────────────────────
// Arquivos estáticos

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function safeJoin(base, rel) {
  const p = path.normalize(path.join(base, rel));
  return (p === base || p.startsWith(base + path.sep)) ? p : null;
}

function resolvePath(url) {
  let p;
  try { p = decodeURIComponent(url.split('?')[0]); } catch { return null; }
  if (p === '' || p === '/') p = '/index.html';
  if (p.startsWith('/shared/')) return safeJoin(path.join(ROOT, 'shared'), p.slice('/shared/'.length));
  if (p.startsWith('/vendor/three/')) return safeJoin(path.join(ROOT, 'node_modules', 'three'), p.slice('/vendor/three/'.length));
  return safeJoin(path.join(ROOT, 'public'), p.slice(1));
}

const server = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405); res.end(); return;
  }
  const url = req.url || '/';
  if (url.startsWith('/health')) {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, players: players.size, gameTime: Math.floor(gameTime()) }));
    return;
  }
  const file = resolvePath(url);
  if (!file) { res.writeHead(403); res.end('Proibido'); return; }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); res.end('Não encontrado'); return; }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Content-Length': st.size,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    if (req.method === 'HEAD') { res.end(); return; }
    fs.createReadStream(file).pipe(res);
  });
});

// ─────────────────────────────────────────────────────────────
// Estado do jogo

const TIME_RATE = 2;                 // minutos de jogo por segundo real
const START_GAME_MIN = 8 * 60;       // Dia 1 (segunda-feira), 08:00
const serverStart = Date.now();
const gameTime = () => START_GAME_MIN + ((Date.now() - serverStart) / 1000) * TIME_RATE;

const players = new Map();           // uid → jogador
const byToken = new Map();           // token → uid

// Lotes (móveis + donos)
const LOTS_FILE = path.join(DATA, 'lots.json');
let lotData = { version: WORLD_VERSION, furniture: {}, owners: {} };
try {
  const j = JSON.parse(fs.readFileSync(LOTS_FILE, 'utf8'));
  if (j && typeof j === 'object') lotData = { version: j.version | 0, furniture: j.furniture || {}, owners: j.owners || {} };
} catch { /* primeiro início */ }
let lotsDirty = false;
if (lotData.version !== WORLD_VERSION) {
  // O desenho do mapa mudou: móveis salvos ficam fora de lugar e voltam ao padrão.
  lotData = { version: WORLD_VERSION, furniture: {}, owners: lotData.owners };
  lotsDirty = true;
  console.log('Mapa atualizado: móveis das casas restaurados para o padrão.');
}
for (const id of HOUSE_IDS) {
  if (!Array.isArray(lotData.furniture[id])) lotData.furniture[id] = defaultHouseFurniture(id);
}
function saveLots() {
  const tmp = LOTS_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(lotData));
  fs.renameSync(tmp, LOTS_FILE);
  lotsDirty = false;
}

// Salvamentos
const tokenFile = (token) => path.join(SAVES, crypto.createHash('sha256').update(token).digest('hex').slice(0, 40) + '.json');
function loadSave(token) {
  try { return JSON.parse(fs.readFileSync(tokenFile(token), 'utf8')); } catch { return null; }
}
function writeSave(token, data) {
  const f = tokenFile(token), tmp = f + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data));
  fs.renameSync(tmp, f);
}

const STATE_KEYS = ['name', 'look', 'needs', 'money', 'job', 'skills', 'rels', 'items', 'pet', 'goals', 'stats', 'autonomy', 'lastBillDay', 'settings', 'tutorial'];
function sanitizeState(s) {
  if (!s || typeof s !== 'object') return {};
  const out = {};
  for (const k of STATE_KEYS) if (k in s) out[k] = s[k];
  return out;
}

function cleanName(name) {
  let n = String(name || '').replace(/[^\p{L}\p{N} _.\-!?]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16);
  if (n.length < 2) n = 'Morador';
  return n;
}
function cleanText(text) {
  return String(text || '').replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 140);
}
const num = (v, d = 0) => (Number.isFinite(v) ? v : d);

function residents(lotId) {
  let n = 0;
  for (const p of players.values()) if (p.lotId === lotId) n++;
  return n;
}
function assignLot(save) {
  if (save && HOUSE_IDS.includes(save.lotId)) return save.lotId;
  for (const id of HOUSE_IDS) if (!lotData.owners[id] && residents(id) === 0) return id;
  return HOUSE_IDS.slice().sort((a, b) => residents(a) - residents(b))[0];
}

function send(ws, obj) {
  if (ws.readyState === 1) ws.send(JSON.stringify(obj));
}
function broadcast(obj, exceptUid = null) {
  const s = JSON.stringify(obj);
  for (const p of players.values()) {
    if (p.uid === exceptUid) continue;
    if (p.ws.readyState === 1) p.ws.send(s);
  }
}

function publicPlayer(p) {
  return { uid: p.uid, name: p.name, look: p.look, lot: p.lotId, x: p.x, z: p.z, yaw: p.yaw, pose: p.pose, mood: p.mood };
}

// ─────────────────────────────────────────────────────────────
// NPCs

const grid = buildGrid(null);
const pf = new PathFinder(grid);
const seatUse = new Map();
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

function homeSpot(def) {
  const lot = LOT_BY_ID[def.home];
  if (lot && lot.type === 'house') return { x: lot.door.x, z: lot.door.z };
  return pick(SPOTS.apartmentDoor);
}

const npcs = NPCS.map((def, i) => {
  const h = homeSpot(def);
  return {
    def, id: def.id, name: def.name,
    x: h.x, z: h.z,
    yaw: Math.PI, pose: 'idle', visible: false,
    path: null, pi: 0, plan: null, dest: null, seat: null,
    holdUntil: 0, holdYaw: 0, nextChange: 0,
    speed: 1.45 + (i % 3) * 0.12,
  };
});

const SEATS = { cafe: SPOTS.cafeSeats, park: SPOTS.parkSeats, library: SPOTS.librarySeats };
function pickSeat(n, kind) {
  const seats = SEATS[kind];
  const free = [];
  seats.forEach((s, i) => { if (!seatUse.has(kind + ':' + i)) free.push([kind + ':' + i, s]); });
  if (!free.length) return null;
  const [k, s] = pick(free);
  seatUse.set(k, n.id);
  n.seat = k;
  return s;
}
function releaseSeat(n) {
  if (n.seat) { seatUse.delete(n.seat); n.seat = null; }
}
function workSpot(n) {
  const s = SPOTS[n.def.work];
  return Array.isArray(s) ? pick(s) : s;
}
function chooseDest(n, plan) {
  releaseSeat(n);
  if (plan === 'home') {
    n.dest = { ...homeSpot(n.def), yaw: 0, pose: 'idle', vanish: true };
  } else if (plan === 'breakfast' || plan === 'lunch') {
    n.dest = pickSeat(n, 'cafe') || workSpot(n);
  } else if (plan === 'work') {
    n.dest = workSpot(n);
  } else if (weatherAt(gameTime()) === 'rain') {
    // Chovendo: o lazer acontece em lugares cobertos
    n.dest = pickSeat(n, 'cafe') || pickSeat(n, 'library') || workSpot(n);
  } else {
    const r = Math.random();
    n.dest = (r < 0.42 && pickSeat(n, 'park')) || (r < 0.68 && pickSeat(n, 'cafe'))
      || (r < 0.84 && pickSeat(n, 'library')) || pick(SPOTS.parkStroll);
  }
  // pathTo: se o destino é um assento (célula ocupada), vai até a célula livre mais próxima e segue em linha reta
  const route = pf.pathTo(Math.floor(n.x), Math.floor(n.z), n.dest.x, n.dest.z);
  if (route) {
    const sm = pf.smooth(n.x, n.z, route.points);
    sm.push({ x: n.dest.x, z: n.dest.z });
    n.path = sm; n.pi = 0;
  } else {
    n.path = null;
    n.x = n.dest.x; n.z = n.dest.z;
    arrive(n);
  }
}
function arrive(n) {
  if (!n.dest) return;
  if (Number.isFinite(n.dest.yaw)) n.yaw = n.dest.yaw;
  n.pose = n.dest.pose || 'idle';
  if (n.dest.vanish) n.visible = false;
}

function updateNpcs(dt, now) {
  const tod = gameTime() % 1440;
  for (const n of npcs) {
    if (now < n.holdUntil) { n.pose = 'talk'; n.yaw = n.holdYaw; continue; }
    const plan = npcPlan(n.def, tod);
    if (plan !== n.plan) {
      n.plan = plan;
      n.visible = true;
      chooseDest(n, plan);
      n.nextChange = now + (45 + Math.random() * 90) * 1000;
    } else if (!n.path && n.visible && now > n.nextChange && (plan === 'leisure' || (plan === 'work' && Array.isArray(SPOTS[n.def.work])))) {
      chooseDest(n, plan);
      n.nextChange = now + (45 + Math.random() * 90) * 1000;
    }
    if (n.path) {
      let remaining = n.speed * dt;
      while (remaining > 0 && n.path) {
        const tgt = n.path[n.pi];
        const dx = tgt.x - n.x, dz = tgt.z - n.z;
        const d = Math.hypot(dx, dz);
        if (d <= remaining) {
          n.x = tgt.x; n.z = tgt.z; remaining -= d; n.pi++;
          if (n.pi >= n.path.length) { n.path = null; arrive(n); }
        } else {
          n.x += (dx / d) * remaining; n.z += (dz / d) * remaining;
          n.yaw = Math.atan2(dx, dz);
          remaining = 0;
        }
      }
      if (n.path) n.pose = 'walk';
    }
  }
}

// ─────────────────────────────────────────────────────────────
// Caixa-surpresa

let loot = null;
let nextLootAt = Date.now() + 45 * 1000;
function rollPrize() {
  const r = Math.random();
  if (r < 0.62) return { kind: 'money', amount: 20 + Math.floor(Math.random() * 90) };
  if (r < 0.84) return { kind: 'item', item: pick(['flowers', 'chocolate', 'teddy']), qty: 1 };
  if (r < 0.95) return { kind: 'money', amount: 250 };
  return { kind: 'item', item: 'ring', qty: 1 };
}
function updateLoot(now) {
  if (loot && now > loot.until) {
    broadcast({ t: 'lootGone', id: loot.id });
    loot = null;
  }
  if (!loot && now > nextLootAt) {
    const spot = pick(LOOT_SPOTS);
    loot = { id: crypto.randomBytes(4).toString('hex'), x: spot.x, z: spot.z, until: now + 80 * 1000 };
    broadcast({ t: 'loot', loot });
    nextLootAt = now + (150 + Math.random() * 90) * 1000;
  }
}

// ─────────────────────────────────────────────────────────────
// WebSocket

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 128 * 1024 });

function handleHello(ws, m) {
  let token = typeof m.token === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(m.token) ? m.token : null;
  const save = token ? loadSave(token) : null;
  if (!token || !save) token = crypto.randomBytes(24).toString('base64url');
  const uid = (save && typeof save.uid === 'string' && /^[a-f0-9]{10}$/.test(save.uid)) ? save.uid : crypto.randomBytes(5).toString('hex');

  const old = byToken.get(token);
  if (old && players.has(old)) {
    const op = players.get(old);
    send(op.ws, { t: 'kick', reason: 'Sessão aberta em outro lugar.' });
    op.token = null; // não salvar de novo com o mesmo token
    try { op.ws.close(); } catch { /* ok */ }
    players.delete(old);
    broadcast({ t: 'leave', uid: old });
    byToken.delete(token);
  }

  const state = sanitizeState(save && save.state);
  const name = cleanName(m.name || state.name || 'Morador');
  let look = m.look && typeof m.look === 'object' ? m.look : state.look;
  if (!look || typeof look !== 'object') look = { skin: 1, hair: 0, hairColor: 1, shirt: 0, pants: 0, glasses: false };
  const lotId = assignLot(save);
  if (!lotData.owners[lotId]) { lotData.owners[lotId] = uid; lotsDirty = true; }

  const lot = LOT_BY_ID[lotId];
  const spawn = lot.door;
  const p = {
    ws, uid, token, name, look, lotId,
    x: num(m.x, spawn.x), z: num(m.z, spawn.z), yaw: num(m.yaw, 0), pose: 'idle', mood: 0.7,
    state, dirty: false, lastChat: 0, lastSave: Date.now(),
  };
  players.set(uid, p);
  byToken.set(token, uid);
  ws.player = p;

  send(ws, {
    t: 'init',
    uid, token, lotId, state, name, look,
    time: gameTime(),
    lots: lotData.furniture,
    players: [...players.values()].filter((q) => q !== p).map(publicPlayer),
    npcs: npcs.map((n) => [n.id, n.x, n.z, n.yaw, n.pose, n.visible ? 1 : 0]),
    loot,
  });
  broadcast({ t: 'join', player: publicPlayer(p) }, uid);
  console.log(`[+] ${name} (${uid}) entrou — ${players.size} online`);
}

function handleDisconnect(ws) {
  const p = ws.player;
  if (!p) return;
  ws.player = null;
  if (p.token) {
    writeSave(p.token, { uid: p.uid, lotId: p.lotId, state: p.state, savedAt: Date.now() });
    byToken.delete(p.token);
  }
  if (players.get(p.uid) === p) {
    players.delete(p.uid);
    broadcast({ t: 'leave', uid: p.uid });
    console.log(`[-] ${p.name} (${p.uid}) saiu — ${players.size} online`);
  }
}

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });

  ws.on('message', (raw) => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m.t !== 'string') return;
    if (m.t === 'hello') { handleHello(ws, m); return; }
    const p = ws.player;
    if (!p) return;
    switch (m.t) {
      case 'p': {
        p.x = Math.min(W - 1.01, Math.max(1, num(m.x, p.x)));
        p.z = Math.min(H - 1.01, Math.max(1, num(m.z, p.z)));
        p.yaw = num(m.yaw, p.yaw);
        p.pose = typeof m.pose === 'string' ? m.pose.slice(0, 16) : 'idle';
        p.mood = Math.min(1, Math.max(0, num(m.mood, p.mood)));
        break;
      }
      case 'save': {
        if (m.state && typeof m.state === 'object') {
          p.state = sanitizeState(m.state);
          p.dirty = true;
        }
        break;
      }
      case 'profile': {
        if (m.name) p.name = cleanName(m.name);
        if (m.look && typeof m.look === 'object') p.look = m.look;
        broadcast({ t: 'profile', uid: p.uid, name: p.name, look: p.look });
        break;
      }
      case 'chat': {
        const now = Date.now();
        if (now - p.lastChat < 450) break;
        const text = cleanText(m.text);
        if (!text) break;
        p.lastChat = now;
        broadcast({ t: 'chat', uid: p.uid, name: p.name, text });
        break;
      }
      case 'emote': {
        if (typeof m.kind !== 'string') break;
        broadcast({ t: 'emote', uid: p.uid, kind: m.kind.slice(0, 12), to: typeof m.to === 'string' ? m.to : null, act: typeof m.act === 'string' ? m.act.slice(0, 16) : null }, p.uid);
        break;
      }
      case 'invite': {
        const target = players.get(m.to);
        if (!target || target === p) break;
        send(target.ws, { t: 'invite', from: p.uid, name: p.name, kind: String(m.kind || '').slice(0, 16), gift: typeof m.gift === 'string' ? m.gift.slice(0, 16) : null });
        break;
      }
      case 'invReply': {
        const target = players.get(m.to);
        if (!target || target === p) break;
        send(target.ws, { t: 'invReply', from: p.uid, ok: !!m.ok, kind: String(m.kind || '').slice(0, 16) });
        break;
      }
      case 'npc': {
        const n = npcs.find((q) => q.id === m.id);
        if (!n) break;
        const dur = Math.min(15, Math.max(1, num(m.dur, 4)));
        n.holdUntil = Date.now() + dur * 1000;
        n.holdYaw = Math.atan2(num(m.x, n.x) - n.x, num(m.z, n.z) - n.z);
        if (m.emote && typeof m.emote === 'string') n.holdEmote = m.emote.slice(0, 12);
        break;
      }
      case 'lot': {
        if (!HOUSE_IDS.includes(p.lotId) || !Array.isArray(m.furniture)) break;
        const list = m.furniture.slice(0, 200).filter((f) => f && typeof f.type === 'string' && Number.isInteger(f.x) && Number.isInteger(f.z)).map((f) => ({
          type: f.type, x: f.x, z: f.z, rot: (((f.rot | 0) % 4) + 4) % 4,
        }));
        lotData.furniture[p.lotId] = list;
        lotsDirty = true;
        broadcast({ t: 'lot', lotId: p.lotId, furniture: list, uid: p.uid }, p.uid);
        break;
      }
      case 'lootOpen': {
        if (!loot) break;
        const prize = rollPrize();
        loot = null;
        nextLootAt = Date.now() + (150 + Math.random() * 90) * 1000;
        broadcast({ t: 'lootGone', id: m.id });
        send(p.ws, { t: 'lootWon', prize });
        break;
      }
      case 'ping': {
        send(ws, { t: 'pong', ts: m.ts });
        break;
      }
      default: break;
    }
  });

  ws.on('close', () => handleDisconnect(ws));
  ws.on('error', () => { try { ws.close(); } catch { /* ok */ } });
});

// ─────────────────────────────────────────────────────────────
// Laços de tempo

let lastTick = Date.now();
setInterval(() => {
  const now = Date.now();
  const dt = Math.min(0.5, (now - lastTick) / 1000);
  lastTick = now;
  updateNpcs(dt, now);
  updateLoot(now);
}, 100);

setInterval(() => {
  if (!players.size) return;
  for (const p of players.values()) {
    const list = [];
    for (const q of players.values()) {
      if (q === p) continue;
      list.push([q.uid, +q.x.toFixed(2), +q.z.toFixed(2), +q.yaw.toFixed(2), q.pose, +q.mood.toFixed(2)]);
    }
    send(p.ws, { t: 'ps', l: list });
  }
}, 100);

setInterval(() => {
  if (!players.size) return;
  broadcast({
    t: 'ns',
    l: npcs.map((n) => [n.id, +n.x.toFixed(2), +n.z.toFixed(2), +n.yaw.toFixed(2), n.pose, n.visible ? 1 : 0]),
  });
}, 200);

setInterval(() => {
  broadcast({ t: 'time', time: gameTime() });
}, 2000);

// Salvamento periódico
setInterval(() => {
  const now = Date.now();
  for (const p of players.values()) {
    if (!p.dirty || !p.token) continue;
    try {
      writeSave(p.token, { uid: p.uid, lotId: p.lotId, state: p.state, savedAt: now });
      p.dirty = false;
    } catch (e) { console.error('Erro ao salvar', p.uid, e.message); }
  }
  if (lotsDirty) { try { saveLots(); } catch (e) { console.error('Erro ao salvar lotes', e.message); } }
}, 4000);

// Remove conexões mortas
setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) { ws.terminate(); continue; }
    ws.isAlive = false;
    try { ws.ping(); } catch { /* ok */ }
  }
}, 25000);

function flushAll() {
  for (const p of players.values()) {
    if (!p.token) continue;
    try { writeSave(p.token, { uid: p.uid, lotId: p.lotId, state: p.state, savedAt: Date.now() }); } catch { /* ok */ }
  }
  if (lotsDirty) { try { saveLots(); } catch { /* ok */ } }
}
process.on('SIGINT', () => { flushAll(); process.exit(0); });
process.on('SIGTERM', () => { flushAll(); process.exit(0); });

server.listen(PORT, '0.0.0.0', () => {
  console.log(`🏘️  Bairro Vivo rodando em http://localhost:${PORT}`);
});
