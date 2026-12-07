// Porto Lumina — servidor HTTP + WebSocket.
// Serve o jogo estático e sincroniza os jogadores em tempo real.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

import {
  W, H, K, ISLANDS, ISLAND_BY_ID, HOUSE_IDS, HOUSE_IDS_BY_ISLAND, LOTS, LOT_BY_ID, PUBLIC_FURNITURE, WORLD_VERSION,
  defaultHouseFurniture, ISLAND_ROUTES, ISLAND_LOOT, spotsOf, buildGrid, isFree, canStep,
} from './shared/world.js';
import { CATALOG, worldSlots } from './shared/catalog.js';
import { segmentOpen } from './shared/path.js';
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
  '.webp': 'image/webp',
  '.glb': 'model/gltf-binary',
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
  // Relatório de erros do dispositivo (celulares que fecham sem aviso): o cliente POSTa
  // erros não tratados aqui, e o servidor registra no console.
  if (req.method === 'POST' && (req.url || '').startsWith('/report')) {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 4000) req.destroy(); });
    req.on('end', () => {
      console.error('[relatório de dispositivo]', body.slice(0, 4000));
      res.writeHead(204); res.end();
    });
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405); res.end(); return;
  }
  const url = req.url || '/';
  if (url.startsWith('/health')) {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    const online = {};
    for (const p of players.values()) { const i = LOT_BY_ID[p.lotId].island; online[i] = (online[i] || 0) + 1; }
    res.end(JSON.stringify({
      ok: true, players: players.size, gameTime: Math.floor(gameTime()),
      islands: ISLANDS.map((i) => ({ id: i.id, players: online[i.id] || 0, houses: HOUSE_IDS_BY_ISLAND[i.id].length })),
    }));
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

const TIME_RATE = Number(process.env.TIME_RATE) || 2;      // minutos de jogo por segundo real
const START_GAME_MIN = Number(process.env.GAME_START) || 8 * 60;   // Dia 1 (segunda-feira), 08:00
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

const STATE_KEYS = ['name', 'look', 'needs', 'money', 'job', 'skills', 'rels', 'items', 'pet', 'goals', 'stats', 'autonomy', 'lastBillDay', 'settings', 'tutorial', 'homes', 'homeId', 'emotion', 'emotionT', 'reputation', 'memories', 'aspirationTier', 'aspirationScore'];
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

function playersIn(island) {
  let n = 0;
  for (const p of players.values()) if (LOT_BY_ID[p.lotId].island === island) n++;
  return n;
}
function residents(lotId) {
  let n = 0;
  for (const p of players.values()) if (p.lotId === lotId) n++;
  return n;
}
/** Escolhe a casa do jogador: a da gravação, ou uma livre na ilha escolhida. */
function assignLot(save, island, move) {
  const saved = save && HOUSE_IDS.includes(save.lotId) ? save.lotId : null;
  if (saved && !(move && island && LOT_BY_ID[saved].island !== island)) return saved;
  const pool = island && HOUSE_IDS_BY_ISLAND[island] ? HOUSE_IDS_BY_ISLAND[island] : HOUSE_IDS;
  for (const id of pool) if (!lotData.owners[id] && residents(id) === 0) return id;
  return pool.slice().sort((a, b) => residents(a) - residents(b))[0];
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
const ISL = Object.fromEntries(ISLANDS.map((i) => [i.id, i]));

// Células livres alcançáveis a partir do porto de cada ilha (evita bolsões atrás de balcões).
const REACH = {};
for (const isl of ISLANDS) {
  const seen = new Uint8Array(W * H);
  const start = Math.floor(isl.port.x) + Math.floor(isl.port.z) * W;
  const stack = [start]; seen[start] = 1;
  while (stack.length) {
    const i = stack.pop(), x = i % W, z = (i / W) | 0;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, nz = z + dz;
      if (!isFree(grid, nx, nz)) continue;
      const ni = nx + nz * W;
      if (seen[ni] || !canStep(grid, x, z, dx, dz)) continue;
      seen[ni] = 1; stack.push(ni);
    }
  }
  REACH[isl.id] = seen;
}
/** O ponto fica em célula alcançável, ou dá para chegar nele em linha reta de uma célula alcançável? */
function reachable(island, x, z) {
  const seen = REACH[island];
  const cx = Math.floor(x), cz = Math.floor(z);
  const rad = Math.ceil(2.4 * K);
  for (let dz = -rad; dz <= rad; dz++) for (let dx = -rad; dx <= rad; dx++) {
    const ax = cx + dx, az = cz + dz;
    if (ax < 0 || az < 0 || ax >= W || az >= H || !seen[ax + az * W]) continue;
    if (Math.hypot(ax + 0.5 - x, az + 0.5 - z) > 2.4 * K) continue;
    if (segmentOpen(grid, ax + 0.5, az + 0.5, x, z)) return true;
  }
  return false;
}

// Assentos (por ilha) e pontos de interesse
const SEATS = {};
const SPOTS = {};
for (const isl of ISLANDS) {
  const groups = { cafe: [], park: [], library: [] };
  for (const lot of LOTS) {
    if (lot.island !== isl.id) continue;
    for (const f of PUBLIC_FURNITURE[lot.id] || []) {
      const def = CATALOG[f.type];
      if (!def || !def.seats) continue;
      const kind = lot.kit === 'cafe' || lot.kit === 'beachBar' || lot.kit === 'restaurant' ? 'cafe'
        : lot.kit === 'library' ? 'library'
          : (lot.type === 'park' || lot.type === 'beach' || f.type === 'bench') ? 'park' : null;
      if (!kind) continue;
      for (const s of worldSlots(f)) if (reachable(isl.id, s.x, s.z)) groups[kind].push({ x: s.x, z: s.z, yaw: s.yaw, pose: s.pose });
    }
  }
  SEATS[isl.id] = groups;
  const sp = Object.fromEntries(Object.entries(spotsOf(isl.id)).map(([k, pts]) => [k, pts.filter((p) => reachable(isl.id, p.x, p.z))]));
  SPOTS[isl.id] = {
    ...sp,
    leisure: [].concat(sp.stroll || [], sp.look || [], sp.wade || [], sp.volleyball || [], sp.play || [], sp.phone || []),
  };
}

function homeSpot(def) {
  const lot = LOT_BY_ID[def.home];
  if (lot) return { x: lot.door.x, z: lot.door.z };
  const port = ISL[def.island].port;
  return { x: port.x, z: port.z };
}

const npcs = NPCS.map((def, i) => {
  const h = homeSpot(def);
  return {
    def, id: def.id, name: def.name, island: def.island,
    x: h.x, z: h.z,
    yaw: Math.PI, pose: 'idle', visible: false,
    path: null, pi: 0, plan: null, dest: null, seat: null, run: false,
    holdUntil: 0, holdYaw: 0, nextChange: 0,
    speed: 1.4 + (i % 4) * 0.1,
  };
});

function pickSeat(n, kind) {
  const seats = SEATS[n.island][kind];
  const free = [];
  seats.forEach((s, i) => { if (!seatUse.has(n.island + ':' + kind + ':' + i)) free.push([n.island + ':' + kind + ':' + i, s]); });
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
  const s = SPOTS[n.def.island][n.def.work];
  if (Array.isArray(s) && s.length) return pick(s);
  return pick(SPOTS[n.island].leisure);
}
/** Pega a balsa para outra ilha. */
function hopTo(n, target) {
  const others = ISLANDS.filter((i) => i.id !== n.island);
  if (!others.length) return false;
  const to = target || pick(others).id;
  const port = ISL[n.island].port;
  n.dest = { x: port.x, z: port.z, yaw: port.yaw, pose: 'idle', vanish: true, hop: to };
  return true;
}
/** Começa uma corrida (praia ou parque). */
function startRoute(n) {
  const routes = ISLAND_ROUTES[n.island];
  const keys = Object.keys(routes || {});
  if (!keys.length) return false;
  const r = routes[pick(keys)];
  if (!r.pts.length) return false;
  n.dest = { x: r.pts[0].x, z: r.pts[0].z, pose: 'idle', route: r.pts };
  return true;
}
let tpWarn = 0;
function route(n) {
  const d = n.dest;
  if (!d) { n.path = null; n.run = false; return; }
  const p = pf.pathTo(Math.floor(n.x), Math.floor(n.z), d.x, d.z);
  if (p) {
    const sm = pf.smooth(n.x, n.z, p.points);
    sm.push({ x: d.x, z: d.z });
    n.path = sm; n.pi = 0; n.run = false;
  } else {
    // Sem caminho: tenta o porto da ilha; só em último caso aparece no destino.
    if (tpWarn++ < 40) console.warn(`NPC sem caminho: ${n.id} (${n.x.toFixed(1)},${n.z.toFixed(1)}) → (${d.x.toFixed(1)},${d.z.toFixed(1)})`);
    const port = ISL[n.island].port;
    const back = pf.pathTo(Math.floor(n.x), Math.floor(n.z), port.x, port.z);
    n.path = null; n.run = false;
    if (back) { n.x = port.x; n.z = port.z; } else { n.x = d.x; n.z = d.z; }
    arrive(n);
  }
}
function chooseDest(n, plan) {
  releaseSeat(n);
  n.run = false;
  const home = n.def.island;
  // De volta para casa: passa pelo porto da ilha onde está.
  if (n.island !== home && plan !== 'leisure') {
    hopTo(n, home);
    route(n);
    return;
  }
  const rain = weatherAt(gameTime()) === 'rain';
  if (plan === 'home') {
    n.dest = { ...homeSpot(n.def), yaw: 0, pose: 'idle', vanish: true };
  } else if (plan === 'breakfast' || plan === 'lunch') {
    n.dest = pickSeat(n, 'cafe') || pickSeat(n, 'park') || workSpot(n);
  } else if (plan === 'work') {
    n.dest = (Math.random() < 0.18 && pickSeat(n, 'cafe')) || workSpot(n);   // às vezes, um café no expediente
  } else if (rain) {
    // Chovendo: o lazer acontece em lugares cobertos
    n.dest = pickSeat(n, 'cafe') || pickSeat(n, 'library') || workSpot(n);
  } else {
    const r = Math.random();
    if (r < 0.08 && n.island === home && hopTo(n)) { route(n); return; }       // balsa para outra ilha
    if (r < 0.18 && startRoute(n)) { route(n); return; }                       // corrida
    n.dest = (r < 0.46 && pickSeat(n, 'park')) || (r < 0.62 && pickSeat(n, 'cafe'))
      || (r < 0.74 && pickSeat(n, 'library')) || pick(SPOTS[n.island].leisure);
  }
  route(n);
}
function arrive(n) {
  const d = n.dest;
  if (!d) return;
  if (d.route && !n.run) {
    // chegou ao ponto de partida: segue o percurso correndo
    n.run = true;
    n.path = d.route.slice(1).map((p) => ({ x: p.x, z: p.z }));
    n.pi = 0;
    return;
  }
  if (Number.isFinite(d.yaw)) n.yaw = d.yaw;
  n.pose = d.pose || 'idle';
  n.run = false;
  if (d.hop) {
    // balsa: reaparece no porto de destino e replaneja por lá
    const port = ISL[d.hop].port;
    n.island = d.hop; n.x = port.x; n.z = port.z; n.yaw = port.yaw;
    n.visible = true;
    n.plan = null;
    return;
  }
  if (d.vanish) n.visible = false;
}

function updateNpcs(dt, now) {
  const gt = gameTime();
  const tod = gt % 1440, dow = Math.floor(gt / 1440) % 7;
  for (const n of npcs) {
    if (now < n.holdUntil) { n.pose = 'talk'; n.yaw = n.holdYaw; continue; }
    const plan = npcPlan(n.def, tod, dow);
    if (plan !== n.plan) {
      n.plan = plan;
      n.visible = true;
      chooseDest(n, plan);
      n.nextChange = now + (40 + Math.random() * 80) * 1000;
    } else if (!n.path && n.visible && now > n.nextChange && (plan === 'leisure' || plan === 'work')) {
      chooseDest(n, plan);
      n.nextChange = now + (40 + Math.random() * 80) * 1000;
    }
    if (n.path) {
      let remaining = (n.run ? 3.3 : n.speed) * dt;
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
      if (n.path) n.pose = n.run ? 'run' : 'walk';
    }
  }
}

// ─────────────────────────────────────────────────────────────
// Caixa-surpresa

const loot = new Map();               // ilha → caixa-surpresa
const nextLootAt = new Map(ISLANDS.map((i) => [i.id, Date.now() + (25 + Math.random() * 50) * 1000]));
function rollPrize() {
  const r = Math.random();
  if (r < 0.62) return { kind: 'money', amount: 20 + Math.floor(Math.random() * 90) };
  if (r < 0.84) return { kind: 'item', item: pick(['flowers', 'chocolate', 'teddy']), qty: 1 };
  if (r < 0.95) return { kind: 'money', amount: 250 };
  return { kind: 'item', item: 'ring', qty: 1 };
}
function updateLoot(now) {
  for (const isl of ISLANDS) {
    const box = loot.get(isl.id);
    if (box && now > box.until) {
      loot.delete(isl.id);
      broadcast({ t: 'lootGone', id: box.id, island: isl.id });
    }
    if (!loot.has(isl.id) && now > nextLootAt.get(isl.id)) {
      const spot = pick(ISLAND_LOOT[isl.id]);
      const fresh = { id: crypto.randomBytes(4).toString('hex'), island: isl.id, x: spot.x, z: spot.z, until: now + 80 * 1000 };
      loot.set(isl.id, fresh);
      broadcast({ t: 'loot', loot: fresh });
      nextLootAt.set(isl.id, now + (150 + Math.random() * 90) * 1000);
    }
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
  if (!look || typeof look !== 'object') look = { avatar: 'Female_Adult_01', height: 1 };
  const wantIsland = typeof m.island === 'string' && ISLAND_BY_ID[m.island] ? m.island : null;
  const lotId = assignLot(save, wantIsland, !!m.move);
  if (save && save.lotId && save.lotId !== lotId && lotData.owners[save.lotId] === uid) {
    delete lotData.owners[save.lotId]; lotsDirty = true;          // mudou de ilha: libera a casa antiga
  }
  if (!lotData.owners[lotId]) {
    lotData.owners[lotId] = uid; lotsDirty = true;
    // casa nova: os móveis voltam ao padrão
    if (!save || save.lotId !== lotId) lotData.furniture[lotId] = defaultHouseFurniture(lotId);
  }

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
    loot: loot.get(LOT_BY_ID[lotId].island) || null,
    islands: ISLANDS.map((i) => ({ id: i.id, players: playersIn(i.id) })),
  });
  broadcast({ t: 'join', player: publicPlayer(p) }, uid);
  console.log(`[+] ${name} (${uid}) entrou em ${LOT_BY_ID[lotId].name} (${LOT_BY_ID[lotId].island}) — ${players.size} online`);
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
    // Um erro ao tratar uma mensagem não pode derrubar o servidor (o jogo continuaria sem conexão)
    try {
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
        case 'movehome': {
          // Compra (se ainda não é dono) e muda a casa atual do jogador.
          const id = m.lotId;
          const lot = id && LOT_BY_ID[id];
          if (!lot || lot.type !== 'house' || !HOUSE_IDS.includes(id)) { send(ws, { t: 'movehome', ok: false, msg: 'Lote inválido.' }); break; }
          const isOwn = !!lotData.owners[id];
          if (!isOwn) { lotData.owners[id] = p.uid; lotsDirty = true; }
          const prev = p.lotId;
          p.lotId = id;
          p.state.homeId = id;
          if (!p.state.homes) p.state.homes = [];
          if (!p.state.homes.includes(id)) p.state.homes.push(id);
          // Não libera a casa antiga (continua comprada); só muda quem mora.
          p.dirty = true;
          // Notifica para broadcast do novo lote do jogador
          broadcast({ t: 'profile', uid: p.uid, name: p.name, look: p.look });
          broadcast({ t: 'leave', uid: p.uid });
          broadcast({ t: 'join', player: publicPlayer(p) });
          send(ws, { t: 'movehome', ok: true, lotId: id, prev, owned: isOwn });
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
          const lot = LOT_BY_ID[p.lotId];
          const list = m.furniture.slice(0, 200).filter((f) => f && typeof f.type === 'string' && CATALOG[f.type] && CATALOG[f.type].build
            && Number.isInteger(f.x) && Number.isInteger(f.z) && f.x >= lot.x && f.z >= lot.z && f.x < lot.x + lot.w && f.z < lot.z + lot.h).map((f) => ({
            type: f.type, x: f.x, z: f.z, rot: (((f.rot | 0) % 4) + 4) % 4,
          }));
          lotData.furniture[p.lotId] = list;
          lotsDirty = true;
          broadcast({ t: 'lot', lotId: p.lotId, furniture: list, uid: p.uid }, p.uid);
          break;
        }
        case 'lootOpen': {
          let found = null;
          for (const [isl, box] of loot) if (box.id === m.id) found = isl;
          if (!found) break;
          const prize = rollPrize();
          loot.delete(found);
          nextLootAt.set(found, Date.now() + (150 + Math.random() * 90) * 1000);
          broadcast({ t: 'lootGone', id: m.id, island: found });
          send(p.ws, { t: 'lootWon', prize });
          break;
        }
        case 'ping': {
          send(ws, { t: 'pong', ts: m.ts });
          break;
        }
        default: break;
      }
    } catch (e) { console.error('[erro ao processar mensagem]', (e && e.stack) || e); }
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
// Erros inesperados são registrados, mas não derrubam o servidor
process.on('uncaughtException', (e) => { console.error('[erro não tratado]', (e && e.stack) || e); });
process.on('unhandledRejection', (e) => { console.error('[promessa rejeitada]', (e && e.stack) || e); });
process.on('SIGINT', () => { flushAll(); process.exit(0); });
process.on('SIGTERM', () => { flushAll(); process.exit(0); });

server.listen(PORT, '0.0.0.0', () => {
  console.log(`🏘️  Porto Lumina rodando em http://localhost:${PORT}`);
});
