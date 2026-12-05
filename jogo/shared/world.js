// Mapa do Bairro Vivo — dados puros (sem DOM / THREE), usados pelo servidor e pelo cliente.
//
// O mundo é uma grade de W x H células (1 célula = 1 metro).
// Paredes ficam nas ARESTAS entre células (finas), móveis ocupam CÉLULAS.
//
// A cidade é dividida em quarteirões por ruas (5 células: calçada, 3 de asfalto, calçada):
//   colunas  x: 2–31 | 37–66 | 72–101 | 107–136
//   linhas   z: 2–19 | 25–42 | 48–65 | 71–88
// Na linha do meio fica a avenida central (z 43–47), com o comércio e os serviços.

import { CATALOG, itemCells, worldSlots } from './catalog.js';

/** Muda quando o desenho do mapa muda: os móveis salvos das casas voltam ao padrão. */
export const WORLD_VERSION = 3;

export const W = 139;
export const H = 91;

// Ruas: faixas de 5 células (calçada, 3 de asfalto, calçada)
export const STREETS_V = [32, 67, 102]; // x inicial
export const STREETS_H = [20, 43, 66]; // z inicial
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

// ─────────────────────────────────────────────────────────────
// Bairros (regiões da cidade)

export const DISTRICTS = [
  { id: 'flores', name: 'Vila das Flores', icon: '🌸', color: '#e86a92', rects: [[0, 0, 67, 20]] },
  { id: 'ipe', name: 'Jardim Ipê', icon: '🌼', color: '#d9a520', rects: [[67, 0, 139, 20]] },
  { id: 'centro', name: 'Centro', icon: '🏙️', color: '#3d6fb6', rects: [[0, 20, 139, 47], [32, 47, 106, 66]] },
  { id: 'acacias', name: 'Jardim das Acácias', icon: '🌳', color: '#b5651d', rects: [[0, 47, 32, 91]] },
  { id: 'vila', name: 'Vila Nova', icon: '🏡', color: '#4a9d8f', rects: [[106, 47, 139, 91]] },
  { id: 'sul', name: 'Zona Sul', icon: '🏭', color: '#6b7280', rects: [[32, 66, 106, 91]] },
];
export const DISTRICT_BY_ID = Object.fromEntries(DISTRICTS.map((d) => [d.id, d]));

/** Bairro de um ponto do mapa (ou null). */
export function districtAt(x, z) {
  for (const d of DISTRICTS) for (const r of d.rects) {
    if (x >= r[0] && x < r[2] && z >= r[1] && z < r[3]) return d;
  }
  return null;
}

// Paletas das casas
export const HOUSE_STYLES = [
  { wall: 0xf4e3c1, floor: 'wood', accent: 0xd97b66 },
  { wall: 0xf7d6d0, floor: 'wood2', accent: 0xc96f7a },
  { wall: 0xfbe8c8, floor: 'tile', accent: 0xe09f3e },
  { wall: 0xe8dff5, floor: 'wood', accent: 0x8e7cc3 },
  { wall: 0xfdf0b8, floor: 'wood2', accent: 0xd4a017 },
  { wall: 0xd9ead3, floor: 'wood', accent: 0x6a994e },
  { wall: 0xcfe3f1, floor: 'wood2', accent: 0x5b8fb9 },
  { wall: 0xf2f2f2, floor: 'tile', accent: 0x7a7a7a },
  { wall: 0xe8c9a8, floor: 'wood', accent: 0xb5651d },
  { wall: 0xcfd8c0, floor: 'wood2', accent: 0x7a8f4e },
  { wall: 0xe6dcc6, floor: 'tile', accent: 0x9c6644 },
  { wall: 0xd7e9e6, floor: 'wood', accent: 0x4a9d8f },
];

// ─────────────────────────────────────────────────────────────
// Casas
//
// Cada casa tem 12 x 12 cômodos (células) dentro de um lote de 14 x 17.
// Coordenadas locais: x 0..11, z 0..11; z = 0 é o fundo e z = 12 é a frente (porta).
//
//   z=0  +-----------+-----------+
//        |  QUARTO   |  COZINHA  |
//   z=5  +----  -----+           |
//        | BANHEIRO |  CORREDOR  |  ESCRITÓRIO
//   z=8  +----  -----+----  -----+
//        |        SALA           |
//   z=12 +----------  -----------+
//
// `mirror` espelha em X e `face: 'N'` espelha em Z (porta para o norte).

export const HOUSE_W = 12;
export const HOUSE_D = 12;
export const HOUSE_LOT_W = 14;
export const HOUSE_LOT_H = 17;
const HOUSE_DOOR_X = 6;

const HOUSE_PARTS = [
  { o: 'V', line: 6, from: 0, to: 7, door: [] },        // quarto/corredor | cozinha/escritório
  { o: 'H', line: 5, from: 0, to: 5, door: [4] },        // quarto | banheiro + corredor
  { o: 'V', line: 4, from: 5, to: 7, door: [6] },        // banheiro | corredor
  { o: 'H', line: 5, from: 6, to: 11, door: [11] },      // cozinha | escritório
  { o: 'H', line: 8, from: 0, to: 3, door: [] },         // banheiro | sala
  { o: 'H', line: 8, from: 6, to: 11, door: [8] },       // escritório | sala
];

const HOUSE_ROOMS = [
  { id: 'quarto', name: 'Quarto', x0: 0, z0: 0, x1: 5, z1: 4, floor: 'style' },
  { id: 'cozinha', name: 'Cozinha', x0: 6, z0: 0, x1: 11, z1: 4, floor: 'tile' },
  { id: 'banheiro', name: 'Banheiro', x0: 0, z0: 5, x1: 3, z1: 7, floor: 'bath' },
  { id: 'corredor', name: 'Corredor', x0: 4, z0: 5, x1: 5, z1: 7, floor: 'style' },
  { id: 'escritorio', name: 'Escritório', x0: 6, z0: 5, x1: 11, z1: 7, floor: 'style' },
  { id: 'sala', name: 'Sala', x0: 0, z0: 8, x1: 11, z1: 11, floor: 'style' },
];

function houseLot(id, name, x, z, face, style, mirror) {
  const flip = face === 'N';
  const x0 = x + 1, x1 = x + HOUSE_W;
  const z0 = flip ? z + 4 : z + 1;
  const z1 = z0 + HOUSE_D - 1;
  const mx = (lx, w = 1) => (mirror ? HOUSE_W - (lx + w) : lx);
  const mz = (lz, h = 1) => (flip ? HOUSE_D - (lz + h) : lz);
  const parts = HOUSE_PARTS.map((p) => {
    const len = p.to - p.from + 1;
    if (p.o === 'V') {
      const a = mz(p.from, len);
      return { o: 'V', line: x0 + (mirror ? HOUSE_W - p.line : p.line), from: z0 + a, to: z0 + a + len - 1, door: p.door.map((d) => z0 + mz(d)) };
    }
    const a = mx(p.from, len);
    return { o: 'H', line: z0 + (flip ? HOUSE_D - p.line : p.line), from: x0 + a, to: x0 + a + len - 1, door: p.door.map((d) => x0 + mx(d)) };
  });
  const rooms = HOUSE_ROOMS.map((r) => {
    const w = r.x1 - r.x0 + 1, h = r.z1 - r.z0 + 1;
    const rx = mx(r.x0, w), rz = mz(r.z0, h);
    return { id: r.id, name: r.name, floor: r.floor, x0: x0 + rx, z0: z0 + rz, x1: x0 + rx + w - 1, z1: z0 + rz + h - 1 };
  });
  const doorX = x0 + mx(HOUSE_DOOR_X);
  return {
    id, type: 'house', name, x, z, w: HOUSE_LOT_W, h: HOUSE_LOT_H, face, style, mirror, flipZ: flip,
    shell: {
      x0, z0, x1, z1,
      doors: [{ side: face, cells: [doorX] }],
      parts, rooms,
    },
    door: { x: doorX + 0.5, z: face === 'S' ? z1 + 1.5 : z0 - 0.5, inside: { x: doorX + 0.5, z: face === 'S' ? z1 + 0.5 : z0 + 0.5 } },
  };
}

// ─────────────────────────────────────────────────────────────
// Locais públicos

/**
 * Lote público. `shell` = [x0, z0, x1, z1] em coordenadas do mundo; `doorCells` = colunas (S/N)
 * ou linhas (L/O) da porta. `face` é o lado da porta ('S' = sul, 'N' = norte).
 */
function place(id, type, name, x, z, w, h, face, sign, colors, shell, doorCells, extra = {}) {
  const [x0, z0, x1, z1] = shell;
  const n = doorCells.length;
  const mid = doorCells.reduce((a, b) => a + b, 0) / n + 0.5;
  const horizontal = face === 'S' || face === 'N';
  const door = extra.door || (horizontal
    ? { x: mid, z: face === 'S' ? z1 + 1.5 : z0 - 0.5 }
    : { x: face === 'E' ? x1 + 1.5 : x0 - 0.5, z: mid });
  return {
    id, type, name, x, z, w, h, face, sign, colors,
    shell: { x0, z0, x1, z1, doors: [{ side: face, cells: doorCells }], parts: [], rooms: [], ...(extra.shell || {}) },
    door,
  };
}

export const LOTS = [
  // ── Vila das Flores (noroeste) — portas para o sul
  houseLot('casa1', 'Casa 1', 2, 2, 'S', 0, false),
  houseLot('casa2', 'Casa 2', 17, 2, 'S', 1, true),
  houseLot('casa3', 'Casa 3', 38, 2, 'S', 2, false),
  houseLot('casa4', 'Casa 4', 53, 2, 'S', 3, true),
  // ── Jardim Ipê (nordeste)
  houseLot('casa5', 'Casa 5', 72, 2, 'S', 4, false),
  houseLot('casa6', 'Casa 6', 87, 2, 'S', 5, true),
  houseLot('casa7', 'Casa 7', 107, 2, 'S', 6, false),
  houseLot('casa8', 'Casa 8', 122, 2, 'S', 7, true),
  // ── Centro (avenida central)
  {
    id: 'parque', type: 'park', name: 'Parque Central', x: 2, z: 25, w: 30, h: 18, sign: 'PARQUE', face: 'S',
    shell: null, door: { x: 17, z: 41.5 },
  },
  place('cafe', 'cafe', 'Café', 38, 28, 15, 15, 'S', 'CAFÉ',
    { wall: 0xf3e9dc, floor: 'checker', accent: 0xb5651d }, [39, 29, 51, 40], [45]),
  place('loja', 'shop', 'Loja de Presentes', 54, 28, 13, 15, 'S', 'PRESENTES',
    { wall: 0xfdf1d6, floor: 'tile', accent: 0x2a9d8f }, [55, 29, 65, 40], [60]),
  place('escritorio', 'office', 'Escritório', 72, 28, 22, 15, 'S', 'ESCRITÓRIO',
    { wall: 0xdfe7ee, floor: 'carpet', accent: 0x3d6fb6 }, [73, 29, 92, 40], [82]),
  place('barbearia', 'barber', 'Barbearia', 94, 28, 8, 15, 'S', 'BARBEARIA',
    { wall: 0xe9eef2, floor: 'tile', accent: 0x5b8fb9 }, [95, 30, 100, 40], [98]),
  place('residencial', 'apartment', 'Residencial', 107, 28, 14, 15, 'S', 'RESIDENCIAL',
    { wall: 0xe9dccb, floor: 'tile', accent: 0x9c6644 }, [108, 30, 119, 39], [112, 113, 114, 115], { shell: { closed: true } }),
  place('cinema', 'cinema', 'Cinema', 122, 28, 14, 15, 'S', 'CINEMA',
    { wall: 0x4a4266, floor: 'cinema', accent: 0xe4572e }, [123, 30, 134, 40], [128]),
  // ── Centro (lado sul da avenida)
  place('mercado', 'market', 'Mercado', 37, 48, 16, 15, 'N', 'MERCADO',
    { wall: 0xe8f1e4, floor: 'tile', accent: 0x2a9d8f }, [38, 50, 51, 62], [44, 45]),
  place('restaurante', 'restaurant', 'Restaurante', 54, 48, 13, 15, 'N', 'RESTAURANTE',
    { wall: 0xf6e4d2, floor: 'wood2', accent: 0xc0392b }, [55, 50, 65, 62], [60], {
      shell: {
        parts: [{ o: 'H', line: 58, from: 55, to: 65, door: [57] }],
        rooms: [
          { id: 'salao', name: 'Salão', floor: 'wood2', x0: 55, z0: 50, x1: 65, z1: 57 },
          { id: 'cozinha', name: 'Cozinha', floor: 'tile', x0: 55, z0: 58, x1: 65, z1: 62 },
        ],
      },
    }),
  place('hospital', 'hospital', 'Hospital', 72, 48, 15, 15, 'N', 'HOSPITAL',
    { wall: 0xf2f6f8, floor: 'tile', accent: 0x2a9d8f }, [73, 50, 85, 62], [79]),
  place('escola', 'school', 'Escola', 88, 48, 14, 15, 'N', 'ESCOLA',
    { wall: 0xfdf6e3, floor: 'wood2', accent: 0x3d6fb6 }, [89, 50, 100, 62], [94]),
  // ── Jardim das Acácias (sudoeste) — portas para o norte
  houseLot('casa13', 'Casa 13', 2, 48, 'N', 10, true),
  houseLot('casa14', 'Casa 14', 17, 48, 'N', 11, false),
  houseLot('casa9', 'Casa 9', 2, 71, 'N', 8, false),
  houseLot('casa10', 'Casa 10', 17, 71, 'N', 9, true),
  // ── Zona Sul
  place('fabrica', 'factory', 'Fábrica', 38, 71, 14, 16, 'N', 'FÁBRICA',
    { wall: 0xcfd4d8, floor: 'concrete', accent: 0xe4572e }, [39, 73, 50, 84], [44]),
  place('estudio', 'studio', 'Estúdio de Arte', 53, 71, 14, 16, 'N', 'ESTÚDIO',
    { wall: 0xfaf3e8, floor: 'wood', accent: 0x8e7cc3 }, [54, 73, 65, 84], [59]),
  place('academia', 'gym', 'Academia', 72, 71, 14, 16, 'N', 'ACADEMIA',
    { wall: 0xe6e1f2, floor: 'rubber', accent: 0xe4572e }, [73, 73, 84, 84], [78]),
  place('biblioteca', 'library', 'Biblioteca', 88, 71, 14, 16, 'N', 'BIBLIOTECA',
    { wall: 0xefe6d6, floor: 'carpet', accent: 0x9c6644 }, [89, 73, 100, 84], [94]),
  // ── Vila Nova (sudeste)
  houseLot('casa15', 'Casa 15', 107, 48, 'N', 3, true),
  houseLot('casa16', 'Casa 16', 122, 48, 'N', 6, false),
  houseLot('casa11', 'Casa 11', 107, 71, 'N', 11, true),
  houseLot('casa12', 'Casa 12', 122, 71, 'N', 1, false),
];
for (const lot of LOTS) {
  const d = districtAt(lot.x + lot.w / 2, lot.z + lot.h / 2);
  lot.district = d ? d.id : null;
}

export const LOT_BY_ID = Object.fromEntries(LOTS.map((l) => [l.id, l]));
export const HOUSE_IDS = LOTS.filter((l) => l.type === 'house').map((l) => l.id);

export function findLotAt(x, z) {
  for (const l of LOTS) if (x >= l.x && x < l.x + l.w && z >= l.z && z < l.z + l.h) return l;
  return null;
}

/** Células que precisam ficar livres para não trancar portas (entrada e portas internas). */
export function keepClear(lot) {
  const s = lot.shell, out = new Set();
  const add = (x, z) => out.add(x + ',' + z);
  for (const d of s.doors) {
    for (const c of d.cells) {
      if (d.side === 'S') { add(c, s.z1); add(c, s.z1 + 1); add(c, s.z1 + 2); }
      else if (d.side === 'N') { add(c, s.z0); add(c, s.z0 - 1); add(c, s.z0 - 2); }
      else if (d.side === 'W') { add(s.x0, c); add(s.x0 - 1, c); add(s.x0 - 2, c); }
      else { add(s.x1, c); add(s.x1 + 1, c); add(s.x1 + 2, c); }
    }
  }
  for (const p of s.parts || []) for (const c of p.door || []) {
    if (p.o === 'V') { add(p.line - 1, c); add(p.line, c); }
    else { add(c, p.line - 1); add(c, p.line); }
  }
  return out;
}

// ─────────────────────────────────────────────────────────────
// Móveis dos locais públicos

const DESK_ACTS = { acts: ['work', 'playGames'] };
const F = (type, x, z, rot = 0, extra = null) => (extra ? { type, x, z, rot, ...extra } : { type, x, z, rot });

const PUBLIC_FURNITURE = {
  cafe: [
    F('cafeCounter', 40, 30), F('cafeCounter', 42, 30), F('cafeCounter', 44, 30),
    F('cafeCounter', 46, 30), F('cafeCounter', 48, 30),
    F('coffeeMachine', 45, 29),
    F('vending', 51, 29, 3),
    ...[[40, 33], [43, 33], [47, 33], [50, 33], [40, 36], [43, 36], [47, 36], [50, 36]].map(([x, z]) => F('diningTable', x, z, 0, { acts: ['sit'] })),
    F('plant', 39, 40), F('plant', 51, 40),
  ],
  loja: [
    F('shelf', 56, 29), F('shelf', 58, 29), F('shelf', 62, 29), F('shelf', 64, 29),
    F('shelf', 56, 33), F('shelf', 58, 33), F('shelf', 62, 33), F('shelf', 64, 33),
    F('shelf', 56, 36), F('shelf', 58, 36), F('shelf', 62, 36), F('shelf', 64, 36),
    F('cafeCounter', 59, 38, 0, { acts: ['shop'], label: 'Balcão da loja' }),
    F('plant', 55, 40), F('plant', 65, 40),
  ],
  escritorio: [
    F('desk', 74, 29, 0, DESK_ACTS), F('desk', 77, 29, 0, DESK_ACTS), F('desk', 80, 29, 0, DESK_ACTS),
    F('desk', 85, 29, 0, DESK_ACTS), F('desk', 88, 29, 0, DESK_ACTS), F('desk', 91, 29, 0, DESK_ACTS),
    F('desk', 74, 33, 0, DESK_ACTS), F('desk', 77, 33, 0, DESK_ACTS), F('desk', 80, 33, 0, DESK_ACTS),
    F('desk', 85, 33, 0, DESK_ACTS), F('desk', 88, 33, 0, DESK_ACTS), F('desk', 91, 33, 0, DESK_ACTS),
    F('diningTable', 86, 38, 0, { acts: ['sit'] }), F('diningTable', 89, 38, 0, { acts: ['sit'] }),
    F('bookshelf', 74, 40, 2), F('sofa', 77, 40, 2),
    F('vending', 73, 36, 1),
    F('plant', 92, 40), F('plant', 73, 38),
  ],
  barbearia: [
    F('barberChair', 95, 31, 1), F('barberChair', 95, 34, 1), F('barberChair', 95, 37, 1),
    F('bench', 99, 37, 3),
    F('shelf', 100, 33, 3),
    F('plant', 100, 30),
  ],
  cinema: [
    F('cinemaScreen', 126, 30),
    F('cafeCounter', 131, 39, 0, { acts: ['popcorn'], label: 'Pipocaria' }),
    F('vending', 123, 40, 1),
    ...[33, 35, 37].flatMap((z) => [124, 125, 126, 127, 130, 131, 132, 133].map((x) => F('theaterSeat', x, z, 2))),
  ],
  mercado: [
    F('cashRegister', 41, 53, 2, { acts: ['work', 'browse'], job: 'mercado' }),
    F('cashRegister', 47, 53, 2, { acts: ['work', 'browse'], job: 'mercado' }),
    ...[56, 58, 60].flatMap((z) => [39, 42, 47, 50].map((x) => F('shelf', x, z, 2))),
    F('fridge', 38, 62, 2), F('fridge', 39, 62, 2), F('fridge', 40, 62, 2),
    F('vending', 51, 62, 2),
    F('plant', 38, 50), F('plant', 51, 50),
  ],
  restaurante: [
    F('diningTable', 56, 51, 0, { acts: ['meal', 'sit'] }), F('diningTable', 63, 51, 0, { acts: ['meal', 'sit'] }),
    F('diningTable', 56, 55, 0, { acts: ['meal', 'sit'] }), F('diningTable', 63, 55, 0, { acts: ['meal', 'sit'] }),
    F('cafeCounter', 61, 57, 2),
    F('stove', 55, 59, 1, { acts: ['work'], job: 'restaurante' }),
    F('stove', 55, 60, 1, { acts: ['work'], job: 'restaurante' }),
    F('kitchenCounter', 55, 61, 1),
    F('kitchenCounter', 58, 62, 2),
    F('fridge', 61, 62, 2),
    F('sink', 63, 62, 2),
    F('plant', 65, 50),
  ],
  hospital: [
    F('desk', 78, 52, 0, { acts: ['work'], job: 'hospital' }),
    F('bench', 74, 55),
    F('vending', 73, 53, 1),
    F('sink', 85, 55, 3),
    F('plant', 73, 50), F('plant', 85, 50),
    F('hospitalBed', 74, 58, 2), F('hospitalBed', 84, 58, 2),
    F('hospitalBed', 74, 61, 2), F('hospitalBed', 77, 61, 2), F('hospitalBed', 81, 61, 2), F('hospitalBed', 84, 61, 2),
  ],
  escola: [
    ...[53, 55, 57, 59].flatMap((z) => [90, 92, 96, 98].map((x) => F('schoolDesk', x, z))),
    F('blackboard', 94, 62, 2, { acts: ['work'], job: 'escola' }),
    F('bookshelf', 89, 62, 2),
    F('plant', 100, 50), F('plant', 89, 50),
  ],
  fabrica: [
    ...[75, 78, 81].flatMap((z) => [40, 43, 47].map((x) => F('workbench', x, z, 0, { acts: ['work'], job: 'fabrica' }))),
    F('shelf', 40, 84, 2), F('shelf', 43, 84, 2), F('shelf', 47, 84, 2),
    F('vending', 50, 73, 3),
    F('chimney', 50, 85),
  ],
  estudio: [
    ...[[55, 75], [58, 75], [61, 75], [64, 75], [55, 79], [64, 79], [61, 81], [64, 81]].map(([x, z]) => F('easel', x, z, 0, { acts: ['paint'], bonus: 1.6 })),
    F('sofa', 56, 84, 2),
    F('bookshelf', 61, 84, 2),
    F('lamp', 65, 84),
    F('plant', 54, 84),
    F('rug', 57, 77), F('rug', 62, 77),
  ],
  academia: [
    F('treadmill', 74, 82, 2), F('treadmill', 76, 82, 2), F('treadmill', 80, 82, 2), F('treadmill', 82, 82, 2),
    F('bike', 74, 78, 2), F('bike', 76, 78, 2), F('bike', 80, 78, 2), F('bike', 82, 78, 2),
    F('dumbbells', 73, 75, 1), F('dumbbells', 73, 77, 1),
    F('rug', 77, 76), F('rug', 80, 75),
    F('vending', 84, 75, 3),
    F('plant', 73, 73), F('plant', 84, 73),
  ],
  biblioteca: [
    F('bookshelf', 90, 84, 2), F('bookshelf', 93, 84, 2), F('bookshelf', 96, 84, 2), F('bookshelf', 98, 84, 2),
    F('bookshelf', 90, 80, 2), F('bookshelf', 93, 80, 2), F('bookshelf', 96, 80, 2), F('bookshelf', 98, 80, 2),
    F('desk', 90, 75, 2, { acts: ['study', 'workHome'] }), F('desk', 97, 75, 2, { acts: ['study', 'workHome'] }),
    F('armchair', 93, 77), F('armchair', 95, 77),
    F('lamp', 100, 73),
    F('plant', 89, 73), F('plant', 100, 84),
  ],
  parque: [
    F('fountain', 16, 33),
    F('bench', 13, 31), F('bench', 19, 31), F('bench', 13, 36, 2), F('bench', 19, 36, 2),
    F('chessTable', 6, 28), F('chessTable', 24, 38),
    F('tree', 3, 26), F('tree', 3, 41), F('tree', 30, 26), F('tree', 30, 41),
    F('tree', 10, 26), F('tree', 21, 26), F('tree', 8, 41), F('tree', 23, 41),
    F('tree', 3, 31), F('tree', 30, 34), F('tree', 12, 29), F('tree', 19, 38),
    F('flowerbed', 15, 31), F('flowerbed', 18, 31), F('flowerbed', 15, 36), F('flowerbed', 18, 36),
    F('vending', 30, 30, 3),
    F('streetLamp', 2, 25), F('streetLamp', 31, 25), F('streetLamp', 2, 42), F('streetLamp', 31, 42),
  ],
};

// Postes: cruzamentos, avenida central e ruas verticais
for (const sx of STREETS_V) for (const sz of STREETS_H) {
  PUBLIC_FURNITURE.parque.push(
    F('streetLamp', sx, sz), F('streetLamp', sx + 4, sz),
    F('streetLamp', sx, sz + 4), F('streetLamp', sx + 4, sz + 4),
  );
}
for (const x of [40, 66, 90, 120]) PUBLIC_FURNITURE.parque.push(F('streetLamp', x, 43), F('streetLamp', x, 47));
for (const sx of STREETS_V) for (const z of [12, 80]) PUBLIC_FURNITURE.parque.push(F('streetLamp', sx, z), F('streetLamp', sx + 4, z));

export function publicFurniture() {
  const out = [];
  for (const [lotId, list] of Object.entries(PUBLIC_FURNITURE)) {
    for (const f of list) out.push({ ...f, lot: lotId, public: true });
  }
  return out;
}

// ─────────────────────────────────────────────────────────────
// Móveis padrão das casas

// Template em coordenadas locais (origem = canto do fundo da casa, 12 x 12)
const HOUSE_TEMPLATE = [
  // Quarto
  { type: 'bed', x: 0, z: 0, rot: 0 },
  { type: 'nightstand', x: 2, z: 0, rot: 0 },
  { type: 'wardrobe', x: 3, z: 0, rot: 0 },
  { type: 'plant', x: 5, z: 0, rot: 0 },
  // Banheiro
  { type: 'bathtub', x: 0, z: 5, rot: 0 },
  { type: 'shower', x: 2, z: 5, rot: 0 },
  { type: 'toilet', x: 3, z: 7, rot: 2 },
  { type: 'sink', x: 0, z: 7, rot: 1 },
  // Cozinha
  { type: 'fridge', x: 6, z: 0, rot: 1 },
  { type: 'stove', x: 6, z: 1, rot: 1 },
  { type: 'kitchenCounter', x: 6, z: 2, rot: 1 },
  { type: 'kitchenCounter', x: 8, z: 0, rot: 0 },
  { type: 'kitchenCounter', x: 10, z: 0, rot: 0 },
  { type: 'diningTable', x: 9, z: 2, rot: 0 },
  // Escritório
  { type: 'desk', x: 6, z: 5, rot: 0 },
  { type: 'bookshelf', x: 8, z: 5, rot: 0 },
  { type: 'easel', x: 11, z: 6, rot: 3 },
  // Sala
  { type: 'tv', x: 0, z: 8, rot: 0 },
  { type: 'sofa', x: 0, z: 11, rot: 2 },
  { type: 'coffeeTable', x: 0, z: 9, rot: 0 },
  { type: 'rug', x: 0, z: 9, rot: 0 },
  { type: 'armchair', x: 3, z: 9, rot: 3 },
  { type: 'lamp', x: 3, z: 11, rot: 0 },
  { type: 'rug', x: 5, z: 9, rot: 0 },
  { type: 'musicStool', x: 7, z: 10, rot: 2 },
  { type: 'bookshelf', x: 9, z: 8, rot: 0 },
  { type: 'plant', x: 11, z: 8, rot: 0 },
];

function mapHouseItem(f, lot) {
  const def = CATALOG[f.type];
  const fw = f.rot % 2 === 0 ? def.w : def.d;
  const fh = f.rot % 2 === 0 ? def.d : def.w;
  let rot = f.rot, x = f.x, z = f.z;
  if (lot.mirror) {
    x = HOUSE_W - (x + fw);
    if (rot === 1) rot = 3; else if (rot === 3) rot = 1;
  }
  if (lot.flipZ) {
    z = HOUSE_D - (z + fh);
    if (rot === 0) rot = 2; else if (rot === 2) rot = 0;
  }
  return { type: f.type, x: lot.shell.x0 + x, z: lot.shell.z0 + z, rot };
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
  apartmentDoor: [{ x: 112.5, z: 40.5 }, { x: 113.5, z: 40.5 }, { x: 114.5, z: 40.5 }, { x: 115.5, z: 40.5 }],
  barista: { x: 46.5, z: 29.5, yaw: 0, pose: 'cook' },
  waiter: { x: 46.5, z: 34.5, yaw: 0, pose: 'idle' },
  boss: { x: 83.5, z: 30.5, yaw: 0, pose: 'idle' },
  coworker: { x: 85.5, z: 30.5, yaw: Math.PI, pose: 'work' },
  trainer: { x: 79.5, z: 79.5, yaw: Math.PI, pose: 'idle' },
  shopkeeper: { x: 60.0, z: 37.5, yaw: 0, pose: 'idle' },
  musician: { x: 21.5, z: 37.5, yaw: Math.PI, pose: 'play' },
  gardener: [
    { x: 15.5, z: 32.5, yaw: Math.PI, pose: 'use' },
    { x: 18.5, z: 35.5, yaw: 0, pose: 'use' },
    { x: 10.5, z: 27.5, yaw: Math.PI, pose: 'use' },
  ],
  chef: [
    { x: 56.5, z: 59.5, yaw: -Math.PI / 2, pose: 'cook' },
    { x: 56.5, z: 60.5, yaw: -Math.PI / 2, pose: 'cook' },
  ],
  cashier: [
    { x: 42.0, z: 54.5, yaw: Math.PI, pose: 'cashier' },
    { x: 48.0, z: 54.5, yaw: Math.PI, pose: 'cashier' },
  ],
  doctor: [
    { x: 78.5, z: 53.5, yaw: Math.PI, pose: 'work' },
    { x: 76.5, z: 60.5, yaw: Math.PI / 2, pose: 'idle' },
  ],
  teacher: { x: 95.0, z: 61.5, yaw: Math.PI, pose: 'teach' },
  worker: [
    { x: 41.0, z: 76.5, yaw: Math.PI, pose: 'craft' },
    { x: 44.0, z: 76.5, yaw: Math.PI, pose: 'craft' },
    { x: 48.0, z: 76.5, yaw: Math.PI, pose: 'craft' },
  ],
  artist: [
    { x: 55.5, z: 76.5, yaw: Math.PI, pose: 'paint' },
    { x: 58.5, z: 76.5, yaw: Math.PI, pose: 'paint' },
    { x: 61.5, z: 76.5, yaw: Math.PI, pose: 'paint' },
  ],
  librarian: { x: 91.0, z: 83.5, yaw: Math.PI, pose: 'read' },
  barber: { x: 96.6, z: 34.5, yaw: -Math.PI / 2, pose: 'barberWork' },
  cafeSeats: seatsOf('cafe', ['diningTable']),
  parkSeats: [...seatsOf('parque', ['bench', 'chessTable'])],
  librarySeats: [...seatsOf('biblioteca', ['armchair']), ...seatsOf('estudio', ['sofa'])],
  parkStroll: [
    { x: 8.5, z: 31.5, yaw: 0, pose: 'idle' },
    { x: 25.5, z: 31.5, yaw: Math.PI, pose: 'idle' },
    { x: 17.0, z: 39.5, yaw: Math.PI, pose: 'idle' },
    { x: 5.5, z: 35.5, yaw: Math.PI / 2, pose: 'idle' },
    { x: 27.5, z: 35.5, yaw: -Math.PI / 2, pose: 'idle' },
  ],
};

// Locais onde a caixa-surpresa pode aparecer (parque)
export const LOOT_SPOTS = [
  { x: 10.5, z: 29.5 }, { x: 23.5, z: 30.5 }, { x: 17.5, z: 27.5 }, { x: 17.5, z: 40.5 },
  { x: 7.5, z: 39.5 }, { x: 26.5, z: 39.5 }, { x: 12.5, z: 35.5 }, { x: 21.5, z: 33.5 },
];

/** Onde o avatar aparece na tela inicial. */
export const PREVIEW_SPOT = { x: 17, z: 38.2 };

export { PUBLIC_FURNITURE };
