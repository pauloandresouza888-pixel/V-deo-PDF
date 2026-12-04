// Mapa do Bairro Vivo — dados puros (sem DOM / THREE), usados pelo servidor e pelo cliente.
//
// O mundo é uma grade de W x H células (1 célula = 1 metro).
// Paredes ficam nas ARESTAS entre células (finas), móveis ocupam CÉLULAS.

import { CATALOG, footprint, itemCells, worldSlots } from './catalog.js';

export const W = 74;
export const H = 52;

// Ruas: faixas de 5 células (calçada, 3 de asfalto, calçada)
export const STREETS_V = [22, 48]; // x inicial
export const STREETS_H = [15, 31]; // z inicial
export const STREET_W = 5;

/** 0 = não é rua, 1 = calçada, 2 = asfalto */
export function streetKind(x, z) {
  for (const sx of STREETS_V) if (x >= sx && x < sx + STREET_W) {
    return (x === sx || x === sx + STREET_W - 1) ? 1 : 2;
  }
  for (const sz of STREETS_H) if (z >= sz && z < sz + STREET_W) {
    return (z === sz || z === sz + STREET_W - 1) ? 1 : 2;
  }
  return 0;
}

// Paletas das casas
export const HOUSE_STYLES = [
  { wall: 0xf4e3c1, floor: 'wood', accent: 0xd97b66 },
  { wall: 0xcfe3f1, floor: 'wood2', accent: 0x5b8fb9 },
  { wall: 0xf7d6d0, floor: 'tile', accent: 0xc96f7a },
  { wall: 0xd9ead3, floor: 'wood', accent: 0x6a994e },
  { wall: 0xe8dff5, floor: 'wood2', accent: 0x8e7cc3 },
  { wall: 0xfbe8c8, floor: 'tile', accent: 0xe09f3e },
  { wall: 0xd7e9e6, floor: 'wood', accent: 0x4a9d8f },
  { wall: 0xf2f2f2, floor: 'wood2', accent: 0x7a7a7a },
];

// ─────────────────────────────────────────────────────────────
// Lotes

function houseLot(id, name, x, z, face, style, mirror) {
  const w = 10, h = 13;
  const x0 = x + 1, x1 = x + 8;
  const z0 = face === 'S' ? z + 1 : z + 3;
  const z1 = face === 'S' ? z + 9 : z + 11;
  const flipZ = face === 'N';
  // Banheiro 3x3 num canto
  const vLine = x0 + (mirror ? 3 : 5);
  const hFrom = x0 + (mirror ? 0 : 5);
  const hTo = x0 + (mirror ? 2 : 7);
  const bathZ0 = flipZ ? z1 - 2 : z0;
  const bathZ1 = flipZ ? z1 : z0 + 2;
  const hLine = flipZ ? z1 - 2 : z0 + 3;
  const doorX = x0 + (mirror ? 2 : 5);
  return {
    id, type: 'house', name, x, z, w, h, face, style, mirror, flipZ,
    shell: {
      x0, z0, x1, z1,
      doors: [{ side: face, cells: [doorX] }],
      parts: [
        { o: 'V', line: vLine, from: bathZ0, to: bathZ1, door: [flipZ ? z1 - 1 : z0 + 1] },
        { o: 'H', line: hLine, from: hFrom, to: hTo, door: [] },
      ],
      bath: { x0: mirror ? x0 : x0 + 5, x1: mirror ? x0 + 2 : x1, z0: bathZ0, z1: bathZ1 },
    },
    door: { x: doorX + 0.5, z: face === 'S' ? z1 + 1.5 : z0 - 0.5, inside: { x: doorX + 0.5, z: face === 'S' ? z1 + 0.5 : z0 + 0.5 } },
  };
}

export const LOTS = [
  // Fileira norte (portas para o sul)
  houseLot('casa1', 'Casa 1', 2, 2, 'S', 0, false),
  houseLot('casa2', 'Casa 2', 12, 2, 'S', 1, true),
  houseLot('casa3', 'Casa 3', 27, 2, 'S', 2, false),
  houseLot('casa4', 'Casa 4', 37, 2, 'S', 3, true),
  houseLot('casa5', 'Casa 5', 53, 2, 'S', 4, false),
  houseLot('casa6', 'Casa 6', 63, 2, 'S', 5, true),
  // Fileira do meio
  {
    id: 'parque', type: 'park', name: 'Parque', x: 2, z: 20, w: 20, h: 11, sign: 'PARQUE',
    shell: null, door: { x: 12, z: 30.5 },
  },
  {
    id: 'cafe', type: 'cafe', name: 'Café', x: 27, z: 20, w: 20, h: 11, sign: 'CAFÉ',
    shell: { x0: 29, z0: 21, x1: 44, z1: 28, doors: [{ side: 'S', cells: [36, 37] }], parts: [] },
    door: { x: 37, z: 29.5 },
    colors: { wall: 0xf3e9dc, floor: 'checker', accent: 0xb5651d },
  },
  {
    id: 'escritorio', type: 'office', name: 'Escritório', x: 53, z: 20, w: 20, h: 11, sign: 'ESCRITÓRIO',
    shell: { x0: 55, z0: 21, x1: 70, z1: 28, doors: [{ side: 'S', cells: [62, 63] }], parts: [] },
    door: { x: 63, z: 29.5 },
    colors: { wall: 0xdfe7ee, floor: 'carpet', accent: 0x3d6fb6 },
  },
  // Fileira sul (portas para o norte)
  houseLot('casa7', 'Casa 7', 2, 36, 'N', 6, false),
  houseLot('casa8', 'Casa 8', 12, 36, 'N', 7, true),
  {
    id: 'academia', type: 'gym', name: 'Academia', x: 27, z: 36, w: 20, h: 13, sign: 'ACADEMIA',
    shell: { x0: 29, z0: 38, x1: 44, z1: 46, doors: [{ side: 'N', cells: [36, 37] }], parts: [] },
    door: { x: 37, z: 37.5 },
    colors: { wall: 0xe6e1f2, floor: 'rubber', accent: 0xe4572e },
  },
  {
    id: 'loja', type: 'shop', name: 'Loja', x: 53, z: 36, w: 10, h: 13, sign: 'LOJA',
    shell: { x0: 54, z0: 38, x1: 61, z1: 46, doors: [{ side: 'N', cells: [57, 58] }], parts: [] },
    door: { x: 58, z: 37.5 },
    colors: { wall: 0xfdf1d6, floor: 'tile', accent: 0x2a9d8f },
  },
  {
    id: 'residencial', type: 'apartment', name: 'Residencial', x: 63, z: 36, w: 10, h: 13, sign: 'RESIDENCIAL',
    shell: { x0: 64, z0: 39, x1: 71, z1: 46, doors: [{ side: 'N', cells: [67, 68] }], parts: [], closed: true },
    door: { x: 68, z: 38.5 },
    colors: { wall: 0xe9dccb, floor: 'tile', accent: 0x9c6644 },
  },
];

export const LOT_BY_ID = Object.fromEntries(LOTS.map((l) => [l.id, l]));
export const HOUSE_IDS = LOTS.filter((l) => l.type === 'house').map((l) => l.id);

export function findLotAt(x, z) {
  for (const l of LOTS) if (x >= l.x && x < l.x + l.w && z >= l.z && z < l.z + l.h) return l;
  return null;
}

// ─────────────────────────────────────────────────────────────
// Móveis dos locais públicos

const DESK_ACTS = { acts: ['work', 'playGames'] };
const F = (type, x, z, rot = 0, extra = null) => (extra ? { type, x, z, rot, ...extra } : { type, x, z, rot });

const PUBLIC_FURNITURE = {
  cafe: [
    F('cafeCounter', 30, 22), F('cafeCounter', 32, 22), F('cafeCounter', 34, 22),
    F('cafeCounter', 39, 22), F('cafeCounter', 41, 22),
    F('coffeeMachine', 31, 21), F('coffeeMachine', 40, 21),
    F('diningTable', 30, 24), F('diningTable', 33, 24), F('diningTable', 40, 24), F('diningTable', 43, 24),
    F('diningTable', 30, 26), F('diningTable', 33, 26), F('diningTable', 40, 26), F('diningTable', 43, 26),
    F('vending', 44, 22, 3),
    F('plant', 29, 28), F('plant', 44, 28),
  ],
  escritorio: [
    F('desk', 56, 22, 0, DESK_ACTS), F('desk', 59, 22, 0, DESK_ACTS), F('desk', 65, 22, 0, DESK_ACTS), F('desk', 68, 22, 0, DESK_ACTS),
    F('desk', 56, 25, 0, DESK_ACTS), F('desk', 59, 25, 0, DESK_ACTS), F('desk', 65, 25, 0, DESK_ACTS), F('desk', 68, 25, 0, DESK_ACTS),
    F('vending', 55, 28, 1),
    F('plant', 70, 28), F('plant', 55, 21),
  ],
  academia: [
    F('treadmill', 30, 45), F('treadmill', 32, 45), F('treadmill', 34, 45), F('treadmill', 41, 45), F('treadmill', 43, 45),
    F('dumbbells', 30, 40, 1), F('dumbbells', 30, 42, 1), F('dumbbells', 30, 44, 1),
    F('bike', 43, 40, 3), F('bike', 43, 42, 3),
    F('rug', 35, 41), F('rug', 38, 41),
    F('plant', 44, 38), F('plant', 29, 38),
  ],
  loja: [
    F('shelf', 55, 41), F('shelf', 59, 41), F('shelf', 55, 43), F('shelf', 59, 43),
    F('cafeCounter', 55, 45, 2, { acts: ['shop'], label: 'Balcão da loja' }),
    F('plant', 61, 46),
  ],
  parque: [
    F('fountain', 11, 24),
    F('bench', 9, 22), F('bench', 13, 22), F('bench', 9, 27, 2), F('bench', 13, 27, 2),
    F('bench', 6, 24, 1), F('bench', 16, 24, 3),
    F('chessTable', 4, 21), F('chessTable', 17, 21),
    F('tree', 3, 21), F('tree', 3, 29), F('tree', 19, 21), F('tree', 19, 29),
    F('tree', 8, 20), F('tree', 14, 30), F('tree', 5, 27), F('tree', 17, 27),
    F('flowerbed', 9, 24), F('flowerbed', 14, 24), F('flowerbed', 11, 21), F('flowerbed', 12, 21),
    F('vending', 20, 24, 3),
    F('streetLamp', 2, 20), F('streetLamp', 21, 20), F('streetLamp', 2, 30), F('streetLamp', 21, 30),
  ],
};

// Postes nos cantos dos cruzamentos
for (const sx of STREETS_V) for (const sz of STREETS_H) {
  PUBLIC_FURNITURE.parque.push(
    F('streetLamp', sx, sz), F('streetLamp', sx + 4, sz),
    F('streetLamp', sx, sz + 4), F('streetLamp', sx + 4, sz + 4),
  );
}

export function publicFurniture() {
  const out = [];
  for (const [lotId, list] of Object.entries(PUBLIC_FURNITURE)) {
    for (const f of list) out.push({ ...f, lot: lotId, public: true });
  }
  return out;
}

// ─────────────────────────────────────────────────────────────
// Móveis padrão das casas

// Template em coordenadas locais (origem = canto da casa, 8 x 9)
const HOUSE_TEMPLATE = [
  { type: 'bed', x: 0, z: 0, rot: 0 },
  { type: 'desk', x: 2, z: 0, rot: 0 },
  { type: 'fridge', x: 0, z: 3, rot: 1 },
  { type: 'stove', x: 0, z: 4, rot: 1 },
  { type: 'sofa', x: 1, z: 7, rot: 2 },
  { type: 'tv', x: 2, z: 4, rot: 0 },
  { type: 'bookshelf', x: 6, z: 8, rot: 2 },
  { type: 'toilet', x: 7, z: 2, rot: 3 },
  { type: 'shower', x: 6, z: 0, rot: 0 },
  { type: 'plant', x: 7, z: 5, rot: 0 },
];

function mapHouseItem(f, lot) {
  const def = CATALOG[f.type];
  const s = lot.shell;
  const fw = f.rot % 2 === 0 ? def.w : def.d;
  const fh = f.rot % 2 === 0 ? def.d : def.w;
  let rot = f.rot, x = f.x, z = f.z;
  if (lot.mirror) {
    x = 7 - (f.x + fw - 1);
    if (rot === 1) rot = 3; else if (rot === 3) rot = 1;
  }
  if (lot.flipZ) {
    z = 8 - (f.z + fh - 1);
    if (rot === 0) rot = 2; else if (rot === 2) rot = 0;
  }
  return { type: f.type, x: s.x0 + x, z: s.z0 + z, rot };
}

export function defaultHouseFurniture(lotId) {
  const lot = LOT_BY_ID[lotId];
  return HOUSE_TEMPLATE.map((f) => mapHouseItem(f, lot));
}

// ─────────────────────────────────────────────────────────────
// Grade de navegação

// Bits das arestas: 1 = parede, 2 = porta, (bits 2..4) = código da normal externa
// normal: 0 = N (0,-1), 1 = L (1,0), 2 = S (0,1), 3 = O (-1,0), 4 = interna
const NORMAL = { N: 0, E: 1, S: 2, W: 3 };

function addShell(g, shell) {
  const { x0, z0, x1, z1 } = shell;
  const doorAt = (side, c) => shell.doors.some((d) => d.side === side && d.cells.includes(c));
  for (let x = x0; x <= x1; x++) {
    g.wallH[x + z0 * W] = 1 | (NORMAL.N << 2);
    g.wallH[x + (z1 + 1) * W] = 1 | (NORMAL.S << 2);
    if (doorAt('N', x)) g.wallH[x + z0 * W] = 2 | (NORMAL.N << 2);
    if (doorAt('S', x)) g.wallH[x + (z1 + 1) * W] = 2 | (NORMAL.S << 2);
  }
  for (let z = z0; z <= z1; z++) {
    g.wallV[x0 + z * W] = 1 | (NORMAL.W << 2);
    g.wallV[(x1 + 1) + z * W] = 1 | (NORMAL.E << 2);
    if (doorAt('W', z)) g.wallV[x0 + z * W] = 2 | (NORMAL.W << 2);
    if (doorAt('E', z)) g.wallV[(x1 + 1) + z * W] = 2 | (NORMAL.E << 2);
  }
  for (const p of shell.parts || []) {
    for (let c = p.from; c <= p.to; c++) {
      const isDoor = p.door && p.door.includes(c);
      const idx = p.o === 'V' ? p.line + c * W : c + p.line * W;
      const arr = p.o === 'V' ? g.wallV : g.wallH;
      arr[idx] = isDoor ? 2 | (4 << 2) : 1 | (4 << 2);
    }
  }
  if (shell.closed) {
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) g.blocked[x + z * W] = 1;
  }
}

function blockItem(g, item) {
  const def = CATALOG[item.type];
  if (def.walk) return;
  for (const [x, z] of itemCells(item)) {
    if (x < 0 || z < 0 || x >= W || z >= H) continue;
    g.blocked[x + z * W] = 1;
  }
}

/**
 * Constrói a grade de navegação.
 * @param {Object<string, Array>} lotFurniture móveis atuais de cada casa { casa1: [...] }
 */
export function buildGrid(lotFurniture = null) {
  const g = {
    w: W, h: H,
    wallH: new Uint8Array(W * H),
    wallV: new Uint8Array(W * H),
    blocked: new Uint8Array(W * H),
  };
  for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
    if (x === 0 || z === 0 || x === W - 1 || z === H - 1) g.blocked[x + z * W] = 1;
  }
  for (const lot of LOTS) {
    if (lot.shell) addShell(g, lot.shell);
    const list = lot.type === 'house'
      ? (lotFurniture && lotFurniture[lot.id]) || defaultHouseFurniture(lot.id)
      : PUBLIC_FURNITURE[lot.id] || [];
    for (const f of list) blockItem(g, f);
  }
  return g;
}

export function isFree(g, x, z) {
  return x >= 0 && z >= 0 && x < g.w && z < g.h && !g.blocked[x + z * g.w];
}

/** Pode dar um passo ortogonal entre células vizinhas? */
export function canStep(g, x, z, dx, dz) {
  const nx = x + dx, nz = z + dz;
  if (!isFree(g, nx, nz) || !isFree(g, x, z)) return false;
  if (dx === 1) return !(g.wallV[nx + nz * g.w] & 1);
  if (dx === -1) return !(g.wallV[x + z * g.w] & 1);
  if (dz === 1) return !(g.wallH[nx + nz * g.w] & 1);
  return !(g.wallH[x + z * g.w] & 1);
}

/** Lista de trechos de parede (para renderização). */
export function wallRuns(g) {
  const runs = [];
  for (let z = 0; z < H; z++) {
    let start = -1, cur = -1;
    for (let x = 0; x <= W; x++) {
      const e = x < W ? g.wallH[x + z * W] : 0;
      const n = (e >> 2) & 7;
      if (e & 1 && n === cur && start >= 0) continue;
      if (start >= 0) runs.push({ o: 'H', line: z, a: start, b: x - 1, n: cur });
      start = (e & 1) ? x : -1;
      cur = (e & 1) ? n : -1;
    }
  }
  for (let x = 0; x < W; x++) {
    let start = -1, cur = -1;
    for (let z = 0; z <= H; z++) {
      const e = z < H ? g.wallV[x + z * W] : 0;
      const n = (e >> 2) & 7;
      if (e & 1 && n === cur && start >= 0) continue;
      if (start >= 0) runs.push({ o: 'V', line: x, a: start, b: z - 1, n: cur });
      start = (e & 1) ? z : -1;
      cur = (e & 1) ? n : -1;
    }
  }
  return runs;
}

/** Portas (arestas com porta) para renderização. */
export function doorEdges(g) {
  const out = [];
  for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
    const eh = g.wallH[x + z * W], ev = g.wallV[x + z * W];
    if (eh & 2) out.push({ o: 'H', line: z, c: x, n: (eh >> 2) & 7 });
    if (ev & 2) out.push({ o: 'V', line: x, c: z, n: (ev >> 2) & 7 });
  }
  return out;
}

// ─────────────────────────────────────────────────────────────
// Pontos de interesse dos NPCs

function seatsOf(lotId, types) {
  const out = [];
  for (const f of PUBLIC_FURNITURE[lotId] || []) {
    if (!types.includes(f.type)) continue;
    for (const s of worldSlots(f)) out.push({ x: s.x, z: s.z, yaw: s.yaw });
  }
  return out;
}

export const SPOTS = {
  apartmentDoor: [{ x: 67.5, z: 38.5 }, { x: 68.5, z: 38.5 }],
  barista: { x: 34.5, z: 21.5, yaw: 0, pose: 'work' },
  waiter: { x: 37.5, z: 23.5, yaw: 0, pose: 'idle' },
  boss: { x: 62.5, z: 21.5, yaw: 0, pose: 'idle' },
  coworker: { x: 65.5, z: 23.5, yaw: Math.PI, pose: 'work' },
  trainer: { x: 36.5, z: 43.5, yaw: Math.PI, pose: 'idle' },
  shopkeeper: { x: 56.0, z: 46.5, yaw: Math.PI, pose: 'idle' },
  musician: { x: 15.5, z: 28.5, yaw: Math.PI, pose: 'play' },
  gardener: [
    { x: 8.5, z: 25.5, yaw: Math.PI / 2, pose: 'use' },
    { x: 15.5, z: 23.5, yaw: -Math.PI / 2, pose: 'use' },
    { x: 12.5, z: 22.5, yaw: 0, pose: 'use' },
  ],
  cafeSeats: seatsOf('cafe', ['diningTable']),
  parkSeats: [...seatsOf('parque', ['bench', 'chessTable'])],
  parkStroll: [
    { x: 7.5, z: 23.5, yaw: 0, pose: 'idle' },
    { x: 14.5, z: 26.5, yaw: Math.PI, pose: 'idle' },
    { x: 11.5, z: 29.5, yaw: Math.PI, pose: 'idle' },
    { x: 3.5, z: 24.5, yaw: Math.PI / 2, pose: 'idle' },
    { x: 19.5, z: 26.5, yaw: -Math.PI / 2, pose: 'idle' },
  ],
};

// Locais onde a caixa-surpresa pode aparecer (parque)
export const LOOT_SPOTS = [
  { x: 7.5, z: 26.5 }, { x: 14.5, z: 23.5 }, { x: 11.5, z: 28.5 }, { x: 4.5, z: 23.5 },
  { x: 18.5, z: 23.5 }, { x: 9.5, z: 20.5 }, { x: 13.5, z: 29.5 }, { x: 2.5, z: 26.5 },
];

export { PUBLIC_FURNITURE };
