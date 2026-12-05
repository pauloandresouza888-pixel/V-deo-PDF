// Catálogo de móveis e objetos do Bairro Vivo.
// Dados puros (sem DOM / THREE) — usados pelo servidor e pelo cliente.
//
// Convenções:
//  - A célula do mapa mede 1x1. Um item ocupa w x d células (w ao longo de X, d ao longo de Z) na rotação 0.
//  - A "frente" do modelo aponta para +Z local na rotação 0. rot = 0,1,2,3 gira 90° por vez.
//  - Slots: posições (em metros, no referencial local do item) onde o personagem fica para usar o objeto.
//    yaw = direção para onde o personagem olha (relativa ao item); pose = animação.

export const CATEGORIES = [
  { id: 'quarto', name: 'Quarto', icon: '🛏️' },
  { id: 'cozinha', name: 'Cozinha', icon: '🍳' },
  { id: 'banheiro', name: 'Banheiro', icon: '🚿' },
  { id: 'sala', name: 'Sala', icon: '🛋️' },
  { id: 'escritorio', name: 'Escritório', icon: '💻' },
  { id: 'lazer', name: 'Lazer', icon: '🎸' },
  { id: 'decoracao', name: 'Decoração', icon: '🪴' },
];

const PI = Math.PI;
const SOUTH = 0;          // olha para +Z
const EAST = PI / 2;      // olha para +X
const NORTH = PI;         // olha para -Z
const WEST = -PI / 2;     // olha para -X

export const CATALOG = {
  // ───────────── Quarto
  bed: {
    name: 'Cama', icon: '🛏️', cat: 'quarto', price: 450, w: 2, d: 3, build: true,
    desc: 'Dormir restaura a energia.',
    slots: [{ x: 1.0, z: 1.5, yaw: SOUTH, pose: 'sleep' }],
    actions: ['sleep', 'nap'],
  },
  nightstand: {
    name: 'Criado-mudo', icon: '🕯️', cat: 'quarto', price: 90, w: 1, d: 1, build: true,
    desc: 'Mesa de cabeceira com luminária.',
    slots: [], actions: [],
  },
  wardrobe: {
    name: 'Guarda-roupa', icon: '🚪', cat: 'quarto', price: 380, w: 2, d: 1, build: true,
    desc: 'Troque de roupa e mude o visual.',
    slots: [{ x: 1.0, z: 1.5, yaw: NORTH, pose: 'use' }],
    actions: ['dressUp'],
  },

  // ───────────── Cozinha
  fridge: {
    name: 'Geladeira', icon: '🧊', cat: 'cozinha', price: 400, w: 1, d: 1, build: true,
    desc: 'Coma um lanche rápido.',
    slots: [{ x: 0.5, z: 1.5, yaw: NORTH, pose: 'use' }],
    actions: ['snack'],
  },
  stove: {
    name: 'Fogão', icon: '🍳', cat: 'cozinha', price: 250, w: 1, d: 1, build: true,
    desc: 'Cozinhe uma refeição completa.',
    slots: [{ x: 0.5, z: 1.5, yaw: NORTH, pose: 'cook' }],
    actions: ['cook'],
  },
  kitchenCounter: {
    name: 'Balcão', icon: '🗄️', cat: 'cozinha', price: 120, w: 2, d: 1, build: true,
    desc: 'Móvel de cozinha.',
    slots: [], actions: [],
  },
  diningTable: {
    name: 'Mesa com cadeiras', icon: '🍽️', cat: 'cozinha', price: 300, w: 2, d: 2, build: true,
    desc: 'Sente-se para comer ou conversar.',
    slots: [
      { x: 0.3, z: 1.0, yaw: EAST, pose: 'sit' },
      { x: 1.7, z: 1.0, yaw: WEST, pose: 'sit' },
    ],
    actions: ['eat', 'sit'],
    seats: true,
  },

  // ───────────── Banheiro
  toilet: {
    name: 'Vaso sanitário', icon: '🚽', cat: 'banheiro', price: 180, w: 1, d: 1, build: true,
    desc: 'Resolve a vontade de ir ao banheiro.',
    slots: [{ x: 0.5, z: 0.55, yaw: SOUTH, pose: 'toilet' }],
    actions: ['useToilet'],
  },
  shower: {
    name: 'Chuveiro', icon: '🚿', cat: 'banheiro', price: 320, w: 1, d: 1, build: true,
    desc: 'Tome um banho.',
    slots: [{ x: 0.5, z: 0.5, yaw: SOUTH, pose: 'shower' }],
    actions: ['shower'],
  },
  bathtub: {
    name: 'Banheira', icon: '🛁', cat: 'banheiro', price: 520, w: 2, d: 1, build: true,
    desc: 'Tome um banho de banheira relaxante.',
    slots: [{ x: 1.0, z: 0.5, yaw: EAST, pose: 'bathe' }],
    actions: ['bath'],
  },
  sink: {
    name: 'Pia', icon: '🚰', cat: 'banheiro', price: 150, w: 1, d: 1, build: true,
    desc: 'Lave as mãos.',
    slots: [{ x: 0.5, z: 1.5, yaw: NORTH, pose: 'use' }],
    actions: ['washHands'],
  },

  // ───────────── Sala
  sofa: {
    name: 'Sofá', icon: '🛋️', cat: 'sala', price: 350, w: 3, d: 1, build: true,
    desc: 'Confortável para ver TV.',
    slots: [
      { x: 0.5, z: 0.5, yaw: SOUTH, pose: 'sit' },
      { x: 1.5, z: 0.5, yaw: SOUTH, pose: 'sit' },
      { x: 2.5, z: 0.5, yaw: SOUTH, pose: 'sit' },
    ],
    actions: ['sit', 'watchTV'],
    seats: true,
  },
  armchair: {
    name: 'Poltrona', icon: '💺', cat: 'sala', price: 180, w: 1, d: 1, build: true,
    desc: 'Poltrona macia.',
    slots: [{ x: 0.5, z: 0.5, yaw: SOUTH, pose: 'sit' }],
    actions: ['sit', 'watchTV'],
    seats: true,
  },
  coffeeTable: {
    name: 'Mesa de centro', icon: '🪵', cat: 'sala', price: 140, w: 2, d: 1, build: true,
    desc: 'Mesa de centro decorativa.',
    slots: [], actions: [],
  },
  chair: {
    name: 'Cadeira', icon: '🪑', cat: 'sala', price: 60, w: 1, d: 1, build: true,
    desc: 'Cadeira simples.',
    slots: [{ x: 0.5, z: 0.5, yaw: SOUTH, pose: 'sit' }],
    actions: ['sit', 'watchTV'],
    seats: true,
  },
  tv: {
    name: 'TV', icon: '📺', cat: 'sala', price: 500, w: 2, d: 1, build: true,
    desc: 'Assista TV de um assento próximo.',
    slots: [{ x: 1.5, z: 2.5, yaw: NORTH, pose: 'stand' }],
    actions: ['watchTV', 'toggleTV'],
  },
  bookshelf: {
    name: 'Estante', icon: '📚', cat: 'sala', price: 220, w: 2, d: 1, build: true,
    desc: 'Leia um livro.',
    slots: [{ x: 1.0, z: 1.5, yaw: NORTH, pose: 'read' }],
    actions: ['read'],
  },

  // ───────────── Escritório
  desk: {
    name: 'Mesa com computador', icon: '💻', cat: 'escritorio', price: 600, w: 2, d: 2, build: true,
    desc: 'Trabalhe em casa ou jogue.',
    slots: [{ x: 0.5, z: 1.5, yaw: NORTH, pose: 'work' }],
    actions: ['workHome', 'playGames'],
    seats: true,
  },
  easel: {
    name: 'Cavalete', icon: '🎨', cat: 'escritorio', price: 200, w: 1, d: 1, build: true,
    desc: 'Pinte e ganhe dinheiro com a arte.',
    slots: [{ x: 0.5, z: 1.5, yaw: NORTH, pose: 'paint' }],
    actions: ['paint'],
  },

  // ───────────── Lazer
  musicStool: {
    name: 'Banquinho de músico', icon: '🎸', cat: 'lazer', price: 150, w: 1, d: 1, build: true,
    desc: 'Toque violão e anime o bairro.',
    slots: [{ x: 0.5, z: 0.5, yaw: SOUTH, pose: 'play' }],
    actions: ['playGuitar'],
    seats: true,
  },
  dumbbells: {
    name: 'Halteres', icon: '🏋️', cat: 'lazer', price: 180, w: 1, d: 1, build: true,
    desc: 'Malhe e ganhe fitness.',
    slots: [{ x: 0.5, z: 1.5, yaw: NORTH, pose: 'lift' }],
    actions: ['workout'],
  },
  treadmill: {
    name: 'Esteira', icon: '🏃', cat: 'lazer', price: 700, w: 1, d: 2, build: true,
    desc: 'Corrida na esteira.',
    slots: [{ x: 0.5, z: 1.0, yaw: SOUTH, pose: 'run' }],
    actions: ['workout'],
  },
  bike: {
    name: 'Bicicleta ergométrica', icon: '🚴', cat: 'lazer', price: 450, w: 1, d: 2, build: true,
    desc: 'Pedale.',
    slots: [{ x: 0.5, z: 0.9, yaw: SOUTH, pose: 'bike' }],
    actions: ['workout'],
  },
  chessTable: {
    name: 'Mesa de xadrez', icon: '♟️', cat: 'lazer', price: 300, w: 2, d: 2, build: true,
    desc: 'Jogue xadrez e treine lógica.',
    slots: [
      { x: 0.3, z: 1.0, yaw: EAST, pose: 'sit' },
      { x: 1.7, z: 1.0, yaw: WEST, pose: 'sit' },
    ],
    actions: ['chess'],
    seats: true,
  },
  bench: {
    name: 'Banco de praça', icon: '🪑', cat: 'lazer', price: 140, w: 2, d: 1, build: true,
    desc: 'Sente-se e veja o movimento.',
    slots: [
      { x: 0.5, z: 0.5, yaw: SOUTH, pose: 'sit' },
      { x: 1.5, z: 0.5, yaw: SOUTH, pose: 'sit' },
    ],
    actions: ['sit', 'peopleWatch'],
    seats: true,
  },
  fountain: {
    name: 'Fonte', icon: '⛲', cat: 'lazer', price: 900, w: 2, d: 2, build: true,
    desc: 'Peça um desejo.',
    slots: [
      { x: 1.0, z: 2.5, yaw: NORTH, pose: 'use' },
      { x: 1.0, z: -0.5, yaw: SOUTH, pose: 'use' },
      { x: 2.5, z: 1.0, yaw: WEST, pose: 'use' },
      { x: -0.5, z: 1.0, yaw: EAST, pose: 'use' },
    ],
    actions: ['wish'],
  },

  // ───────────── Decoração
  plant: {
    name: 'Planta', icon: '🪴', cat: 'decoracao', price: 40, w: 1, d: 1, build: true,
    desc: 'Conversar com ela ajuda um pouco.',
    slots: [{ x: 0.5, z: 1.5, yaw: NORTH, pose: 'talk' }],
    actions: ['talkPlant'],
  },
  lamp: {
    name: 'Luminária', icon: '💡', cat: 'decoracao', price: 90, w: 1, d: 1, build: true,
    desc: 'Ilumina a casa à noite.',
    slots: [], actions: [],
  },
  rug: {
    name: 'Tapete', icon: '🟦', cat: 'decoracao', price: 80, w: 2, d: 2, build: true, walk: true,
    desc: 'Tapete decorativo (não bloqueia a passagem).',
    slots: [], actions: [],
  },
  flowerbed: {
    name: 'Canteiro', icon: '🌷', cat: 'decoracao', price: 50, w: 1, d: 1, build: true,
    desc: 'Flores perfumadas.',
    slots: [{ x: 0.5, z: 1.5, yaw: NORTH, pose: 'use' }],
    actions: ['smellFlowers'],
  },
  tree: {
    name: 'Árvore', icon: '🌳', cat: 'decoracao', price: 120, w: 1, d: 1, build: true,
    desc: 'Dá sombra e abraços.',
    slots: [
      { x: 0.5, z: 1.5, yaw: NORTH, pose: 'hug' },
      { x: 1.5, z: 0.5, yaw: WEST, pose: 'hug' },
      { x: 0.5, z: -0.5, yaw: SOUTH, pose: 'hug' },
      { x: -0.5, z: 0.5, yaw: EAST, pose: 'hug' },
    ],
    actions: ['hugTree'],
  },

  // ───────────── Objetos públicos (não compráveis)
  cafeCounter: {
    name: 'Balcão', icon: '☕', cat: 'publico', price: 0, w: 2, d: 1, build: false,
    slots: [{ x: 1.0, z: 1.5, yaw: NORTH, pose: 'use' }],
    actions: ['coffee', 'cake'],
  },
  coffeeMachine: {
    name: 'Cafeteira', icon: '☕', cat: 'publico', price: 0, w: 1, d: 1, build: false,
    slots: [], actions: [],
  },
  vending: {
    name: 'Máquina de refrigerante', icon: '🥤', cat: 'publico', price: 0, w: 1, d: 1, build: false,
    slots: [{ x: 0.5, z: 1.5, yaw: NORTH, pose: 'use' }],
    actions: ['buySoda'],
  },
  shelf: {
    name: 'Prateleira', icon: '🛍️', cat: 'publico', price: 0, w: 2, d: 1, build: false,
    slots: [{ x: 1.0, z: 1.5, yaw: NORTH, pose: 'use' }],
    actions: ['browse'],
  },
  streetLamp: {
    name: 'Poste', icon: '🏮', cat: 'publico', price: 0, w: 1, d: 1, build: false,
    slots: [], actions: [],
  },
  cashRegister: {
    name: 'Caixa registradora', icon: '🧾', cat: 'publico', price: 0, w: 2, d: 1, build: false,
    slots: [
      { x: 1.0, z: -0.5, yaw: SOUTH, pose: 'cashier' },
      { x: 1.0, z: 1.5, yaw: NORTH, pose: 'use' },
    ],
    actions: ['work', 'browse'],
  },
  workbench: {
    name: 'Bancada de trabalho', icon: '🔧', cat: 'publico', price: 0, w: 2, d: 1, build: false,
    slots: [{ x: 1.0, z: 1.5, yaw: NORTH, pose: 'craft' }],
    actions: ['work'],
  },
  hospitalBed: {
    name: 'Leito', icon: '🛌', cat: 'publico', price: 0, w: 1, d: 2, build: false,
    slots: [{ x: 0.5, z: 1.15, yaw: SOUTH, pose: 'sleep' }],
    actions: ['rest'],
  },
  blackboard: {
    name: 'Quadro-negro', icon: '🧑‍🏫', cat: 'publico', price: 0, w: 2, d: 1, build: false,
    slots: [{ x: 1.0, z: 1.5, yaw: NORTH, pose: 'teach' }],
    actions: ['work'],
  },
  schoolDesk: {
    name: 'Carteira escolar', icon: '✏️', cat: 'publico', price: 0, w: 1, d: 1, build: false,
    slots: [{ x: 0.5, z: 0.3, yaw: SOUTH, pose: 'study' }],
    actions: ['study'],
  },
  theaterSeat: {
    name: 'Poltrona de cinema', icon: '🎬', cat: 'publico', price: 0, w: 1, d: 1, build: false,
    slots: [{ x: 0.5, z: 0.5, yaw: SOUTH, pose: 'movie' }],
    actions: ['watchMovie'],
  },
  cinemaScreen: {
    name: 'Tela de cinema', icon: '🎞️', cat: 'publico', price: 0, w: 4, d: 1, build: false,
    slots: [], actions: [],
  },
  barberChair: {
    name: 'Cadeira de barbeiro', icon: '💈', cat: 'publico', price: 0, w: 1, d: 1, build: false,
    slots: [{ x: 0.5, z: 0.5, yaw: SOUTH, pose: 'barber' }],
    actions: ['haircut'],
  },
  chimney: {
    name: 'Chaminé', icon: '🏭', cat: 'publico', price: 0, w: 1, d: 1, build: false,
    slots: [], actions: [],
  },
};

// ─────────────────────────────────────────────────────────────
// Funções de transformação item → mundo

/** Tamanho da pegada (em células) do item já rotacionado. */
export function footprint(item) {
  const def = CATALOG[item.type];
  const sw = item.rot % 2 === 0 ? def.w : def.d;
  const sd = item.rot % 2 === 0 ? def.d : def.w;
  return { x: item.x, z: item.z, w: sw, h: sd };
}

/** Centro do item no mundo. */
export function itemCenter(item) {
  const f = footprint(item);
  return { x: f.x + f.w / 2, z: f.z + f.h / 2 };
}

/** Converte um ponto local (lx, lz) do item para coordenadas do mundo. */
export function localToWorld(item, lx, lz) {
  const def = CATALOG[item.type];
  const cx = def.w / 2, cz = def.d / 2;
  const yaw = item.rot * (PI / 2);
  const dx = lx - cx, dz = lz - cz;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  // centro da pegada já rotacionada (itens não quadrados mudam de tamanho em rotações ímpares)
  const sw = item.rot % 2 === 0 ? def.w : def.d;
  const sd = item.rot % 2 === 0 ? def.d : def.w;
  return {
    x: item.x + sw / 2 + dx * c + dz * s,
    z: item.z + sd / 2 - dx * s + dz * c,
  };
}

/** Lista de slots do item em coordenadas do mundo. */
export function worldSlots(item) {
  const def = CATALOG[item.type];
  const yaw = item.rot * (PI / 2);
  return def.slots.map((s, i) => {
    const p = localToWorld(item, s.x, s.z);
    return { index: i, x: p.x, z: p.z, yaw: yaw + s.yaw, pose: s.pose };
  });
}

/** Células ocupadas pelo item. */
export function itemCells(item) {
  const f = footprint(item);
  const out = [];
  for (let z = f.z; z < f.z + f.h; z++) for (let x = f.x; x < f.x + f.w; x++) out.push([x, z]);
  return out;
}

/** Cota de venda (80% do preço). */
export function sellPrice(type) {
  return Math.floor((CATALOG[type].price || 0) * 0.8);
}
