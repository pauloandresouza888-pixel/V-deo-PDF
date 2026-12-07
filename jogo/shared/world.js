// Mapa de Porto Lumina — dados puros (sem DOM / THREE), usados pelo servidor e pelo cliente.
//
// O mundo é um arquipélago: quatro ilhas numa grade de W x H células (1 célula = 1 metro).
// Paredes ficam nas ARESTAS entre células, móveis ocupam CÉLULAS.
// Cada ilha tem um formato próprio (função de "terra" + ruído), praias, ruas, lotes e moradores.
//
//   paraiso   — Sol Mar: praia, coqueiros e bangalôs
//   litoral   — Porto Lumina: centro histórico costeiro
//   metropole — Centro Lumina: a metrópole
//   suburbio  — Jardins Lumina: subúrbio de casas com jardim

import { CATALOG, itemCells, worldSlots } from './catalog.js';

/** Muda quando o desenho do mapa muda: os móveis salvos das casas voltam ao padrão. */
export const WORLD_VERSION = 5;

/** Identidade própria da cidade (estilo INZOI, como "BlissBay"). */
export const CITY_NAME = 'Porto Lumina';
export const CITY_TAGLINE = 'Uma cidade viva para você viver a sua vida.';

// Fator de escala do mundo: os bairros foram ampliados 4x (grade, ilhas, lotes, móveis).
export const K = 4;
export const W = 374 * K;
export const H = 300 * K;

// ─────────────────────────────────────────────────────────────
// Superfícies

export const SURF = {
  water: 0, sand: 1, grass: 2, asphalt: 3, sidewalk: 4, plaza: 5, path: 6, deck: 7, court: 8, rock: 9, yard: 10,
};
const SURF_NAME = Object.keys(SURF);

// ─────────────────────────────────────────────────────────────
// Ajudantes

const F = (type, x, z, rot = 0, extra = null) => (extra ? { type, x, z, rot, ...extra } : { type, x, z, rot });
const DESK = { acts: ['work', 'playGames'], job: 'escritorio' };
const rows = (type, x, z, n, dx, dz, rot = 0, extra = null) => Array.from({ length: n }, (_, i) => F(type, x + i * dx, z + i * dz, rot, extra));
const grid = (type, xs, zs, rot = 0, extra = null) => zs.flatMap((z) => xs.map((x) => F(type, x, z, rot, extra)));
const N = Math.PI, E = Math.PI / 2, S = 0, Wt = -Math.PI / 2;
/** Converte uma lista de móveis em coordenadas da ilha para coordenadas do lote. */
const toLot = (items, u, v) => items.map((f) => ({ ...f, x: f.x - u, z: f.z - v }));
const P = (x, z, yaw = 0, pose = 'idle') => ({ x, z, yaw, pose });

function lcg(seed) {
  let s = seed >>> 0 || 1;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
function hash2(x, z) {
  let h = (x * 374761393 + z * 668265263) | 0;
  h = (h ^ (h >>> 13)) * 1274126177 | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// ─────────────────────────────────────────────────────────────
// Plantas das casas (coordenadas locais: x 0..w-1, z 0..d-1; z = 0 é o fundo, z = d é a frente)
//
//  suburb (16 x 13)            beach (13 x 11)          colonial (12 x 14)        loft (12 x 10)
//  +-----+---+--------+        +------+-------+         +-----+------+           +-----+---+----+
//  |QUART|BA |COZINHA |        |QUARTO|COZINHA|         |QUART|COZINH|           |QUART|BA |ESC |
//  +-- --+-+ +        +        +--  --+--  --+         +-- --+--  --+           +-- --+---+-- -+
//  |ESC  |COR|JANTAR  |        |BANHO| SALA   |         |BANHO|JANTAR |           |   SALA     |
//  +-----+---+--------+        +-----+---  ---+         +-- --+------+           +------  -----+
//  |     SALA          |                                 |   SALA    |
//  +-------  ----------+                                 +-----  ----+

// Valores das casas (§) por plano — o jogador compra e escolhe em qual morar (estilo INZOI).
export const HOUSE_PRICE = { beach: 9000, colonial: 14000, loft: 26000, suburb: 22000 };
// Detalhes por plano (quartos/banheiros) para a tela de detalhes da casa.
export const HOUSE_DETAIL = {
  beach: { beds: 1, baths: 1, desc: 'Bangalô aconchegante à beira-mar' },
  colonial: { beds: 2, baths: 1, desc: 'Casa colonial com varanda' },
  loft: { beds: 1, baths: 1, desc: 'Loft moderno no centro' },
  suburb: { beds: 3, baths: 2, desc: 'Casa grande com jardim' },
};

const PLANS = {
  suburb: {
    w: 16, d: 13, lot: { w: 18, h: 18, ox: 1, oz: 1 }, door: 9, roof: 'gable',
    rooms: [
      { id: 'quarto', name: 'Quarto', x0: 0, z0: 0, x1: 4, z1: 4, floor: 'style' },
      { id: 'banheiro', name: 'Banheiro', x0: 5, z0: 0, x1: 7, z1: 3, floor: 'bath' },
      { id: 'corredor', name: 'Corredor', x0: 5, z0: 4, x1: 7, z1: 7, floor: 'style' },
      { id: 'cozinha', name: 'Cozinha', x0: 8, z0: 0, x1: 15, z1: 7, floor: 'tile' },
      { id: 'escritorio', name: 'Escritório', x0: 0, z0: 5, x1: 4, z1: 7, floor: 'style' },
      { id: 'sala', name: 'Sala', x0: 0, z0: 8, x1: 15, z1: 12, floor: 'style' },
    ],
    walls: [
      { o: 'V', line: 5, from: 0, to: 7, door: [4] },
      { o: 'V', line: 8, from: 0, to: 7, door: [6] },
      { o: 'H', line: 4, from: 5, to: 7, door: [6] },
      { o: 'H', line: 5, from: 0, to: 4, door: [2] },
      { o: 'H', line: 8, from: 0, to: 7, door: [6] },
    ],
    furniture: [
      F('bed', 0, 0), F('nightstand', 2, 0), F('wardrobe', 3, 0), F('plant', 4, 1), F('lamp', 0, 4), F('rug', 2, 2),
      F('bathtub', 5, 0), F('shower', 7, 0), F('toilet', 5, 3, 2), F('sink', 7, 3, 2),
      F('fridge', 8, 0, 1), F('stove', 8, 1, 1), F('kitchenCounter', 8, 2, 1), F('kitchenCounter', 10, 0), F('kitchenCounter', 12, 0),
      F('diningTable', 11, 2), F('plant', 15, 0),
      F('desk', 0, 5), F('bookshelf', 3, 5), F('plant', 0, 7), F('easel', 4, 7, 3),
      F('tv', 2, 8), F('sofa', 1, 11, 2), F('coffeeTable', 1, 9), F('rug', 1, 9), F('armchair', 4, 9, 3), F('lamp', 0, 12), F('plant', 0, 8),
      F('bookshelf', 15, 10, 3), F('musicStool', 11, 11, 2), F('rug', 11, 10), F('piano', 13, 12, 2),
    ],
  },
  beach: {
    w: 14, d: 12, lot: { w: 16, h: 17, ox: 1, oz: 3 }, door: 8, roof: 'thatch',
    rooms: [
      { id: 'quarto', name: 'Quarto', x0: 0, z0: 0, x1: 5, z1: 4, floor: 'style' },
      { id: 'cozinha', name: 'Cozinha', x0: 6, z0: 0, x1: 13, z1: 4, floor: 'tile' },
      { id: 'banheiro', name: 'Banheiro', x0: 0, z0: 5, x1: 2, z1: 9, floor: 'bath' },
      { id: 'sala', name: 'Sala', x0: 3, z0: 5, x1: 13, z1: 11, floor: 'style' },
      { id: 'entrada', name: 'Entrada', x0: 0, z0: 10, x1: 2, z1: 11, floor: 'style' },
    ],
    walls: [
      { o: 'V', line: 6, from: 0, to: 4, door: [3] },
      { o: 'H', line: 5, from: 0, to: 13, door: [8] },
      { o: 'V', line: 3, from: 5, to: 9, door: [7] },
    ],
    furniture: [
      F('bed', 0, 0), F('nightstand', 2, 0), F('wardrobe', 4, 0), F('lamp', 0, 4), F('rug', 3, 2), F('plant', 12, 4),
      F('fridge', 6, 0, 1), F('stove', 13, 0, 3), F('kitchenCounter', 8, 0), F('kitchenCounter', 10, 0), F('diningTable', 9, 2), F('plant', 13, 4),
      F('shower', 0, 5), F('toilet', 0, 9, 2), F('sink', 2, 9, 2),
      F('tv', 4, 5), F('sofa', 4, 9, 2), F('coffeeTable', 4, 7), F('rug', 4, 7), F('armchair', 7, 7, 3),
      F('bookshelf', 13, 6, 3), F('lamp', 3, 11), F('plant', 13, 11), F('musicStool', 10, 9, 2), F('beanBag', 11, 5), F('plant', 0, 11),
    ],
  },
  colonial: {
    w: 12, d: 14, lot: { w: 14, h: 18, ox: 1, oz: 1 }, door: 6, roof: 'tile',
    rooms: [
      { id: 'quarto', name: 'Quarto', x0: 0, z0: 0, x1: 4, z1: 4, floor: 'style' },
      { id: 'cozinha', name: 'Cozinha', x0: 5, z0: 0, x1: 11, z1: 4, floor: 'tile' },
      { id: 'banheiro', name: 'Banheiro', x0: 0, z0: 5, x1: 3, z1: 8, floor: 'bath' },
      { id: 'jantar', name: 'Sala de jantar', x0: 4, z0: 5, x1: 11, z1: 8, floor: 'style' },
      { id: 'sala', name: 'Sala', x0: 0, z0: 9, x1: 11, z1: 13, floor: 'style' },
    ],
    walls: [
      { o: 'V', line: 5, from: 0, to: 4, door: [2] },
      { o: 'H', line: 5, from: 0, to: 11, door: [2, 8] },
      { o: 'H', line: 9, from: 0, to: 11, door: [7] },
    ],
    furniture: [
      F('bed', 0, 0), F('nightstand', 2, 0), F('wardrobe', 3, 0), F('lamp', 0, 4), F('plant', 4, 4),
      F('fridge', 5, 0, 1), F('stove', 11, 0, 3), F('kitchenCounter', 7, 0), F('kitchenCounter', 9, 0), F('plant', 11, 4),
      F('bathtub', 0, 5), F('shower', 3, 5), F('toilet', 0, 8, 2), F('sink', 3, 8, 2),
      F('diningTable', 5, 6), F('diningTable', 9, 6), F('plant', 11, 5), F('bookshelf', 4, 5),
      F('tv', 1, 9), F('sofa', 1, 12, 2), F('coffeeTable', 1, 10), F('rug', 1, 10), F('armchair', 4, 10, 3),
      F('bookshelf', 11, 10, 3), F('musicStool', 9, 12, 2), F('lamp', 0, 13), F('plant', 11, 13), F('rug', 8, 10),
    ],
  },
  loft: {
    w: 14, d: 11, lot: { w: 16, h: 14, ox: 1, oz: 1 }, door: 6, roof: 'flat',
    rooms: [
      { id: 'quarto', name: 'Quarto', x0: 0, z0: 0, x1: 4, z1: 4, floor: 'style' },
      { id: 'banheiro', name: 'Banheiro', x0: 5, z0: 0, x1: 7, z1: 4, floor: 'bath' },
      { id: 'escritorio', name: 'Escritório', x0: 8, z0: 0, x1: 13, z1: 4, floor: 'style' },
      { id: 'sala', name: 'Sala', x0: 0, z0: 5, x1: 13, z1: 10, floor: 'style' },
    ],
    walls: [
      { o: 'V', line: 5, from: 0, to: 4, door: [3] },
      { o: 'V', line: 8, from: 0, to: 4, door: [2] },
      { o: 'H', line: 5, from: 0, to: 13, door: [3, 7, 11] },
    ],
    furniture: [
      F('bed', 0, 0), F('nightstand', 2, 0), F('wardrobe', 3, 0), F('lamp', 0, 4), F('rug', 2, 2), F('plant', 4, 4),
      F('shower', 5, 0), F('bathtub', 6, 0), F('toilet', 5, 4, 2), F('sink', 6, 4, 2),
      F('desk', 8, 0), F('bookshelf', 10, 0), F('plant', 8, 4), F('easel', 13, 3, 3),
      F('fridge', 0, 5, 1), F('stove', 0, 6, 1), F('kitchenCounter', 0, 7, 1), F('diningTable', 3, 7),
      F('tv', 8, 5), F('sofa', 8, 8, 2), F('coffeeTable', 8, 6), F('rug', 8, 6), F('armchair', 11, 7, 3),
      F('plant', 13, 10), F('lamp', 0, 10), F('speaker', 5, 5), F('beanBag', 12, 5),
    ],
  },
};

// Paletas das casas (wall = parede, floor = piso, accent = portas e acabamentos, roof = telhado)
export const HOUSE_STYLES = [
  // beach
  { kind: 'beach', wall: 0xf7ead2, floor: 'wood2', accent: 0x2a9d8f, roof: 0xc9a66b, trim: 0xffffff },
  { kind: 'beach', wall: 0xbfe6df, floor: 'wood2', accent: 0xe76f51, roof: 0xc9a66b, trim: 0xffffff },
  { kind: 'beach', wall: 0xffd9b8, floor: 'wood', accent: 0x1d6f8a, roof: 0xbf9a5e, trim: 0xffffff },
  { kind: 'beach', wall: 0xfdf1c4, floor: 'wood2', accent: 0xd97b66, roof: 0xc9a66b, trim: 0xffffff },
  // colonial
  { kind: 'colonial', wall: 0xffd6a5, floor: 'wood', accent: 0x2a6f97, roof: 0xc4553d, trim: 0xfff8ec },
  { kind: 'colonial', wall: 0xf8ad9d, floor: 'tile', accent: 0x6a994e, roof: 0xb5503a, trim: 0xfff8ec },
  { kind: 'colonial', wall: 0xcaffbf, floor: 'wood2', accent: 0xb5651d, roof: 0xc4553d, trim: 0xfff8ec },
  { kind: 'colonial', wall: 0x9bf6ff, floor: 'tile', accent: 0xe76f51, roof: 0xb5503a, trim: 0xfff8ec },
  { kind: 'colonial', wall: 0xfdffb6, floor: 'wood', accent: 0x8e7cc3, roof: 0xc4553d, trim: 0xfff8ec },
  { kind: 'colonial', wall: 0xffc6ff, floor: 'wood2', accent: 0x2a9d8f, roof: 0xb5503a, trim: 0xfff8ec },
  // loft
  { kind: 'loft', wall: 0xe9ecef, floor: 'concrete', accent: 0x3d6fb6, roof: 0x8a8f98, trim: 0x2d3748 },
  { kind: 'loft', wall: 0xdfe7ee, floor: 'wood', accent: 0xe4572e, roof: 0x7a8088, trim: 0x2d3748 },
  { kind: 'loft', wall: 0xf2efe9, floor: 'concrete', accent: 0x2a9d8f, roof: 0x8a8f98, trim: 0x2d3748 },
  { kind: 'loft', wall: 0xe6dcc6, floor: 'wood2', accent: 0x9c6644, roof: 0x7a8088, trim: 0x2d3748 },
  // suburb
  { kind: 'suburb', wall: 0xf4e3c1, floor: 'wood', accent: 0xd97b66, roof: 0x8d5a4a, trim: 0xffffff },
  { kind: 'suburb', wall: 0xf7d6d0, floor: 'wood2', accent: 0xc96f7a, roof: 0x5b6c7a, trim: 0xffffff },
  { kind: 'suburb', wall: 0xd9ead3, floor: 'wood', accent: 0x6a994e, roof: 0x7a4b3a, trim: 0xffffff },
  { kind: 'suburb', wall: 0xcfe3f1, floor: 'carpet', accent: 0x5b8fb9, roof: 0x4a5d5e, trim: 0xffffff },
  { kind: 'suburb', wall: 0xfdf0b8, floor: 'wood2', accent: 0xd4a017, roof: 0x8d5a4a, trim: 0xffffff },
  { kind: 'suburb', wall: 0xe8dff5, floor: 'wood', accent: 0x8e7cc3, roof: 0x5b6c7a, trim: 0xffffff },
  { kind: 'suburb', wall: 0xf2f2f2, floor: 'tile', accent: 0x7a7a7a, roof: 0x6b4a3a, trim: 0xffffff },
  { kind: 'suburb', wall: 0xe8c9a8, floor: 'wood', accent: 0xb5651d, roof: 0x4a5d5e, trim: 0xffffff },
];
const STYLE_BASE = { beach: 0, colonial: 4, loft: 10, suburb: 14 };

// ─────────────────────────────────────────────────────────────
// Kits de locais públicos (coordenadas locais ao casco: x 0..w-1, z 0..d-1; porta na frente z = d)

const KITS = {
  cafe: {
    type: 'cafe', w: 13, d: 12, door: [6], seats: ['diningTable'],
    colors: { wall: 0xf3e9dc, floor: 'checker', accent: 0xb5651d },
    items: [
      ...rows('cafeCounter', 1, 1, 5, 2, 0), F('coffeeMachine', 6, 0), F('vending', 12, 0, 3),
      ...grid('diningTable', [1, 4, 8, 11], [4, 7], 0, { acts: ['sit'] }), F('plant', 0, 11), F('plant', 12, 11),
    ],
    spots: { barista: [P(7.5, 0.5, S, 'cook')], waiter: [P(7.5, 5.5, S)] },
  },
  shop: {
    type: 'shop', w: 11, d: 12, door: [5],
    colors: { wall: 0xfdf1d6, floor: 'tile', accent: 0x2a9d8f },
    items: [
      ...grid('shelf', [1, 3, 7, 9], [0, 4, 7]), F('cafeCounter', 4, 9, 0, { acts: ['shop'], label: 'Balcão da loja' }),
      F('plant', 0, 11), F('plant', 10, 11),
    ],
    spots: { shopkeeper: [P(5, 8.5, S)] },
  },
  office: {
    type: 'office', w: 20, d: 12, door: [9], seats: ['diningTable'],
    colors: { wall: 0xdfe7ee, floor: 'carpet', accent: 0x3d6fb6 },
    items: [
      ...grid('desk', [1, 4, 7, 12, 15, 18], [0, 4], 0, DESK),
      F('diningTable', 13, 9, 0, { acts: ['sit'] }), F('diningTable', 16, 9, 0, { acts: ['sit'] }),
      F('bookshelf', 1, 11, 2), F('sofa', 4, 11, 2), F('vending', 0, 7, 1), F('plant', 19, 11), F('plant', 0, 9),
    ],
    spots: { boss: [P(10.5, 1.5, S)], coworker: [P(12.5, 1.5, N, 'work')] },
  },
  officeSmall: {
    type: 'office', w: 11, d: 11, door: [5], seats: ['sofa'],
    colors: { wall: 0xe8f0e6, floor: 'wood', accent: 0x2a9d8f },
    items: [
      ...grid('desk', [1, 4, 7], [0]), ...grid('desk', [1, 7], [4], 0, DESK),
      F('sofa', 3, 9, 2), F('bookshelf', 9, 9, 2), F('plant', 0, 10), F('plant', 10, 10), F('vending', 10, 6, 3),
    ],
    spots: { boss: [P(5.5, 2.5, S)], coworker: [P(1.5, 1.5, N, 'work')] },
  },
  barber: {
    type: 'barber', w: 6, d: 11, door: [3],
    colors: { wall: 0xe9eef2, floor: 'tile', accent: 0x5b8fb9 },
    items: [F('barberChair', 0, 1, 1), F('barberChair', 0, 4, 1), F('barberChair', 0, 7, 1), F('bench', 4, 7, 3), F('shelf', 5, 3, 3), F('plant', 5, 0)],
    spots: { barber: [P(1.6, 4.5, Wt, 'barberWork')] },
  },
  cinema: {
    type: 'cinema', w: 12, d: 11, door: [5], seats: ['theaterSeat'],
    colors: { wall: 0x4a4266, floor: 'cinema', accent: 0xe4572e },
    items: [
      F('cinemaScreen', 3, 0), F('cafeCounter', 8, 9, 0, { acts: ['popcorn'], label: 'Pipocaria' }), F('vending', 0, 10, 1),
      ...grid('theaterSeat', [1, 2, 3, 4, 7, 8, 9, 10], [3, 5, 7], 2),
    ],
    spots: {},
  },
  market: {
    type: 'market', w: 14, d: 13, door: [6, 7],
    colors: { wall: 0xe8f1e4, floor: 'tile', accent: 0x2a9d8f },
    items: [
      F('cashRegister', 3, 9, 0, { acts: ['work', 'browse'], job: 'mercado' }), F('cashRegister', 9, 9, 0, { acts: ['work', 'browse'], job: 'mercado' }),
      ...grid('shelf', [1, 4, 9, 12], [6, 4, 2]), ...rows('fridge', 0, 0, 3, 1, 0),
      F('vending', 13, 0), F('plant', 0, 12, 2), F('plant', 13, 12, 2),
    ],
    spots: { cashier: [P(4, 8.5, S, 'cashier'), P(10, 8.5, S, 'cashier')] },
  },
  restaurant: {
    type: 'restaurant', w: 11, d: 13, door: [5], seats: ['diningTable'],
    colors: { wall: 0xf6e4d2, floor: 'wood2', accent: 0xc0392b },
    parts: [{ o: 'H', line: 8, from: 0, to: 10, door: [2] }],
    rooms: [
      { id: 'salao', name: 'Salão', floor: 'wood2', x0: 0, z0: 5, x1: 10, z1: 12 },
      { id: 'cozinha', name: 'Cozinha', floor: 'tile', x0: 0, z0: 0, x1: 10, z1: 4 },
    ],
    items: [
      ...[[1, 10], [8, 10], [4, 6], [9, 6]].map(([x, z]) => F('diningTable', x, z, 2, { acts: ['meal', 'sit'] })),
      F('cafeCounter', 6, 5), F('stove', 0, 3, 1, { acts: ['work'], job: 'restaurante' }), F('stove', 0, 2, 1, { acts: ['work'], job: 'restaurante' }),
      F('kitchenCounter', 0, 0, 1), F('kitchenCounter', 3, 0), F('fridge', 6, 0), F('sink', 8, 0), F('plant', 10, 12, 2),
    ],
    spots: { chef: [P(1.5, 3.5, E, 'cook'), P(1.5, 2.5, E, 'cook')] },
  },
  hospital: {
    type: 'hospital', w: 13, d: 13, door: [6], seats: ['bench'],
    colors: { wall: 0xf2f6f8, floor: 'tile', accent: 0x2a9d8f },
    items: [
      F('desk', 5, 9, 2, { acts: ['work'], job: 'hospital' }), F('bench', 1, 7, 2), F('vending', 0, 9, 1), F('sink', 12, 7, 3),
      F('plant', 0, 12, 2), F('plant', 12, 12, 2),
      F('hospitalBed', 1, 3), F('hospitalBed', 11, 3), F('hospitalBed', 1, 0), F('hospitalBed', 4, 0), F('hospitalBed', 8, 0), F('hospitalBed', 11, 0),
    ],
    spots: { doctor: [P(5.5, 9.5, N, 'work'), P(3.5, 2.5, E)] },
  },
  clinic: {
    type: 'hospital', w: 11, d: 11, door: [5], seats: ['bench'],
    colors: { wall: 0xf2f6f8, floor: 'tile', accent: 0x2a9d8f },
    items: [
      F('desk', 4, 7, 2, { acts: ['work'], job: 'hospital' }), F('bench', 1, 8, 2), F('vending', 8, 10, 0), F('sink', 10, 6, 3),
      F('hospitalBed', 0, 1), F('hospitalBed', 10, 1), F('hospitalBed', 0, 4), F('plant', 0, 10, 2), F('plant', 10, 10, 2),
    ],
    spots: { doctor: [P(5.5, 7.5, N, 'work'), P(2.5, 3.5, E)] },
  },
  school: {
    type: 'school', w: 12, d: 13, door: [5],
    colors: { wall: 0xfdf6e3, floor: 'wood2', accent: 0x3d6fb6 },
    items: [
      ...grid('schoolDesk', [1, 3, 7, 9], [9, 7, 5, 3], 2),
      F('blackboard', 5, 0, 0, { acts: ['work'], job: 'escola' }), F('bookshelf', 0, 0), F('plant', 11, 12, 2), F('plant', 0, 12, 2),
    ],
    spots: { teacher: [P(6, 1.5, S, 'teach')] },
  },
  factory: {
    type: 'factory', w: 12, d: 12, door: [5],
    colors: { wall: 0xcfd4d8, floor: 'concrete', accent: 0xe4572e },
    items: [
      ...grid('workbench', [1, 4, 8], [9, 6, 3], 2, { acts: ['work'], job: 'fabrica' }),
      ...rows('shelf', 1, 0, 3, 3, 0), F('vending', 11, 11, 3),
    ],
    spots: { worker: [P(2, 8.5, N, 'craft'), P(5, 8.5, N, 'craft'), P(9, 8.5, N, 'craft')] },
  },
  studio: {
    type: 'studio', w: 12, d: 12, door: [5],
    colors: { wall: 0xfaf3e8, floor: 'wood', accent: 0x8e7cc3 },
    items: [
      ...[[1, 9], [4, 9], [7, 9], [10, 9], [1, 5], [10, 5], [7, 3], [10, 3]].map(([x, z]) => F('easel', x, z, 2, { acts: ['paint'], bonus: 1.6 })),
      F('sofa', 2, 0), F('bookshelf', 7, 0), F('lamp', 11, 0, 2), F('plant', 0, 0, 2), F('rug', 3, 6, 2), F('rug', 8, 6, 2),
    ],
    spots: { artist: [P(1.5, 8.5, N, 'paint'), P(4.5, 8.5, N, 'paint'), P(7.5, 8.5, N, 'paint')] },
  },
  gym: {
    type: 'gym', w: 12, d: 12, door: [5],
    colors: { wall: 0xe6e1f2, floor: 'rubber', accent: 0xe4572e },
    items: [
      ...grid('treadmill', [1, 3, 7, 9], [1]), ...grid('bike', [1, 3, 7, 9], [5]),
      F('dumbbells', 0, 9, 1), F('dumbbells', 0, 7, 1), F('rug', 4, 7, 2), F('rug', 7, 8, 2), F('vending', 11, 9, 3),
      F('plant', 0, 11, 2), F('plant', 11, 11, 2),
    ],
    spots: { trainer: [P(6.5, 5.5, S)] },
  },
  library: {
    type: 'library', w: 12, d: 12, door: [5], seats: ['armchair', 'sofa'],
    colors: { wall: 0xefe6d6, floor: 'carpet', accent: 0x9c6644 },
    items: [
      ...grid('bookshelf', [1, 4, 7, 9], [0, 4]),
      F('desk', 1, 8, 0, { acts: ['study', 'workHome'] }), F('desk', 8, 8, 0, { acts: ['study', 'workHome'] }),
      F('armchair', 4, 7, 2), F('armchair', 6, 7, 2), F('lamp', 11, 11, 2), F('plant', 0, 11, 2), F('plant', 11, 0, 2),
    ],
    spots: { librarian: [P(2, 1.5, S, 'read')] },
  },
  beachBar: {
    type: 'cafe', w: 13, d: 10, door: [6], seats: ['diningTable'], roof: 'thatch',
    colors: { wall: 0xd9b98a, floor: 'wood2', accent: 0x2a9d8f },
    items: [
      ...rows('cafeCounter', 1, 1, 5, 2, 0), F('coffeeMachine', 10, 0), F('fridge', 11, 0, 3),
      ...[[1, 4], [4, 4], [8, 4], [11, 4], [2, 7], [7, 7]].map(([x, z]) => F('diningTable', x, z, 0, { acts: ['sit', 'meal'] })),
      F('plant', 0, 9), F('plant', 12, 9),
    ],
    spots: { barista: [P(6.5, 0.5, S, 'cook')], waiter: [P(6.5, 5.5, S)] },
  },
};

// ─────────────────────────────────────────────────────────────
// Ilhas

const ISLAND_DEFS = [
  {
    id: 'paraiso', name: 'Sol Mar', icon: '🏝️', color: '#19b8a6',
    tagline: 'Praia, coqueiros e bangalôs à beira-mar',
    desc: 'A região praiana de Porto Lumina: areia branca, mar turquesa, quiosques e bangalôs de madeira. Sem carros, sem pressa.',
    tags: ['Praia', 'Bangalôs', 'Calma'],
    x: 14, z: 14, w: 128, h: 110, blob: { e: 3.2, amp: 0.085, seed: 1.7 }, beach: 9, base: 'sand',
    bays: [{ u: 64, v: 110, ru: 30, rv: 17 }], islets: [{ u: 114.5, v: 98.5, r: 6.5 }],
    preview: { u: 70.5, v: 51.5 }, theme: 'beach',
  },
  {
    id: 'litoral', name: 'Porto Lumina', icon: '⛵', color: '#3d8bfd',
    tagline: 'O coração histórico da cidade, de frente para o mar',
    desc: 'Casario colorido, calçadão à beira-mar, o porto com barcos e praias cheias de vida — o centro histórico de Porto Lumina.',
    tags: ['Praia', 'Porto', 'História'],
    x: 190, z: 14, w: 140, h: 102, blob: { e: 4.5, amp: 0.05, seed: 3.1 }, beach: 6, base: 'grass',
    bays: [{ u: 142, v: 40, ru: 18, rv: 26 }],
    preview: { u: 59.5, v: 82.5 }, theme: 'coast',
  },
  {
    id: 'metropole', name: 'Centro Lumina', icon: '🏙️', color: '#7b61ff',
    tagline: 'A metrópole: avenidas, arranha-céus e vida frenética',
    desc: 'Avenidas largas, torres de vidro, um parque central e tudo o que uma metrópole tem — o centro vibrante de Porto Lumina.',
    tags: ['Arranha-céus', 'Avenidas', 'Movimento'],
    x: 14, z: 160, w: 156, h: 124, blob: { e: 5, amp: 0.035, seed: 5.3 }, beach: 3, base: 'plaza',
    bays: [{ u: 82, v: 128, ru: 16, rv: 14 }],
    preview: { u: 81.0, v: 37.5 }, theme: 'city',
  },
  {
    id: 'suburbio', name: 'Jardins Lumina', icon: '🏡', color: '#58b368',
    tagline: 'Subúrbio de casas grandes com jardim',
    desc: 'Ruas arborizadas, casas grandes com quintal, crianças no parque e vizinhos que se conhecem — a região familiar de Porto Lumina.',
    tags: ['Jardins', 'Casas grandes', 'Família'],
    x: 204, z: 160, w: 156, h: 108, blob: { e: 4, amp: 0.05, seed: 7.7 }, beach: 4, base: 'grass',
    bays: [{ u: 78, v: 108, ru: 14, rv: 13 }],
    preview: { u: 118.5, v: 36.5 }, theme: 'suburb',
  },
];

// Escala todas as coordenadas das ilhas por K (ampliação 4x)
for (const def of ISLAND_DEFS) {
  def.x *= K; def.z *= K; def.w *= K; def.h *= K;
  for (const b of def.bays || []) { b.u *= K; b.v *= K; b.ru *= K; b.rv *= K; }
  for (const s of def.islets || []) { s.u *= K; s.v *= K; s.r *= K; }
  if (def.preview) { def.preview.u *= K; def.preview.v *= K; }
  if (def.port) { def.port.u *= K; def.port.v *= K; }
}

/** "Terra" de uma ilha: > 0 em terra firme, < 0 no mar (unidades ≈ 10 células perto da costa). */
function landness(def, u, v) {
  const b = def.blob;
  const nx = (u - def.w / 2) / (def.w / 2 - 3), nz = (v - def.h / 2) / (def.h / 2 - 3);
  const r = Math.pow(Math.pow(Math.abs(nx), b.e) + Math.pow(Math.abs(nz), b.e), 1 / b.e);
  const ang = Math.atan2(nz, nx);
  const n = Math.sin(ang * 3 + b.seed) * 0.5 + Math.sin(ang * 5 + b.seed * 2.3) * 0.3 + Math.sin(ang * 8 + b.seed * 4.1) * 0.2;
  let L = 1 - r - b.amp * n;
  for (const bay of def.bays || []) {
    const d = Math.hypot((u - bay.u) / bay.ru, (v - bay.v) / bay.rv);
    L = Math.min(L, (d - 1) * Math.min(bay.ru, bay.rv) / 10);
  }
  for (const is of def.islets || []) L = Math.max(L, (is.r - Math.hypot(u - is.u, v - is.v)) / 10);
  return L;
}

// Construtor de uma ilha: acumula lotes, móveis, ruas e pontos de interesse em coordenadas locais.
function builder(def) {
  const I = {
    def, lots: [], furn: {}, spots: {}, routes: {}, roads: [], paints: [], decks: [],
    street: (u, v, w, h, kind = 'street') => I.roads.push({ u: u * K, v: v * K, w: w * K, h: h * K, kind }),
    paint: (u, v, w, h, surf) => I.paints.push({ u: u * K, v: v * K, w: w * K, h: h * K, surf }),
    deck: (u, v, w, h) => I.decks.push({ u: u * K, v: v * K, w: w * K, h: h * K }),
    spot: (key, pts) => { I.spots[key] = (I.spots[key] || []).concat(pts.map((p) => ({ ...p, x: p.x * K, z: p.z * K }))); },
    route: (key, pts, pose = 'run') => { I.routes[key] = { pts: pts.map((p) => [p[0] * K, p[1] * K]), pose }; },
    item: (lotId, ...items) => { (I.furn[lotId] || (I.furn[lotId] = [])).push(...items.flat().map((f) => ({ ...f, x: f.x * K, z: f.z * K }))); },
  };
  /** Casa. */
  I.house = (id, name, plan, u, v, face, style, mirror = false) => {
    const p = PLANS[plan];
    const det = HOUSE_DETAIL[plan] || { beds: 1, baths: 1, desc: 'Casa' };
    const lot = {
      id, type: 'house', kind: plan, name, x: u * K, z: v * K, w: p.lot.w * K, h: p.lot.h * K, face, style, mirror, flipZ: face === 'N',
      roof: p.roof, yard: plan === 'beach' ? 'sand' : plan === 'suburb' ? 'grass' : 'plaza',
      price: HOUSE_PRICE[plan] || 10000, beds: det.beds, baths: det.baths, desc: det.desc,
    };
    I.lots.push(lot);
    return lot;
  };
  /** Local público com casco (kit). */
  I.place = (id, name, kitName, u, v, face, over = {}) => {
    const k = KITS[kitName];
    const lot = {
      id, type: over.type || k.type, kit: kitName, name, x: u * K, z: v * K, w: (k.w + 2) * K, h: (k.d + 3) * K, face,
      sign: over.sign || null, colors: { ...k.colors, ...(over.colors || {}) }, roof: over.roof || k.roof || 'flat', yard: 'plaza',
      flipZ: face === 'N', style: -1,
    };
    I.lots.push(lot);
    I.furn[id] = k.items.map((f) => ({ ...f, x: f.x * K, z: f.z * K }));
    return lot;
  };
  /** Prédio decorativo (fechado): só a fachada. */
  I.decor = (id, name, type, u, v, w, h, face, facade) => {
    I.lots.push({ id, type, name, x: u * K, z: v * K, w: w * K, h: h * K, face, facade, yard: 'plaza', style: -1, decor: true });
  };
  /** Lote aberto (praça, parque, praia, porto). */
  I.open = (id, name, type, u, v, w, h, items = [], extra = {}) => {
    I.lots.push({ id, type, name, x: u * K, z: v * K, w: w * K, h: h * K, face: 'S', yard: type === 'park' ? 'grass' : type === 'beach' ? 'sand' : 'plaza', style: -1, ...extra });
    I.furn[id] = items.map((f) => ({ ...f, x: f.x * K, z: f.z * K }));
  };
  return I;
}

function buildParaiso(I) {
  const d = I.def;
  I.deck(70, 86, 3, 20); I.deck(67, 103, 9, 3);                      // píer
  I.street(20, 48, 89, 3, 'path'); I.street(70, 16, 3, 70, 'path');
  I.paint(66, 44, 11, 11, 'plaza');
  I.paint(49, 86, 8, 6, 'court');

  I.house('paraiso-casa1', 'Bangalô 1', 'beach', 22, 30, 'S', 0);
  I.house('paraiso-casa2', 'Bangalô 2', 'beach', 38, 30, 'S', 1, true);
  I.house('paraiso-casa3', 'Bangalô 3', 'beach', 76, 30, 'S', 2);
  I.house('paraiso-casa4', 'Bangalô 4', 'beach', 92, 30, 'S', 3, true);
  I.house('paraiso-casa5', 'Bangalô 5', 'beach', 38, 53, 'N', 1);
  I.house('paraiso-casa6', 'Bangalô 6', 'beach', 76, 53, 'N', 0, true);
  I.house('paraiso-casa7', 'Bangalô 7', 'beach', 55, 30, 'S', 2);
  I.house('paraiso-casa8', 'Bangalô 8', 'beach', 55, 53, 'N', 3, true);
  I.house('paraiso-casa9', 'Bangalô 9', 'beach', 30, 30, 'S', 3);
  I.house('paraiso-casa10', 'Bangalô 10', 'beach', 84, 30, 'S', 0, true);
  I.house('paraiso-casa11', 'Bangalô 11', 'beach', 30, 53, 'N', 2, true);
  I.house('paraiso-casa12', 'Bangalô 12', 'beach', 84, 53, 'N', 1);
  I.place('paraiso-cooperativa', 'Cooperativa de Turismo', 'officeSmall', 54, 31, 'S', { sign: 'COOPERATIVA' });
  I.place('paraiso-mercadinho', 'Mercadinho da Ilha', 'market', 54, 53, 'N', { sign: 'MERCADINHO' });
  I.place('paraiso-bar', 'Bar do Coqueiral', 'beachBar', 22, 54, 'N', { sign: 'BAR DO COQUEIRAL' });
  I.place('paraiso-restaurante', 'Quiosque do Pescador', 'restaurant', 92, 53, 'N', { sign: 'PESCADOR', colors: { accent: 0x1d6f8a } });
  I.place('paraiso-postinho', 'Postinho de Saúde', 'clinic', 24, 16, 'S', { sign: 'POSTINHO' });
  I.place('paraiso-escola', 'Escola da Ilha', 'school', 42, 14, 'S', { sign: 'ESCOLA' });
  I.place('paraiso-biblioteca', 'Biblioteca da Praia', 'library', 76, 15, 'S', { sign: 'BIBLIOTECA' });
  I.place('paraiso-oficina', 'Oficina de Barcos', 'factory', 92, 15, 'S', { sign: 'OFICINA', colors: { accent: 0x1d6f8a } });
  I.place('paraiso-academia', 'Academia da Praia', 'gym', 24, 70, 'S', { sign: 'ACADEMIA' });
  I.place('paraiso-surf', 'Loja de Surf', 'shop', 40, 70, 'S', { sign: 'SURF', colors: { accent: 0xe76f51 } });
  I.place('paraiso-estudio', 'Ateliê da Areia', 'studio', 92, 70, 'S', { sign: 'ATELIÊ' });
  I.open('paraiso-praca', 'Praça dos Coqueiros', 'plaza', 66, 44, 11, 11, [
    F('fountain', 4, 4), F('bench', 1, 2), F('bench', 7, 2), F('bench', 1, 8, 2), F('bench', 7, 8, 2),
    F('palmTree', 0, 0), F('palmTree', 9, 0), F('palmTree', 0, 10), F('palmTree', 9, 10), F('flowerbed', 4, 1), F('flowerbed', 4, 9),
  ]);
  I.decor('paraiso-farol', 'Farol', 'lighthouse', 113, 97, 3, 3, 'S', { kind: 'lighthouse' });

  // Praia sul
  const beach = [
    F('sunLounger', 40, 91), F('sunLounger', 42, 91), F('parasol', 44, 91), F('sunLounger', 46, 91), F('sunLounger', 48, 91),
    F('sunLounger', 28, 97), F('sunLounger', 30, 97), F('parasol', 32, 97),
    F('volleyballNet', 51, 87), F('campfire', 86, 93),
    F('tikiTorch', 84, 92), F('tikiTorch', 89, 92), F('tikiTorch', 84, 95), F('tikiTorch', 89, 95),
    F('sunLounger', 78, 90), F('sunLounger', 80, 90), F('parasol', 79, 90),
    F('sunLounger', 94, 96), F('sunLounger', 96, 96), F('parasol', 95, 96),
    F('picnicTable', 34, 88), F('picnicTable', 98, 90), F('surfRack', 38, 86), F('lifeguardTower', 63, 88), F('boat', 57, 92, 1),
    F('palmTree', 20, 90), F('palmTree', 26, 92), F('palmTree', 36, 95), F('palmTree', 60, 88), F('palmTree', 75, 88),
    F('palmTree', 90, 90), F('palmTree', 102, 92), F('palmTree', 104, 86), F('palmTree', 22, 96), F('palmTree', 100, 97),
    F('hammock', 56, 80), F('hammock', 60, 80), F('palmTree', 58, 79),
  ];
  I.open('paraiso-praia', 'Praia da Baía', 'beach', 20, 86, 88, 18, toLot(beach, 20, 86));
  // Tochas + postes ao longo dos caminhos
  I.item('paraiso-ruas', ...[22, 26, 36, 46, 58, 70, 80, 90, 100].map((u) => F('tikiTorch', u, 47)),
    ...[22, 34, 44, 58, 80, 90].map((v) => F('tikiTorch', 69, v)), F('tikiTorch', 73, 60), F('tikiTorch', 73, 74),
    ...[30, 38, 46, 55, 66, 76, 84, 92].map((u) => F('streetLamp', u, 32)),
    ...[30, 38, 46, 55, 66, 76, 84, 92].map((u) => F('streetLamp', u, 66)),
    ...[30, 38, 46, 55, 76, 84, 92].map((v) => F('streetLamp', 21, v)),
    ...[30, 38, 46, 55, 76, 84, 92].map((v) => F('streetLamp', 93, v)),
    F('foodCart', 73, 56, 0, { work: 'vendor' }));
  // Píer
  I.item('paraiso-pier', F('ferry', 69, 106, 2), F('boat', 73, 92, 0), F('boat', 68, 96, 2), F('streetLamp', 70, 90), F('streetLamp', 70, 99));

  I.spot('musician', [P(73.5, 51.5, N, 'play')]);
  I.spot('gardener', [P(70.5, 46.5, N, 'use'), P(72.5, 52.5, S, 'use')]);
  I.spot('fisherman', [P(71.5, 101.5, E, 'fish'), P(71.5, 98.5, Wt, 'fish')]);
  I.spot('look', [P(60.5, 91.5, S, 'look'), P(46.5, 93.5, S, 'look'), P(84.5, 91.5, S, 'look')]);
  I.spot('wade', [P(64.5, 94.5, S), P(60.5, 95.5, S), P(68.5, 95.5, S)]);
  I.spot('volleyball', [P(50.5, 88.5, E, 'cheer'), P(55.5, 86.5, Wt, 'cheer')]);
  I.spot('stroll', [P(30.5, 93.5, E), P(44.5, 89.5, E), P(60.5, 86.5, E), P(80.5, 87.5, Wt), P(96.5, 93.5, Wt), P(71.5, 88.5, N), P(71.5, 95.5, S)]);
  I.route('beachRun', [[24.5, 89.5], [40.5, 89.5], [48.5, 90.5], [56.5, 90.5], [58.5, 86.5], [74.5, 86.5], [90.5, 89.5], [104.5, 88.5], [90.5, 89.5], [74.5, 86.5], [58.5, 86.5], [56.5, 90.5], [48.5, 90.5], [40.5, 89.5], [24.5, 89.5]], 'run');
  d.port = { u: 71.5, v: 104.5, yaw: N };
}

function buildLitoral(I) {
  const d = I.def;
  I.deck(124, 26, 10, 4); I.deck(124, 50, 10, 4); I.deck(124, 38, 12, 3);
  for (const u of [14, 49, 84, 119]) I.street(u, 12, 5, 67);
  I.street(14, 12, 110, 5); I.street(14, 58, 110, 5);
  I.street(14, 79, 110, 5, 'promenade');
  I.paint(14, 84, 110, 14, 'sand');
  I.paint(124, 18, 3, 60, 'plaza');

  I.place('litoral-cafe', 'Café do Farol', 'cafe', 19, 17, 'N', { sign: 'CAFÉ' });
  I.place('litoral-barbearia', 'Barbearia Naval', 'barber', 35, 17, 'N', { sign: 'BARBEARIA' });
  I.decor('litoral-casarão1', 'Casarão', 'block', 43, 17, 6, 15, 'N', { kind: 'colonial', floors: 2, color: 0xf8ad9d, accent: 0x6a994e });
  I.house('litoral-casa1', 'Casa 1', 'colonial', 19, 40, 'S', 4);
  I.house('litoral-casa2', 'Casa 2', 'colonial', 34, 40, 'S', 5, true);
  I.place('litoral-mercado', 'Mercado Municipal', 'market', 54, 17, 'N', { sign: 'MERCADO' });
  I.place('litoral-presentes', 'Loja de Presentes', 'shop', 71, 17, 'N', { sign: 'PRESENTES' });
  I.house('litoral-casa3', 'Casa 3', 'colonial', 54, 40, 'S', 6);
  I.house('litoral-casa4', 'Casa 4', 'colonial', 69, 40, 'S', 7, true);
  I.place('litoral-escritorio', 'Escritório do Porto', 'office', 89, 17, 'N', { sign: 'ESCRITÓRIO' });
  I.decor('litoral-casarão2', 'Casarão', 'block', 112, 17, 7, 15, 'N', { kind: 'colonial', floors: 3, color: 0x9bf6ff, accent: 0xe76f51 });
  I.house('litoral-casa5', 'Casa 5', 'colonial', 89, 40, 'S', 8);
  I.house('litoral-casa6', 'Casa 6', 'colonial', 104, 40, 'S', 9, true);

  // Parques lineares (entre os prédios e as casas)
  for (const [i, u] of [[1, 19], [2, 54], [3, 89]]) {
    I.open(`litoral-parque${i}`, 'Parque Linear', 'park', u, 32, 30, 8, [
      F('bench', 4, 3), F('bench', 13, 3), F('bench', 24, 3),
      F('tree', 1, 1), F('tree', 9, 1), F('tree', 19, 1), F('tree', 28, 1), F('tree', 1, 6), F('tree', 9, 6), F('tree', 19, 6), F('tree', 28, 6),
      F('flowerbed', 11, 5), F('flowerbed', 17, 5), F('streetLamp', 7, 4), F('streetLamp', 22, 4),
    ]);
  }
  I.place('litoral-restaurante', 'Restaurante Maré', 'restaurant', 19, 63, 'N', { sign: 'MARÉ', colors: { accent: 0x1d6f8a } });
  I.decor('litoral-igreja', 'Igreja Matriz', 'church', 34, 63, 14, 15, 'N', { kind: 'church', color: 0xfff8ec, accent: 0x5b8fb9 });
  I.place('litoral-hospital', 'Hospital São Lucas', 'hospital', 54, 63, 'N', { sign: 'HOSPITAL' });
  I.place('litoral-escola', 'Escola Municipal', 'school', 70, 63, 'N', { sign: 'ESCOLA' });
  I.place('litoral-conservas', 'Fábrica de Conservas', 'factory', 89, 63, 'N', { sign: 'CONSERVAS', colors: { accent: 0x1d6f8a } });
  I.place('litoral-estudio', 'Estúdio de Arte', 'studio', 104, 63, 'N', { sign: 'ESTÚDIO' });

  // Calçadão e praia
  const orla = [
    ...[20, 32, 46, 60, 74, 88, 102].map((u) => F('bench', u, 80)),
    ...[26, 40, 54, 68, 82, 96, 110].map((u) => F('streetLamp', u, 79)),
    ...[18, 30, 44, 58, 72, 86, 100, 112].map((u) => F('palmTree', u, 83)),
    F('foodCart', 64, 80, 0, { work: 'vendor' }), F('foodCart', 24, 80, 0, { work: 'vendor' }),
    ...[24, 26, 34, 36, 48, 50, 62, 64, 78, 80, 92, 94].map((u) => F('sunLounger', u, 86)),
    ...[25, 35, 49, 63, 79, 93].map((u) => F('parasol', u, 86)),
    F('volleyballNet', 54, 89), F('lifeguardTower', 72, 88), F('boat', 102, 89, 1), F('picnicTable', 40, 89), F('picnicTable', 86, 89),
  ];
  I.open('litoral-orla', 'Calçadão e Praia', 'beach', 14, 79, 110, 17, toLot(orla, 14, 79));
  // Porto
  I.open('litoral-porto', 'Porto', 'plaza', 124, 18, 10, 60, toLot([
    F('boat', 127, 30), F('boat', 131, 30, 2), F('boat', 129, 54), F('boat', 132, 54, 2),
    F('streetLamp', 124, 22), F('streetLamp', 124, 34), F('streetLamp', 124, 44), F('streetLamp', 124, 58), F('streetLamp', 124, 70),
    F('bench', 124, 62), F('bench', 124, 72), F('ferry', 127, 41, 2),
  ], 124, 18));
  I.decor('litoral-farol', 'Farol', 'lighthouse', 126, 84, 3, 3, 'S', { kind: 'lighthouse' });
  // Postes nos cruzamentos
  const lamps = [];
  for (const u of [14, 49, 84, 119]) for (const v of [12, 58]) lamps.push(F('streetLamp', u, v), F('streetLamp', u + 4, v), F('streetLamp', u, v + 4), F('streetLamp', u + 4, v + 4));
  for (const u of [30, 66, 100]) lamps.push(F('streetLamp', u, 12), F('streetLamp', u, 16), F('streetLamp', u, 58), F('streetLamp', u, 62), F('streetLamp', u, 77));
  // Carros nas ruas do centro histórico
  const cars2 = [];
  for (const u of [15, 50, 85]) {
    for (let v = 22; v <= 74; v += 18) cars2.push(F('car', u, v, 0));
    for (let v = 30; v <= 74; v += 18) cars2.push(F('car', u + 2, v, 0));
  }
  for (const v of [13, 59]) {
    for (let u = 22; u <= 116; u += 18) cars2.push(F('car', u, v, 2));
    for (let u = 30; u <= 116; u += 18) cars2.push(F('car', u, v + 2, 2));
  }
  I.item('litoral-ruas', ...cars2, ...lamps);

  I.spot('musician', [P(38.5, 81.5, S, 'play')]);
  I.spot('gardener', [P(30.5, 38.5, N, 'use'), P(36.5, 38.5, N, 'use'), P(65.5, 38.5, N, 'use'), P(71.5, 38.5, N, 'use'), P(100.5, 38.5, N, 'use'), P(106.5, 38.5, N, 'use')]);
  I.spot('fisherman', [P(132.5, 27.5, E, 'fish'), P(132.5, 51.5, E, 'fish')]);
  I.spot('look', [P(126.5, 28.5, E, 'look'), P(126.5, 52.5, E, 'look')]);
  I.spot('stroll', [P(22.5, 81.5, E), P(50.5, 81.5, E), P(76.5, 81.5, E), P(104.5, 81.5, Wt), P(125.5, 24.5, S), P(125.5, 66.5, N)]);
  I.spot('wade', [P(58.5, 100.5, S), P(70.5, 100.5, S)]);
  I.route('beachRun', [[18.5, 84.5], [50.5, 84.5], [90.5, 84.5], [118.5, 84.5], [90.5, 84.5], [50.5, 84.5], [18.5, 84.5]], 'run');
  d.port = { u: 125.5, v: 39.5, yaw: Wt };
}

function buildMetropole(I) {
  const d = I.def;
  I.deck(80, 113, 4, 10);
  for (const u of [12, 56, 100]) I.street(u, 12, 7, 101, 'avenue');
  I.street(139, 12, 5, 101);
  for (const v of [12, 51, 90]) I.street(12, v, 132, 7, 'avenue');

  // Torres
  I.decor('metropole-torre1', 'Torre Safira', 'tower', 19, 36, 18, 15, 'S', { kind: 'tower', floors: 26, color: 0x7fb6d9, accent: 0x2d3748, style: 'glass' });
  I.decor('metropole-torre2', 'Edifício Tijolo', 'tower', 38, 36, 18, 15, 'S', { kind: 'tower', floors: 14, color: 0xb5651d, accent: 0xf4e3c1, style: 'brick' });
  I.decor('metropole-torre3', 'Torre Horizonte', 'tower', 107, 36, 16, 15, 'S', { kind: 'tower', floors: 34, color: 0x9ad1e6, accent: 0x2d3748, style: 'glass' });
  I.decor('metropole-torre4', 'Edifício Central', 'tower', 123, 36, 16, 15, 'S', { kind: 'tower', floors: 11, color: 0xd9d2c5, accent: 0x6b7280, style: 'concrete' });
  I.decor('metropole-torre5', 'Torre Aurora', 'tower', 19, 97, 18, 16, 'S', { kind: 'tower', floors: 22, color: 0xa8d5e5, accent: 0x3d6fb6, style: 'glass' });
  I.decor('metropole-torre6', 'Edifício Paulista', 'tower', 38, 97, 18, 16, 'S', { kind: 'tower', floors: 12, color: 0xc8553d, accent: 0xfff1d6, style: 'brick' });
  I.decor('metropole-torre7', 'Torre Imperial', 'tower', 107, 97, 16, 16, 'S', { kind: 'tower', floors: 28, color: 0x8fc7e8, accent: 0x2d3748, style: 'glass' });
  I.decor('metropole-torre8', 'Edifício Mirante', 'tower', 123, 97, 16, 16, 'S', { kind: 'tower', floors: 16, color: 0xe6dcc6, accent: 0x9c6644, style: 'concrete' });

  // Lofts (casas)
  I.house('metropole-casa1', 'Loft 1', 'loft', 19, 19, 'N', 10);
  I.house('metropole-casa2', 'Loft 2', 'loft', 34, 19, 'N', 11, true);
  I.house('metropole-casa3', 'Loft 3', 'loft', 107, 19, 'N', 12);
  I.house('metropole-casa4', 'Loft 4', 'loft', 122, 19, 'N', 13, true);

  // Parque central
  const park = [
    F('fountain', 17, 14), F('statue', 5, 5),
    F('bench', 13, 12), F('bench', 21, 12), F('bench', 13, 17, 2), F('bench', 21, 17, 2), F('bench', 7, 26), F('bench', 28, 26), F('bench', 7, 5, 2), F('bench', 28, 5, 2),
    F('chessTable', 9, 20), F('chessTable', 26, 20), F('chessTable', 30, 9),
    ...[[1, 1], [12, 1], [24, 1], [35, 1], [1, 9], [1, 18], [1, 27], [35, 9], [35, 18], [35, 30], [12, 30], [24, 30], [7, 30], [30, 30]].map(([x, z]) => F('tree', x, z)),
    ...[[15, 11], [20, 11], [15, 18], [20, 18], [10, 14], [25, 14]].map(([x, z]) => F('flowerbed', x, z)),
    F('vending', 35, 5, 3), F('foodCart', 33, 25, 0, { work: 'vendor' }), F('streetLamp', 0, 0), F('streetLamp', 36, 0), F('streetLamp', 0, 31), F('streetLamp', 36, 31),
    F('streetLamp', 18, 0), F('streetLamp', 18, 31),
  ];
  I.open('metropole-parque', 'Parque Central', 'park', 63, 19, 37, 32, park);

  I.place('metropole-escritorio', 'Edifício Comercial', 'office', 19, 58, 'N', { sign: 'ESCRITÓRIO' });
  I.place('metropole-barbearia', 'Barbearia Central', 'barber', 42, 58, 'N', { sign: 'BARBEARIA' });
  I.place('metropole-cinema', 'Cine Metrópole', 'cinema', 19, 75, 'S', { sign: 'CINEMA' });
  I.place('metropole-presentes', 'Loja de Presentes', 'shop', 34, 75, 'S', { sign: 'PRESENTES' });
  I.place('metropole-mercado', 'Supermercado', 'market', 63, 58, 'N', { sign: 'SUPERMERCADO' });
  I.place('metropole-restaurante', 'Restaurante Avenida', 'restaurant', 80, 58, 'N', { sign: 'AVENIDA' });
  I.place('metropole-hospital', 'Hospital Central', 'hospital', 63, 75, 'S', { sign: 'HOSPITAL' });
  I.place('metropole-escola', 'Escola Técnica', 'school', 79, 75, 'S', { sign: 'ESCOLA' });
  I.place('metropole-biblioteca', 'Biblioteca Pública', 'library', 107, 58, 'N', { sign: 'BIBLIOTECA' });
  I.place('metropole-academia', 'Academia', 'gym', 122, 58, 'N', { sign: 'ACADEMIA' });
  I.place('metropole-estudio', 'Estúdio de Arte', 'studio', 107, 74, 'S', { sign: 'ESTÚDIO' });
  I.place('metropole-grafica', 'Gráfica Central', 'factory', 122, 74, 'S', { sign: 'GRÁFICA', colors: { accent: 0x7b2cbf } });

  // Praça sul
  I.open('metropole-praca', 'Praça da República', 'plaza', 63, 97, 37, 16, [
    F('statue', 17, 6), F('bench', 12, 3), F('bench', 22, 3), F('bench', 12, 10, 2), F('bench', 22, 10, 2),
    F('foodCart', 4, 3, 0, { work: 'vendor' }), F('foodCart', 30, 12, 0, { work: 'vendor' }), F('subwayEntrance', 30, 3), F('tree', 0, 0), F('tree', 36, 0), F('tree', 0, 15), F('tree', 36, 15),
    F('streetLamp', 9, 0), F('streetLamp', 27, 0), F('streetLamp', 9, 15), F('streetLamp', 27, 15), F('flowerbed', 17, 1), F('flowerbed', 17, 13),
  ]);
  I.open('metropole-porto', 'Terminal Fluvial', 'plaza', 80, 112, 9, 11, toLot([F('ferry', 84, 116, 3), F('streetLamp', 80, 112)], 80, 112));
  const lamps = [];
  for (const u of [12, 56, 100]) for (const v of [12, 51, 90]) lamps.push(F('streetLamp', u, v), F('streetLamp', u + 6, v), F('streetLamp', u, v + 6), F('streetLamp', u + 6, v + 6));
  for (const u of [139]) for (const v of [12, 51, 90]) lamps.push(F('streetLamp', u, v), F('streetLamp', u + 4, v), F('streetLamp', u, v + 4), F('streetLamp', u + 4, v + 4));
  for (const u of [34, 78, 120]) for (const v of [12, 51, 90]) lamps.push(F('streetLamp', u, v), F('streetLamp', u, v + 6));
  // Carros nas avenidas (vida urbana, sensação de cidade densa)
  const cars = [];
  for (const u of [14, 58, 102]) {
    for (let v = 20; v <= 88; v += 16) cars.push(F('car', u, v, 0));
    for (let v = 28; v <= 88; v += 16) cars.push(F('car', u + 4, v, 0));
  }
  for (const v of [14, 53, 92]) {
    for (let u = 20; u <= 132; u += 16) cars.push(F('car', u, v, 2));
    for (let u = 28; u <= 132; u += 16) cars.push(F('car', u, v + 4, 2));
  }
  I.item('metropole-ruas', ...cars, ...lamps);

  I.spot('musician', [P(80.5, 37.5, N, 'play')]);
  I.spot('gardener', [P(78.5, 31.5, N, 'use'), P(83.5, 31.5, N, 'use'), P(78.5, 38.5, N, 'use'), P(83.5, 38.5, N, 'use')]);
  I.spot('police', [P(80.5, 105.5, S), P(81.5, 20.5, S)]);
  I.spot('phone', [P(74.5, 108.5, N, 'phone'), P(90.5, 106.5, Wt, 'phone'), P(95.5, 102.5, S, 'phone')]);
  I.spot('stroll', [P(66.5, 22.5, E), P(96.5, 22.5, Wt), P(66.5, 47.5, E), P(96.5, 47.5, Wt), P(66.5, 103.5, E), P(96.5, 104.5, Wt)]);
  I.route('parkRun', [[65.5, 21.5], [97.5, 21.5], [97.5, 48.5], [65.5, 48.5], [65.5, 21.5]], 'run');
  d.port = { u: 82, v: 119.5, yaw: N };
}

function buildSuburbio(I) {
  const d = I.def;
  I.deck(76, 94, 3, 9);
  for (const u of [14, 55, 96, 137]) I.street(u, 12, 5, 82);
  I.street(14, 12, 128, 5); I.street(14, 53, 128, 5);

  const hs = (n, u, v, face, st, mir) => I.house(`suburbio-casa${n}`, `Casa ${n}`, 'suburb', u, v, face, st, mir);
  hs(1, 19, 17, 'N', 14); hs(2, 37, 17, 'N', 15, true); hs(3, 19, 35, 'S', 16); hs(4, 37, 35, 'S', 17, true);
  hs(5, 60, 17, 'N', 18); hs(6, 78, 17, 'N', 19, true); hs(7, 60, 35, 'S', 20); hs(8, 78, 35, 'S', 21, true);
  hs(9, 19, 58, 'N', 15); hs(10, 37, 58, 'N', 14, true); hs(11, 19, 75, 'S', 19); hs(12, 37, 75, 'S', 18, true);

  const park = [
    F('fountain', 17, 16), F('swing', 5, 5), F('slide', 8, 5), F('sandbox', 5, 9),
    F('bench', 13, 13), F('bench', 21, 13), F('bench', 13, 20, 2), F('bench', 21, 20, 2), F('bench', 28, 6, 3), F('bench', 28, 26, 3),
    F('chessTable', 26, 15), F('picnicTable', 10, 27), F('picnicTable', 16, 27),
    ...[[1, 1], [13, 1], [25, 1], [34, 1], [1, 14], [1, 24], [1, 34], [34, 14], [34, 24], [34, 34], [13, 34], [25, 34], [22, 30], [30, 31]].map(([x, z]) => F('tree', x, z)),
    ...[[15, 12], [20, 12], [15, 21], [20, 21]].map(([x, z]) => F('flowerbed', x, z)),
    F('vending', 34, 6, 3), F('streetLamp', 0, 0), F('streetLamp', 35, 0), F('streetLamp', 0, 35), F('streetLamp', 35, 35), F('streetLamp', 18, 0), F('streetLamp', 18, 35),
    F('foodCart', 9, 22, 0, { work: 'vendor' }),
  ];
  I.open('suburbio-parque', 'Parque da Vila', 'park', 101, 17, 36, 36, park);

  I.place('suburbio-cafe', 'Padaria da Vila', 'cafe', 60, 58, 'N', { sign: 'PADARIA', colors: { accent: 0xd4a017 } });
  I.place('suburbio-mercado', 'Mercadinho', 'market', 78, 58, 'N', { sign: 'MERCADINHO' });
  I.place('suburbio-biblioteca', 'Biblioteca', 'library', 60, 78, 'S', { sign: 'BIBLIOTECA' });
  I.place('suburbio-academia', 'Academia', 'gym', 76, 78, 'S', { sign: 'ACADEMIA' });
  I.place('suburbio-escola', 'Escola', 'school', 101, 58, 'N', { sign: 'ESCOLA' });
  I.place('suburbio-barbearia', 'Barbearia', 'barber', 115, 58, 'N', { sign: 'BARBEARIA' });
  I.place('suburbio-presentes', 'Loja de Presentes', 'shop', 123, 58, 'N', { sign: 'PRESENTES' });
  I.place('suburbio-escritorio', 'Escritório', 'office', 101, 78, 'S', { sign: 'ESCRITÓRIO' });
  I.place('suburbio-marcenaria', 'Marcenaria', 'factory', 123, 78, 'S', { sign: 'MARCENARIA', colors: { accent: 0x8d6e63 } });
  I.open('suburbio-porto', 'Píer', 'plaza', 72, 93, 12, 10, toLot([F('ferry', 79, 99, 3), F('boat', 73, 98, 0), F('streetLamp', 76, 95)], 72, 93));
  // Carros na garagem (decoração) e postes
  const cars = [], lamps = [];
  for (const lot of I.lots) {
    if (lot.type !== 'house') continue;
    cars.push(F('car', lot.x + 13, lot.face === 'S' ? lot.z + 14 : lot.z, lot.face === 'S' ? 0 : 2));
  }
  for (const u of [14, 55, 96, 137]) for (const v of [12, 53]) lamps.push(F('streetLamp', u, v), F('streetLamp', u + 4, v), F('streetLamp', u, v + 4), F('streetLamp', u + 4, v + 4));
  for (const u of [34, 75, 116]) lamps.push(F('streetLamp', u, 12), F('streetLamp', u, 16), F('streetLamp', u, 53), F('streetLamp', u, 57));
  I.item('suburbio-ruas', ...cars, ...lamps);

  I.spot('musician', [P(120.5, 40.5, N, 'play')]);
  I.spot('gardener', [P(116.5, 30.5, N, 'use'), P(121.5, 30.5, N, 'use'), P(116.5, 39.5, N, 'use'), P(121.5, 39.5, N, 'use')]);
  I.spot('play', [P(108.5, 28.5, N, 'cheer'), P(112.5, 29.5, Wt, 'cheer'), P(110.5, 31.5, S)]);
  I.spot('stroll', [P(55.5, 22.5, S), P(55.5, 44.5, S), P(55.5, 64.5, S), P(55.5, 86.5, N), P(22.5, 53.5, E), P(72.5, 53.5, E), P(120.5, 53.5, E), P(59.5, 30.5, S), P(96.5, 70.5, S)]);
  I.route('parkRun', [[103.5, 19.5], [134.5, 19.5], [134.5, 50.5], [103.5, 50.5], [103.5, 19.5]], 'run');
  d.port = { u: 77.5, v: 100.5, yaw: N };
}

const BUILDERS = { paraiso: buildParaiso, litoral: buildLitoral, metropole: buildMetropole, suburbio: buildSuburbio };
const ISLAND_BUILD = ISLAND_DEFS.map((def) => {
  const I = builder(def);
  BUILDERS[def.id](I);
  return I;
});

// ─────────────────────────────────────────────────────────────
// Grade de terra / distância à costa / superfícies (calculada uma vez)

export const LAND = new Uint8Array(W * H);       // 1 = terra (inclui píeres)
export const WALK = new Uint8Array(W * H);       // 1 = célula transitável
export const SD = new Float32Array(W * H);       // distância à costa em células (+ terra, − mar)
export const SURFACES = new Uint8Array(W * H);   // código de SURF por célula
const DECK = new Uint8Array(W * H);

function distTo(mask) {
  const d = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) d[i] = mask[i] ? 0 : 1e6;
  for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
    const i = x + z * W;
    let v = d[i];
    if (v === 0) continue;
    if (x > 0) v = Math.min(v, d[i - 1] + 1);
    if (z > 0) {
      v = Math.min(v, d[i - W] + 1);
      if (x > 0) v = Math.min(v, d[i - W - 1] + 1.4142);
      if (x < W - 1) v = Math.min(v, d[i - W + 1] + 1.4142);
    }
    d[i] = v;
  }
  for (let z = H - 1; z >= 0; z--) for (let x = W - 1; x >= 0; x--) {
    const i = x + z * W;
    let v = d[i];
    if (v === 0) continue;
    if (x < W - 1) v = Math.min(v, d[i + 1] + 1);
    if (z < H - 1) {
      v = Math.min(v, d[i + W] + 1);
      if (x < W - 1) v = Math.min(v, d[i + W + 1] + 1.4142);
      if (x > 0) v = Math.min(v, d[i + W - 1] + 1.4142);
    }
    d[i] = v;
  }
  return d;
}

for (const I of ISLAND_BUILD) {
  const d = I.def;
  for (let v = -1; v <= d.h; v++) for (let u = -1; u <= d.w; u++) {
    const x = d.x + u, z = d.z + v;
    if (x < 0 || z < 0 || x >= W || z >= H) continue;
    if (landness(d, u + 0.5, v + 0.5) > 0) LAND[x + z * W] = 1;
  }
  for (const k of I.decks) for (let v = k.v; v < k.v + k.h; v++) for (let u = k.u; u < k.u + k.w; u++) {
    DECK[d.x + u + (d.z + v) * W] = 1; LAND[d.x + u + (d.z + v) * W] = 1;
  }
}
{
  const water = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) water[i] = LAND[i] ? 0 : 1;
  const dW = distTo(water), dL = distTo(LAND);
  for (let i = 0; i < W * H; i++) SD[i] = LAND[i] ? dW[i] : -dL[i];
}
// Transitável: terra firme (inclui píeres) e a água rasa junto à praia (dá para molhar os pés).
for (let i = 0; i < W * H; i++) WALK[i] = (LAND[i] || SD[i] >= -2.5) ? 1 : 0;

/** Altura de uma célula: 0 em terra firme, descendo pela praia até o fundo do mar. */
function cellHeight(i) {
  if (DECK[i] || FLAT[i]) return 0;
  const sd = SD[i];
  // só a areia e o fundo do mar são inclinados; pisos, grama e ruas ficam planos
  if (sd >= 0 && SURFACES[i] !== SURF.sand) return 0;
  if (sd >= 3) return 0;
  if (sd >= 0) return -0.2 * (3 - sd) / 3;
  return -0.2 - Math.min(1.6, -sd * 0.14);
}

/** Altura do chão (m) em qualquer ponto do mapa. */
export function heightAt(x, z) {
  const cx = Math.floor(x), cz = Math.floor(z);
  if (cx < 0 || cz < 0 || cx >= W - 1 || cz >= H - 1) return -1.8;
  const i = cx + cz * W;
  if (DECK[i] || DECK[i + 1] || DECK[i + W] || DECK[i + W + 1]) return 0;
  const fx = x - cx, fz = z - cz;
  const a0 = cellHeight(i), a1 = cellHeight(i + 1), b0 = cellHeight(i + W), b1 = cellHeight(i + W + 1);
  const a = a0 + (a1 - a0) * fx, b = b0 + (b1 - b0) * fx;
  return a + (b - a) * fz;
}
export function sdAt(x, z) {
  const cx = Math.floor(x), cz = Math.floor(z);
  return cx < 0 || cz < 0 || cx >= W || cz >= H ? -99 : SD[cx + cz * W];
}

// ─────────────────────────────────────────────────────────────
// Lotes (coordenadas do mundo)

export const LOTS = [];
export const LOT_BY_ID = {};
export const PUBLIC_FURNITURE = {};
export const ISLAND_SPOTS = {};
export const ISLAND_ROUTES = {};
export const ISLAND_LOOT = {};
export const ROADS = [];
export const DISTRICTS = [];

function finishLot(I, lot) {
  const d = I.def;
  lot.x += d.x; lot.z += d.z;
  lot.island = d.id;
  const p = PLANS[lot.kind];
  if (lot.type === 'house') {
    const flip = lot.flipZ;
    // Todas as coordenadas da planta são em células: escalam por K para o mundo ampliado.
    const x0 = lot.x + p.lot.ox * K, x1 = x0 + p.w * K - 1;
    const z0 = flip ? lot.z + (p.lot.h - p.lot.oz - p.d) * K : lot.z + p.lot.oz * K;
    const z1 = z0 + p.d * K - 1;
    const mx = (lx, w = 1) => (lot.mirror ? p.w - (lx + w) : lx) * K;
    const mz = (lz, h = 1) => (flip ? p.d - (lz + h) : lz) * K;
    lot.w = p.lot.w * K; lot.h = p.lot.h * K;
    lot.shell = {
      x0, z0, x1, z1,
      doors: [{ side: lot.face, cells: [x0 + mx(p.door)] }],
      parts: p.walls.map((w) => {
        const len = w.to - w.from + 1;
        if (w.o === 'V') {
          const a = mz(w.from, len);
          return { o: 'V', line: x0 + (lot.mirror ? p.w - w.line : w.line) * K, from: z0 + a, to: z0 + a + len * K - 1, door: w.door.map((c) => z0 + mz(c)) };
        }
        const a = mx(w.from, len);
        return { o: 'H', line: z0 + (flip ? p.d - w.line : w.line) * K, from: x0 + a, to: x0 + a + len * K - 1, door: w.door.map((c) => x0 + mx(c)) };
      }),
      rooms: p.rooms.map((r) => {
        const w = r.x1 - r.x0 + 1, h = r.z1 - r.z0 + 1;
        const rx = mx(r.x0, w), rz = mz(r.z0, h);
        return { id: r.id, name: r.name, floor: r.floor, x0: x0 + rx, z0: z0 + rz, x1: x0 + rx + w * K - 1, z1: z0 + rz + h * K - 1 };
      }),
    };
    const doorX = x0 + mx(p.door);
    lot.door = { x: doorX + 0.5, z: lot.face === 'S' ? z1 + 1.5 : z0 - 0.5, inside: { x: doorX + 0.5, z: lot.face === 'S' ? z1 + 0.5 : z0 + 0.5 } };
    return;
  }
  if (lot.decor) {
    lot.shell = { x0: lot.x, z0: lot.z, x1: lot.x + lot.w - 1, z1: lot.z + lot.h - 1, doors: [], parts: [], rooms: [], closed: true };
    lot.door = { x: lot.x + lot.w / 2, z: lot.face === 'S' ? lot.z + lot.h + 0.5 : lot.z - 0.5 };
    return;
  }
  if (lot.kit) {
    const k = KITS[lot.kit];
    const flip = lot.flipZ;
    // Coordenadas do kit em células: escalam por K para o mundo ampliado.
    const x0 = lot.x + 1 * K;
    const z0 = flip ? lot.z + 2 * K : lot.z + 1 * K;
    const z1 = z0 + k.d * K - 1;
    const Z = (lz, h = 1) => z0 + (flip ? k.d - (lz + h) : lz) * K;
    lot.shell = {
      x0, z0, x1: x0 + k.w * K - 1, z1,
      doors: [{ side: lot.face, cells: k.door.map((c) => x0 + c * K) }],
      parts: (k.parts || []).map((w) => {
        const len = w.to - w.from + 1;
        if (w.o === 'V') { const a = Z(w.from, len); return { o: 'V', line: x0 + w.line * K, from: z0 + a, to: z0 + a + (len - 1) * K, door: w.door.map((c) => Z(c)) }; }
        const a = w.from * K;
        return { o: 'H', line: z0 + (flip ? k.d - w.line : w.line) * K, from: x0 + a, to: x0 + a + (len - 1) * K, door: w.door.map((c) => x0 + c * K) };
      }),
      rooms: k.rooms ? k.rooms.map((r) => { const a = Z(r.z0, r.z1 - r.z0 + 1); return { id: r.id, name: r.name, floor: r.floor, x0: x0 + r.x0 * K, z0: a, x1: x0 + r.x1 * K, z1: a + (r.z1 - r.z0) * K }; }) : [],
    };
    const cells = lot.shell.doors[0].cells;
    const mid = cells.reduce((a, b) => a + b, 0) / cells.length + 0.5;
    lot.door = { x: mid, z: lot.face === 'S' ? z1 + 1.5 : z0 - 0.5, inside: { x: mid, z: lot.face === 'S' ? z1 + 0.5 : z0 + 0.5 } };
    // móveis e pontos de trabalho do kit → mundo
    const list = I.furn[lot.id] || [];
    PUBLIC_FURNITURE[lot.id] = list.map((f) => {
      const def = CATALOG[f.type];
      const fh = f.rot % 2 === 0 ? def.d : def.w;
      return { ...f, x: x0 + f.x * K, z: Z(f.z, fh), rot: flip ? (f.rot + 2) % 4 : f.rot, lot: lot.id, public: true };
    });
    for (const [key, pts] of Object.entries(k.spots || {})) {
      const arr = (ISLAND_SPOTS[d.id][key] || (ISLAND_SPOTS[d.id][key] = []));
      for (const p of pts) arr.push({ x: x0 + p.x * K, z: Z(p.z, 0), yaw: flip ? Math.PI - p.yaw : p.yaw, pose: p.pose });
    }
    return;
  }
  // lote aberto
  lot.shell = null;
  lot.door = { x: lot.x + lot.w / 2, z: lot.z + lot.h - 0.5 };
  PUBLIC_FURNITURE[lot.id] = (I.furn[lot.id] || []).map((f) => ({ ...f, x: lot.x + f.x, z: lot.z + f.z, lot: lot.id, public: true }));
}

for (const I of ISLAND_BUILD) {
  const d = I.def;
  ISLAND_SPOTS[d.id] = {};
  ISLAND_ROUTES[d.id] = {};
  for (const lot of I.lots) { finishLot(I, lot); LOTS.push(lot); LOT_BY_ID[lot.id] = lot; }
  // pontos de interesse da ilha
  for (const [key, pts] of Object.entries(I.spots)) {
    const arr = ISLAND_SPOTS[d.id][key] || (ISLAND_SPOTS[d.id][key] = []);
    for (const p of pts) {
      if (key !== 'wade') { arr.push({ x: d.x + p.x, z: d.z + p.z, yaw: p.yaw, pose: p.pose }); continue; }
      // quem molha os pés fica na água rasa, a um passo da areia, virado para o mar
      let best = null, bd = Infinity;
      const px = d.x + p.x, pz = d.z + p.z;
      for (let dz = -14; dz <= 14; dz++) for (let dx = -14; dx <= 14; dx++) {
        const x = Math.floor(px) + dx, z = Math.floor(pz) + dz;
        if (x < 1 || z < 1 || x >= W - 1 || z >= H - 1) continue;
        const sd = SD[x + z * W];
        if (LAND[x + z * W] || sd > -0.9 || sd < -2.1) continue;
        const dd = dx * dx + dz * dz;
        if (dd < bd) { bd = dd; best = { x, z }; }
      }
      if (!best) continue;
      const gx = SD[best.x - 1 + best.z * W] - SD[best.x + 1 + best.z * W], gz = SD[best.x + (best.z - 1) * W] - SD[best.x + (best.z + 1) * W];
      arr.push({ x: best.x + 0.5, z: best.z + 0.5, yaw: Math.atan2(gx, gz), pose: p.pose });
    }
  }
  for (const [key, r] of Object.entries(I.routes)) ISLAND_ROUTES[d.id][key] = { pose: r.pose, pts: r.pts.map(([u, v]) => ({ x: d.x + u, z: d.z + v })) };
  for (const [id, list] of Object.entries(I.furn)) {
    if (LOT_BY_ID[id]) continue;                       // já convertido (kits e lotes abertos)
    PUBLIC_FURNITURE[id] = list.map((f) => ({ ...f, x: d.x + f.x, z: d.z + f.z, lot: id, public: true }));
  }
  // pontos de trabalho que vêm dos próprios móveis (ex.: o vendedor do carrinho de lanche)
  for (const id of Object.keys(I.furn)) for (const f of PUBLIC_FURNITURE[id] || []) {
    if (!f.work) continue;
    const s = worldSlots(f)[0];
    const arr = ISLAND_SPOTS[d.id][f.work] || (ISLAND_SPOTS[d.id][f.work] = []);
    arr.push({ x: s.x, z: s.z, yaw: s.yaw, pose: s.pose });
  }
  for (const r of I.roads) ROADS.push({ x: d.x + r.u, z: d.z + r.v, w: r.w, h: r.h, kind: r.kind, island: d.id });
  d.port = { x: d.x + d.port.u, z: d.z + d.port.v, yaw: d.port.yaw };
  d.preview = { x: d.x + d.preview.u, z: d.z + d.preview.v };
  d.core = { x0: d.x, z0: d.z, x1: d.x + d.w, z1: d.z + d.h };
  d.cx = d.x + d.w / 2; d.cz = d.z + d.h / 2;
}

// Bairros (regiões de cada ilha)
const DISTRICT_DEFS = {
  paraiso: [
    { id: 'vila', name: 'Vila dos Coqueiros', icon: '🌴', color: '#19b8a6', rects: [[18, 14, 108, 48]] },
    { id: 'baia', name: 'Baía Azul', icon: '🏖️', color: '#3d8bfd', rects: [[18, 48, 108, 110]] },
  ],
  litoral: [
    { id: 'centro', name: 'Centro Histórico', icon: '🏛️', color: '#e07a5f', rects: [[14, 12, 124, 58]] },
    { id: 'orla', name: 'Orla', icon: '🏖️', color: '#3d8bfd', rects: [[14, 58, 124, 102]] },
    { id: 'porto', name: 'Porto', icon: '⚓', color: '#6b7280', rects: [[124, 12, 140, 102]] },
  ],
  metropole: [
    { id: 'financeiro', name: 'Centro Financeiro', icon: '🏙️', color: '#7b61ff', rects: [[12, 12, 144, 51]] },
    { id: 'comercial', name: 'Eixo Comercial', icon: '🛍️', color: '#f4a261', rects: [[12, 51, 144, 90]] },
    { id: 'sul', name: 'Orla Sul', icon: '🌆', color: '#2a9d8f', rects: [[12, 90, 144, 124]] },
  ],
  suburbio: [
    { id: 'jardins', name: 'Jardins', icon: '🌳', color: '#58b368', rects: [[14, 12, 96, 53]] },
    { id: 'parque', name: 'Parque', icon: '🎠', color: '#7ccf8a', rects: [[96, 12, 142, 53]] },
    { id: 'vila', name: 'Vila', icon: '🏡', color: '#d9a520', rects: [[14, 53, 142, 96]] },
  ],
};
for (const I of ISLAND_BUILD) {
  for (const dd of DISTRICT_DEFS[I.def.id]) {
    const d = { id: I.def.id + '-' + dd.id, name: dd.name, icon: dd.icon, color: dd.color, island: I.def.id, rects: dd.rects.map((r) => [r[0] + I.def.x, r[1] + I.def.z, r[2] + I.def.x, r[3] + I.def.z]) };
    DISTRICTS.push(d);
  }
}
for (const lot of LOTS) {
  const d = districtAt(lot.x + lot.w / 2, lot.z + lot.h / 2);
  lot.district = d ? d.id : null;
}

export const ISLANDS = ISLAND_DEFS;
export const ISLAND_BY_ID = Object.fromEntries(ISLAND_DEFS.map((d) => [d.id, d]));
export const HOUSE_IDS = LOTS.filter((l) => l.type === 'house').map((l) => l.id);
export const HOUSE_IDS_BY_ISLAND = Object.fromEntries(ISLAND_DEFS.map((d) => [d.id, HOUSE_IDS.filter((id) => LOT_BY_ID[id].island === d.id)]));

/** Ilha cujo retângulo contém o ponto (ou null). */
export function islandAt(x, z) {
  for (const d of ISLAND_DEFS) if (x >= d.x && x < d.x + d.w && z >= d.z && z < d.z + d.h) return d;
  return null;
}
export function landAt(x, z) {
  const cx = Math.floor(x), cz = Math.floor(z);
  return cx >= 0 && cz >= 0 && cx < W && cz < H && LAND[cx + cz * W] === 1;
}

export function findLotAt(x, z) {
  for (const l of LOTS) if (x >= l.x && x < l.x + l.w && z >= l.z && z < l.z + l.h) return l;
  return null;
}

/** Bairro de um ponto do mapa (ou null). */
export function districtAt(x, z) {
  for (const d of DISTRICTS) for (const r of d.rects) {
    if (x >= r[0] && x < r[2] && z >= r[1] && z < r[3]) return d;
  }
  return null;
}

/** Células que precisam ficar livres para não trancar portas (entrada e portas internas). */
export function keepClear(lot) {
  const s = lot.shell, out = new Set();
  if (!s) return out;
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

export function publicFurniture() {
  const out = [];
  for (const [lotId, list] of Object.entries(PUBLIC_FURNITURE)) {
    for (const f of list) out.push({ ...f, lot: lotId, public: true });
  }
  return out;
}

// ─────────────────────────────────────────────────────────────
// Superfícies (areia, grama, ruas, calçadas…)

function paintSurfaces() {
  for (const I of ISLAND_BUILD) {
    const d = I.def;
    const fill = (u, v, w, h, code) => {
      for (let j = v; j < v + h; j++) for (let i = u; i < u + w; i++) {
        const x = d.x + i, z = d.z + j;
        if (x < 0 || z < 0 || x >= W || z >= H || !LAND[x + z * W] || DECK[x + z * W]) continue;
        SURFACES[x + z * W] = code;
      }
    };
    const rnd = lcg(d.blob.seed * 1000);
    const base = SURF[d.base];
    for (let v = 0; v < d.h; v++) for (let u = 0; u < d.w; u++) {
      const i = (d.x + u) + (d.z + v) * W;
      if (!LAND[i]) continue;
      if (DECK[i]) { SURFACES[i] = SURF.deck; continue; }
      if (SD[i] <= d.beach) { SURFACES[i] = SURF.sand; continue; }
      SURFACES[i] = base;
      if (d.base === 'sand') {
        // manchas de grama no interior da ilha
        const n = Math.sin(u * 0.21 + d.blob.seed) * Math.cos(v * 0.17 + d.blob.seed * 2) + (rnd() - 0.5) * 0.5;
        if (n > 0.25 && SD[i] > d.beach + 4) SURFACES[i] = SURF.grass;
      }
    }
    for (const p of I.paints) fill(p.u, p.v, p.w, p.h, SURF[p.surf]);
    for (const lot of I.lots) if (lot.yard && !lot.decor) fill(lot.x - d.x, lot.z - d.z, lot.w, lot.h, SURF[lot.yard]);
    // ruas: calçada na borda, asfalto no miolo
    const roads = I.roads.filter((r) => r.kind === 'street' || r.kind === 'avenue');
    const inner = new Uint8Array(W * H);
    for (const r of roads) for (let j = r.v; j < r.v + r.h; j++) for (let i = r.u; i < r.u + r.w; i++) {
      const x = d.x + i, z = d.z + j;
      if (x < 0 || z < 0 || x >= W || z >= H || !LAND[x + z * W]) continue;
      SURFACES[x + z * W] = SURF.sidewalk;
      if (i > r.u && i < r.u + r.w - 1 && j > r.v && j < r.v + r.h - 1) inner[x + z * W] = 1;
    }
    for (let i = 0; i < W * H; i++) if (inner[i]) SURFACES[i] = SURF.asphalt;
    for (const r of I.roads) {
      if (r.kind === 'path') fill(r.u, r.v, r.w, r.h, SURF.path);
      else if (r.kind === 'promenade') fill(r.u, r.v, r.w, r.h, SURF.plaza);
    }
  }
}
paintSurfaces();

export function surfaceAt(x, z) {
  const cx = Math.floor(x), cz = Math.floor(z);
  if (cx < 0 || cz < 0 || cx >= W || cz >= H) return 'water';
  return SURF_NAME[SURFACES[cx + cz * W]];
}

/** 0 = não é rua, 1 = calçada, 2 = asfalto. */
export function streetKind(x, z) {
  const cx = Math.floor(x), cz = Math.floor(z);
  if (cx < 0 || cz < 0 || cx >= W || cz >= H) return 0;
  const s = SURFACES[cx + cz * W];
  return s === SURF.asphalt ? 2 : s === SURF.sidewalk ? 1 : 0;
}

/** Ruas de uma ilha (para o mapa e os veículos). */
export function roadsOf(islandId) { return ROADS.filter((r) => r.island === islandId); }

// ─────────────────────────────────────────────────────────────
// Móveis padrão das casas

function mapHouseItem(f, lot) {
  const p = PLANS[lot.kind];
  const def = CATALOG[f.type];
  const fw = f.rot % 2 === 0 ? def.w : def.d;
  const fh = f.rot % 2 === 0 ? def.d : def.w;
  let rot = f.rot, x = f.x, z = f.z;
  if (lot.mirror) {
    x = p.w - (x + fw);
    if (rot === 1) rot = 3; else if (rot === 3) rot = 1;
  }
  if (lot.flipZ) {
    z = p.d - (z + fh);
    if (rot === 0) rot = 2; else if (rot === 2) rot = 0;
  }
  // x, z do plano são células: escalam por K para o mundo ampliado.
  return { type: f.type, x: lot.shell.x0 + x * K, z: lot.shell.z0 + z * K, rot };
}

export function defaultHouseFurniture(lotId) {
  const lot = LOT_BY_ID[lotId];
  return PLANS[lot.kind].furniture.map((f) => mapHouseItem(f, lot));
}

/** Lista de móveis padrão de todas as casas. */
export const HOUSE_TEMPLATE = Object.fromEntries(HOUSE_IDS.map((id) => [id, defaultHouseFurniture(id)]));

// ─────────────────────────────────────────────────────────────
// Grade de navegação

// Bits das arestas: 1 = parede, 2 = porta, (bits 2..4) = código da normal externa
// normal: 0 = N (0,-1), 1 = L (1,0), 2 = S (0,1), 3 = O (-1,0), 4 = interna
const NORMAL = { N: 0, E: 1, S: 2, W: 3 };

function addShell(g, shell) {
  const { x0, z0, x1, z1 } = shell;
  const doorAt = (side, c) => shell.doors.some((d) => d.side === side && d.cells.includes(c));
  // Marca uma parede. Uma porta EXTERNA (fronteira do casco) sobrescreve qualquer
  // parede existente: em shells sobrepostos (K), a abertura intencional (entrada)
  // ganha da parede de outro casco, garantindo a entrada. Uma porta INTERNA
  // (parts) NUNCA sobrescreve uma parede existente — evita portas falsas em
  // paredes externas de casas vizinhas sobrepostas.
  const markWall = (arr, idx, wall) => { arr[idx] = (arr[idx] & 2) ? arr[idx] : wall; };
  const markDoor = (arr, idx, wall) => { arr[idx] = 2 | (wall >> 2 << 2); };
  // Fronteiras (portas externas podem sobrescrever paredes)
  for (let x = x0; x <= x1; x++) {
    if (doorAt('N', x)) markDoor(g.wallH, x + z0 * W, 1 | (NORMAL.N << 2));
    else markWall(g.wallH, x + z0 * W, 1 | (NORMAL.N << 2));
    if (doorAt('S', x)) markDoor(g.wallH, x + (z1 + 1) * W, 1 | (NORMAL.S << 2));
    else markWall(g.wallH, x + (z1 + 1) * W, 1 | (NORMAL.S << 2));
  }
  for (let z = z0; z <= z1; z++) {
    if (doorAt('W', z)) markDoor(g.wallV, x0 + z * W, 1 | (NORMAL.W << 2));
    else markWall(g.wallV, x0 + z * W, 1 | (NORMAL.W << 2));
    if (doorAt('E', z)) markDoor(g.wallV, (x1 + 1) + z * W, 1 | (NORMAL.E << 2));
    else markWall(g.wallV, (x1 + 1) + z * W, 1 | (NORMAL.E << 2));
  }
  // Partes internas (portas internas não sobrescrevem paredes existentes)
  for (const p of shell.parts || []) {
    for (let c = p.from; c <= p.to; c++) {
      const isDoor = p.door && p.door.includes(c);
      const idx = p.o === 'V' ? p.line + c * W : c + p.line * W;
      const arr = p.o === 'V' ? g.wallV : g.wallH;
      const wall = 1 | (4 << 2);
      if (isDoor) { if (!(arr[idx] & 1)) arr[idx] = 2 | (4 << 2); }
      else markWall(arr, idx, wall);
    }
  }
  if (shell.closed) {
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) g.blocked[x + z * W] = 1;
  }
}

function blockItem(g, item) {
  const def = CATALOG[item.type];
  if (!def || def.walk) return;
  for (const [x, z] of itemCells(item)) {
    if (x < 0 || z < 0 || x >= W || z >= H) continue;
    g.blocked[x + z * W] = 1;
  }
}

let BASE = null;
function baseGrid() {
  if (BASE) return BASE;
  const g = { w: W, h: H, wallH: new Uint8Array(W * H), wallV: new Uint8Array(W * H), blocked: new Uint8Array(W * H) };
  for (let i = 0; i < W * H; i++) g.blocked[i] = WALK[i] ? 0 : 1;
  for (const lot of LOTS) {
    if (lot.shell) addShell(g, lot.shell);
    for (const f of PUBLIC_FURNITURE[lot.id] || []) blockItem(g, f);
  }
  // Mobiliário de rua e de píer (lotes sintéticos, como 'litoral-ruas')
  for (const [lotId, list] of Object.entries(PUBLIC_FURNITURE)) {
    if (LOT_BY_ID[lotId]) continue;
    for (const f of list) blockItem(g, f);
  }
  // O porto de cada ilha é sempre acessível (Libera uma pequena área de qualquer móvel/parede que tenha ocupado)
  for (const d of ISLAND_DEFS) {
    const px = Math.floor(d.port.x), pz = Math.floor(d.port.z);
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
      const x = px + dx, z = pz + dz;
      if (x < 0 || z < 0 || x >= W || z >= H) continue;
      g.blocked[x + z * W] = 0;
      g.wallH[x + z * W] = 0; g.wallV[x + z * W] = 0;
      g.wallH[x + (z + 1) * W] = 0; g.wallV[(x + 1) + z * W] = 0;
    }
  }
  return (BASE = g);
}

/**
 * Constrói a grade de navegação.
 * @param {Object<string, Array>} lotFurniture móveis atuais de cada casa { 'paraiso-casa1': [...] }
 */
export function buildGrid(lotFurniture = null) {
  const b = baseGrid();
  const g = { w: W, h: H, wallH: b.wallH.slice(), wallV: b.wallV.slice(), blocked: b.blocked.slice() };
  for (const id of HOUSE_IDS) {
    const list = (lotFurniture && lotFurniture[id]) || HOUSE_TEMPLATE[id];
    for (const f of list) blockItem(g, f);
  }
  // Libera as células de porta (entrada + portas internas) de qualquer bloqueio:
  // com o escalonamento K, shells de casas adjacentes se sobrepõem e um móvel de
  // uma casa poderia trancar a porta da outra. As portas sempre ficam livres.
  for (const id of HOUSE_IDS) {
    const lot = LOT_BY_ID[id];
    if (!lot || !lot.shell) continue;
    for (const key of keepClear(lot)) {
      const i = key.indexOf(',');
      const x = +key.slice(0, i), z = +key.slice(i + 1);
      if (x >= 0 && z >= 0 && x < W && z < H) g.blocked[x + z * W] = 0;
    }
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
// Assentos e pontos de interesse dos NPCs

/** Todos os assentos (slots) de móveis públicos de um tipo numa ilha. */
export function seatsOf(islandId, types) {
  const out = [];
  for (const lot of LOTS) {
    if (lot.island !== islandId) continue;
    for (const f of PUBLIC_FURNITURE[lot.id] || []) {
      if (!types.includes(f.type)) continue;
      for (const s of worldSlots(f)) out.push({ x: s.x, z: s.z, yaw: s.yaw, pose: s.pose });
    }
  }
  return out;
}

/** Pontos de interesse de uma ilha: { chave: ponto | [pontos] }. */
export function spotsOf(islandId) { return ISLAND_SPOTS[islandId] || {}; }

/** Onde a caixa-surpresa pode aparecer em cada ilha. */
for (const I of ISLAND_BUILD) {
  const d = I.def, rnd = lcg(d.blob.seed * 77);
  const park = I.lots.find((l) => l.type === 'park');
  const out = [];
  if (park) {
    for (let i = 0; i < 400 && out.length < 8; i++) {
      const u = park.x - d.x + 1 + rnd() * (park.w - 2), v = park.z - d.z + 1 + rnd() * (park.h - 2);
      if (hash2(Math.round(u * 3), Math.round(v * 3)) < 0.2) continue;
      out.push({ x: d.x + Math.floor(u) + 0.5, z: d.z + Math.floor(v) + 0.5 });
    }
  } else {
    out.push({ x: d.preview.x, z: d.preview.z + 2.5 }, { x: d.preview.x - 3.5, z: d.preview.z + 1.5 }, { x: d.preview.x + 3.5, z: d.preview.z + 1.5 });
  }
  ISLAND_LOOT[d.id] = out;
}
export const LOOT_SPOTS = ISLAND_LOOT.paraiso;

/** Onde o avatar aparece na tela inicial (compatibilidade). */
export const PREVIEW_SPOT = ISLAND_DEFS[0].preview;

// Células sob prédios (e ao redor) ficam planas: o piso não acompanha a inclinação da areia.
const FLAT = new Uint8Array(W * H);
for (const lot of LOTS) {
  const s = lot.shell;
  if (!s) continue;
  for (let z = s.z0 - 1; z <= s.z1 + 1; z++) for (let x = s.x0 - 1; x <= s.x1 + 1; x++) FLAT[x + z * W] = 1;
}

