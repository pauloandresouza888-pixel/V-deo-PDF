// Modelos 3D low-poly dos móveis e objetos do bairro.
// Cada modelo é centrado na origem da sua pegada (x ∈ [-w/2, w/2], z ∈ [-d/2, d/2]) e a frente aponta para +Z.

import * as THREE from 'three';

const mats = new Map();
export function mat(color, opts) {
  const key = color + (opts ? JSON.stringify(opts) : '');
  let m = mats.get(key);
  if (!m) { m = new THREE.MeshLambertMaterial({ color, ...opts }); mats.set(key, m); }
  return m;
}

// Materiais que acendem à noite
export const night = { mats: [], halos: [] };
// Brilho suave (gradiente radial) usado em lâmpadas e postes à noite.
function haloTexture() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const c = cv.getContext('2d');
  const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.18, 'rgba(255,255,255,0.62)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.16)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g; c.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
let _haloTex = null;
export const haloMat = new THREE.SpriteMaterial({
  color: 0xffe6a0, map: null, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
});
export const poolMat = new THREE.MeshBasicMaterial({
  color: 0xffdf9a, map: null, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
});
night.halos.push(haloMat, poolMat);
/** Brilho que sempre encara a câmera. */
export function halo(size) {
  if (!_haloTex) { _haloTex = haloTexture(); haloMat.map = _haloTex; poolMat.map = _haloTex; }
  const s = new THREE.Sprite(haloMat);
  s.scale.set(size, size, 1);
  s.renderOrder = 5;
  return s;
}
/** Mancha de luz no chão. */
export function lightPool(radius) {
  if (!_haloTex) { _haloTex = haloTexture(); haloMat.map = _haloTex; poolMat.map = _haloTex; }
  const m = new THREE.Mesh(new THREE.CircleGeometry(radius, 20), poolMat);
  m.rotation.x = -Math.PI / 2;
  m.renderOrder = 4;
  return m;
}
export function glowMat(color, day, nightI, opts = {}) {
  const m = new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: day, ...opts });
  night.mats.push({ m, day, night: nightI });
  return m;
}
export function applyNight(n) {
  for (const e of night.mats) e.m.emissiveIntensity = e.day + (e.night - e.day) * n;
  haloMat.opacity = 0.85 * n;
  poolMat.opacity = 0.34 * n;
}

function lcg(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function add(g, geo, m, x, y, z, cast = true) {
  const mesh = new THREE.Mesh(geo, m);
  mesh.position.set(x, y, z);
  mesh.castShadow = cast;
  mesh.receiveShadow = true;
  g.add(mesh);
  return mesh;
}
const box = (g, w, h, d, c, x = 0, y = 0, z = 0, m) => add(g, new THREE.BoxGeometry(w, h, d), m || mat(c), x, y, z);
const cyl = (g, rt, rb, h, c, x = 0, y = 0, z = 0, seg = 12, m) => add(g, new THREE.CylinderGeometry(rt, rb, h, seg), m || mat(c), x, y, z);
const sph = (g, r, c, x = 0, y = 0, z = 0, m) => add(g, new THREE.SphereGeometry(r, 12, 9), m || mat(c), x, y, z);
const ico = (g, r, c, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => {
  const mesh = add(g, new THREE.IcosahedronGeometry(r, 0), mat(c, { flatShading: true }), x, y, z);
  mesh.scale.set(sx, sy, sz);
  return mesh;
};

const BOOKS = [0xe63946, 0xf4a261, 0x2a9d8f, 0x457b9d, 0xe9c46a, 0x8b5cf6, 0xf78fb3, 0x6b705c, 0x264653];
const PRODUCTS = [0xef476f, 0xffd166, 0x06d6a0, 0x118ab2, 0x9b5de5, 0xf15bb5, 0xf3722c, 0x4cc9f0];
const FLOWERS = [0xff6b9d, 0xffd23f, 0xff4d4d, 0xffffff, 0xb388ff, 0xff9f1c];

const WOOD = 0xb07d4f, WOOD_D = 0x8d6e63, WOOD_L = 0xd2a679, METAL = 0x9aa5ad, DARK = 0x2d3748, WHITE = 0xfafafa;
const glass = () => mat(0xbfe9ff, { transparent: true, opacity: 0.35 });
const water = () => mat(0x5cc8f5, { transparent: true, opacity: 0.85, emissive: 0x2a9fd6, emissiveIntensity: 0.25 });

function chair(g, x, z, yaw, color = WOOD, office = false) {
  const c = new THREE.Group();
  c.position.set(x, 0, z);
  c.rotation.y = yaw;
  box(c, 0.42, 0.05, 0.42, color, 0, 0.45, 0);
  box(c, 0.42, office ? 0.58 : 0.5, 0.05, color, 0, office ? 0.78 : 0.74, -0.2);
  if (office) {
    cyl(c, 0.03, 0.03, 0.36, DARK, 0, 0.24, 0, 8);
    cyl(c, 0.24, 0.24, 0.04, 0x1a202c, 0, 0.05, 0, 10);
  } else {
    for (const [lx, lz] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]]) box(c, 0.04, 0.44, 0.04, WOOD_D, lx, 0.22, lz);
  }
  g.add(c);
}

const BUILDERS = {
  bed(g, v) {
    const accent = [0x5b8fb9, 0xd97b66, 0x6a994e, 0x8e7cc3, 0xe09f3e, 0x4a9d8f, 0xc96f7a, 0x7a7a7a][v % 8];
    box(g, 1.5, 0.3, 2.3, WOOD, 0, 0.15, 0);
    box(g, 1.4, 0.2, 2.15, WHITE, 0, 0.4, 0.02);
    box(g, 1.44, 0.1, 1.35, accent, 0, 0.53, 0.42);
    box(g, 1.44, 0.06, 0.25, 0xffffff, 0, 0.56, -0.2);
    box(g, 0.9, 0.14, 0.42, 0xffffff, 0, 0.57, -0.8);
    box(g, 1.56, 0.95, 0.12, WOOD_D, 0, 0.47, -1.15);
  },

  fridge(g) {
    box(g, 0.72, 1.75, 0.66, 0xf3f6f8, 0, 0.875, -0.05);
    box(g, 0.73, 0.02, 0.67, 0xc9d1d6, 0, 1.2, -0.05);
    box(g, 0.04, 0.3, 0.04, METAL, -0.27, 1.45, 0.3);
    box(g, 0.04, 0.4, 0.04, METAL, -0.27, 0.9, 0.3);
    box(g, 0.1, 0.1, 0.01, 0xef476f, 0.1, 1.5, 0.285);
    box(g, 0.1, 0.14, 0.01, 0xffd166, 0.2, 0.8, 0.285);
    box(g, 0.08, 0.08, 0.01, 0x06d6a0, -0.02, 1.38, 0.285);
  },

  stove(g) {
    box(g, 0.76, 0.86, 0.66, 0xf7f7f7, 0, 0.43, -0.04);
    box(g, 0.5, 0.34, 0.02, 0x33373d, 0, 0.38, 0.3);
    box(g, 0.5, 0.03, 0.03, METAL, 0, 0.62, 0.31);
    box(g, 0.76, 0.03, 0.66, 0x2d3136, 0, 0.875, -0.04);
    for (const [bx, bz] of [[-0.19, -0.19], [0.19, -0.19], [-0.19, 0.11], [0.19, 0.11]]) cyl(g, 0.09, 0.09, 0.012, 0x555b63, bx, 0.895, bz, 12);
    cyl(g, 0.13, 0.11, 0.14, 0xe63946, 0.19, 0.97, -0.19, 12);
    box(g, 0.2, 0.025, 0.04, 0x2d3136, 0.36, 1.0, -0.19);
    box(g, 0.76, 0.18, 0.05, 0xe8e8e8, 0, 0.96, -0.34);
  },

  kitchenCounter(g) {
    box(g, 1.9, 0.84, 0.6, 0xf0e6d2, 0, 0.42, -0.05);
    box(g, 0.9, 0.6, 0.02, 0xe2d5bd, -0.47, 0.42, 0.26);
    box(g, 0.9, 0.6, 0.02, 0xe2d5bd, 0.47, 0.42, 0.26);
    box(g, 0.03, 0.1, 0.03, METAL, -0.08, 0.5, 0.28);
    box(g, 0.03, 0.1, 0.03, METAL, 0.08, 0.5, 0.28);
    box(g, 1.96, 0.06, 0.68, WOOD_D, 0, 0.87, -0.03);
    cyl(g, 0.13, 0.13, 0.015, WHITE, -0.5, 0.91, 0);
    cyl(g, 0.045, 0.035, 0.09, 0x4cc9f0, -0.15, 0.945, -0.1, 10);
    cyl(g, 0.14, 0.08, 0.08, 0xf4a261, 0.55, 0.94, 0, 12);
    sph(g, 0.06, 0xe63946, 0.5, 0.99, 0.02);
    sph(g, 0.06, 0x9bc53d, 0.6, 0.99, -0.03);
  },

  diningTable(g, v) {
    cyl(g, 0.46, 0.46, 0.05, WOOD, 0, 0.73, 0, 20);
    cyl(g, 0.05, 0.05, 0.7, WOOD_D, 0, 0.36, 0, 8);
    cyl(g, 0.24, 0.26, 0.04, WOOD_D, 0, 0.02, 0, 14);
    cyl(g, 0.04, 0.05, 0.14, 0x7dd3fc, 0, 0.83, 0, 8);
    sph(g, 0.07, FLOWERS[v % FLOWERS.length], 0, 0.94, 0);
    cyl(g, 0.11, 0.11, 0.012, WHITE, -0.26, 0.765, 0, 12);
    cyl(g, 0.11, 0.11, 0.012, WHITE, 0.26, 0.765, 0, 12);
    chair(g, -0.72, 0, Math.PI / 2, WOOD_L);
    chair(g, 0.72, 0, -Math.PI / 2, WOOD_L);
  },

  toilet(g) {
    box(g, 0.38, 0.38, 0.5, WHITE, 0, 0.19, 0.02);
    cyl(g, 0.21, 0.16, 0.1, WHITE, 0, 0.4, 0.06, 14);
    cyl(g, 0.22, 0.22, 0.03, 0xeeeeee, 0, 0.46, 0.06, 14);
    box(g, 0.44, 0.42, 0.18, WHITE, 0, 0.62, -0.28);
    box(g, 0.46, 0.03, 0.2, 0xe9e9e9, 0, 0.84, -0.28);
    box(g, 0.06, 0.02, 0.03, METAL, 0, 0.86, -0.28);
  },

  shower(g) {
    box(g, 0.92, 0.08, 0.92, 0xf2f6f8, 0, 0.04, 0);
    box(g, 0.9, 1.9, 0.03, 0, 0, -0.44, glass()).castShadow = false;
    box(g, 0.03, 1.9, 0.9, 0, -0.44, 1.0, 0, glass()).castShadow = false;
    box(g, 0.03, 1.9, 0.9, 0, 0.44, 1.0, 0, glass()).castShadow = false;
    cyl(g, 0.02, 0.02, 1.7, 0xb0b8bf, -0.3, 0.95, -0.38, 8);
    box(g, 0.03, 0.03, 0.3, 0xb0b8bf, -0.3, 1.8, -0.24);
    cyl(g, 0.1, 0.1, 0.03, 0xb0b8bf, -0.3, 1.77, -0.1, 12);
    box(g, 0.92, 0.03, 0.03, 0xdfe6ea, 0, 1.96, -0.44);
  },

  sink(g) {
    box(g, 0.7, 0.78, 0.46, 0xe8eef2, 0, 0.39, -0.1);
    box(g, 0.6, 0.5, 0.02, 0xd5dfe6, 0, 0.36, 0.14);
    box(g, 0.5, 0.06, 0.32, 0xffffff, 0, 0.81, -0.08);
    box(g, 0.04, 0.16, 0.04, 0xb0b8bf, 0, 0.9, -0.28);
    box(g, 0.04, 0.04, 0.14, 0xb0b8bf, 0, 0.96, -0.22);
    box(g, 0.5, 0.6, 0.03, 0xa8d8f0, 0, 1.4, -0.33);
    cyl(g, 0.035, 0.03, 0.1, 0xf78fb3, 0.26, 0.89, -0.14, 8);
  },

  sofa(g, v) {
    const color = [0x5b8fb9, 0xd97b66, 0x6a994e, 0x8e7cc3, 0xe09f3e, 0x4a9d8f, 0xc96f7a, 0x7a7a7a][v % 8];
    const light = new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.25).getHex();
    const dark = new THREE.Color(color).multiplyScalar(0.8).getHex();
    box(g, 2.6, 0.36, 0.82, color, 0, 0.24, 0.02);
    box(g, 2.6, 0.6, 0.2, color, 0, 0.6, -0.33);
    box(g, 0.2, 0.52, 0.82, dark, -1.3, 0.42, 0.02);
    box(g, 0.2, 0.52, 0.82, dark, 1.3, 0.42, 0.02);
    for (const cx of [-0.8, 0, 0.8]) box(g, 0.72, 0.12, 0.56, light, cx, 0.47, 0.1);
    for (const [lx, lz] of [[-1.2, -0.3], [1.2, -0.3], [-1.2, 0.35], [1.2, 0.35]]) box(g, 0.08, 0.08, 0.08, 0x4a3b2f, lx, 0.04, lz);
  },

  armchair(g, v) {
    const color = [0xe09f3e, 0x5b8fb9, 0xc96f7a, 0x6a994e][v % 4];
    const light = new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.25).getHex();
    box(g, 0.84, 0.36, 0.8, color, 0, 0.24, 0.02);
    box(g, 0.84, 0.6, 0.2, color, 0, 0.6, -0.32);
    box(g, 0.16, 0.5, 0.8, color, -0.4, 0.42, 0.02);
    box(g, 0.16, 0.5, 0.8, color, 0.4, 0.42, 0.02);
    box(g, 0.6, 0.12, 0.56, light, 0, 0.47, 0.1);
  },

  chair(g, v) {
    chair(g, 0, 0, 0, [WOOD_L, 0xe9c46a, 0x7fb7be, 0xf4a261][v % 4]);
  },

  tv(g) {
    box(g, 1.5, 0.42, 0.42, WOOD_D, 0, 0.21, -0.08);
    box(g, 0.4, 0.04, 0.3, 0x33373d, 0, 0.44, -0.08);
    box(g, 0.12, 0.14, 0.06, 0x33373d, 0, 0.5, -0.08);
    box(g, 1.56, 0.9, 0.07, 0x1e2227, 0, 1.0, -0.08);
    const screenMat = new THREE.MeshLambertMaterial({ color: 0x101418, emissive: 0x66b3ff, emissiveIntensity: 0 });
    const screen = box(g, 1.46, 0.8, 0.02, 0, 0, 1.0, -0.04, screenMat);
    screen.castShadow = false;
    g.userData.screen = screen;
    g.userData.screenMat = screenMat;
  },

  bookshelf(g, v) {
    const rnd = lcg(v + 11);
    box(g, 1.7, 1.8, 0.04, WOOD_D, 0, 0.9, -0.27);
    box(g, 0.06, 1.8, 0.36, WOOD, -0.82, 0.9, -0.1);
    box(g, 0.06, 1.8, 0.36, WOOD, 0.82, 0.9, -0.1);
    for (const y of [0.05, 0.48, 0.91, 1.34, 1.77]) box(g, 1.64, 0.05, 0.36, WOOD, 0, y, -0.1);
    for (const y of [0.075, 0.505, 0.935, 1.365]) {
      let x = -0.76;
      while (x < 0.7) {
        const w = 0.06 + rnd() * 0.06, h = 0.26 + rnd() * 0.1;
        if (rnd() < 0.12) { x += 0.12; continue; }
        box(g, w, h, 0.22, BOOKS[Math.floor(rnd() * BOOKS.length)], x + w / 2, y + h / 2, -0.06);
        x += w + 0.008;
      }
    }
  },

  desk(g, v) {
    box(g, 1.8, 0.06, 0.8, WOOD_L, 0, 0.74, -0.55);
    box(g, 0.06, 0.72, 0.74, WOOD_D, -0.86, 0.36, -0.55);
    box(g, 0.06, 0.72, 0.74, WOOD_D, 0.86, 0.36, -0.55);
    box(g, 1.7, 0.4, 0.04, WOOD_D, 0, 0.5, -0.9);
    box(g, 0.62, 0.4, 0.05, 0x1e2227, -0.3, 1.08, -0.72);
    box(g, 0.56, 0.34, 0.02, 0, -0.3, 1.08, -0.69, glowMat(0x7dd3fc, 0.35, 0.9)).castShadow = false;
    box(g, 0.06, 0.14, 0.06, 0x33373d, -0.3, 0.83, -0.72);
    box(g, 0.24, 0.02, 0.16, 0x33373d, -0.3, 0.78, -0.7);
    box(g, 0.44, 0.02, 0.14, 0x2d3136, -0.3, 0.785, -0.42);
    box(g, 0.07, 0.02, 0.1, 0x2d3136, 0.05, 0.785, -0.42);
    cyl(g, 0.04, 0.035, 0.09, WHITE, 0.5, 0.82, -0.7, 10);
    box(g, 0.16, 0.02, 0.22, 0xfef3c7, 0.55, 0.78, -0.4);
    box(g, 0.5, 0.6, 0.55, WOOD_D, 0.55, 0.3, 0.5);
    box(g, 0.42, 0.16, 0.02, WOOD, 0.55, 0.46, 0.78);
    box(g, 0.42, 0.16, 0.02, WOOD, 0.55, 0.24, 0.78);
    chair(g, -0.5, 0.5, Math.PI, [0x3d6fb6, 0x2a9d8f, 0xe4572e, 0x8e7cc3][v % 4], true);
  },

  easel(g, v) {
    const rnd = lcg(v + 5);
    box(g, 0.04, 1.5, 0.04, WOOD, -0.25, 0.75, -0.05);
    box(g, 0.04, 1.5, 0.04, WOOD, 0.25, 0.75, -0.05);
    const leg = box(g, 0.04, 1.45, 0.04, WOOD, 0, 0.7, -0.28);
    leg.rotation.x = 0.22;
    box(g, 0.66, 0.04, 0.1, WOOD_D, 0, 0.68, 0.06);
    box(g, 0.62, 0.72, 0.04, 0xffffff, 0, 1.06, 0.02);
    for (let i = 0; i < 9; i++) {
      box(g, 0.1 + rnd() * 0.14, 0.08 + rnd() * 0.14, 0.01, FLOWERS[Math.floor(rnd() * FLOWERS.length)], -0.2 + rnd() * 0.4, 0.8 + rnd() * 0.5, 0.045);
    }
  },

  musicStool(g) {
    cyl(g, 0.2, 0.2, 0.06, WOOD, 0, 0.45, 0, 14);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      cyl(g, 0.025, 0.03, 0.42, WOOD_D, Math.cos(a) * 0.14, 0.21, Math.sin(a) * 0.14, 6);
    }
  },

  dumbbells(g) {
    box(g, 0.9, 0.02, 0.9, 0x4a5568, 0, 0.01, 0);
    box(g, 0.6, 0.5, 0.3, 0x2d3748, 0, 0.25, -0.25);
    for (const dx of [-0.14, 0.14]) {
      const bar = cyl(g, 0.02, 0.02, 0.3, METAL, dx, 0.55, -0.25, 8);
      bar.rotation.z = Math.PI / 2;
      for (const e of [-0.13, 0.13]) {
        const w = cyl(g, 0.07, 0.07, 0.05, 0x1a202c, dx + e, 0.55, -0.25, 10);
        w.rotation.z = Math.PI / 2;
      }
    }
    cyl(g, 0.04, 0.04, 0.2, 0x38bdf8, 0.32, 0.12, 0.28, 8);
  },

  treadmill(g) {
    box(g, 0.8, 0.14, 1.8, 0x2d3748, 0, 0.07, 0);
    box(g, 0.6, 0.02, 1.5, 0x1a202c, 0, 0.15, -0.1);
    box(g, 0.06, 1.1, 0.06, 0x718096, -0.34, 0.7, 0.75);
    box(g, 0.06, 1.1, 0.06, 0x718096, 0.34, 0.7, 0.75);
    box(g, 0.76, 0.3, 0.1, 0x1a202c, 0, 1.25, 0.78);
    box(g, 0.4, 0.16, 0.02, 0, 0, 1.27, 0.72, glowMat(0x38bdf8, 0.5, 1.0)).castShadow = false;
    box(g, 0.05, 0.05, 0.5, 0x718096, -0.34, 0.95, 0.5);
    box(g, 0.05, 0.05, 0.5, 0x718096, 0.34, 0.95, 0.5);
  },

  bike(g) {
    box(g, 0.5, 0.06, 1.5, 0x2d3748, 0, 0.03, 0);
    const wheel = cyl(g, 0.26, 0.26, 0.08, 0x4a5568, 0, 0.36, 0.45, 16);
    wheel.rotation.z = Math.PI / 2;
    box(g, 0.05, 0.5, 0.05, 0x718096, 0, 0.32, -0.32);
    box(g, 0.22, 0.06, 0.3, 0x1a202c, 0, 0.58, -0.32);
    box(g, 0.05, 0.95, 0.05, 0x718096, 0, 0.55, 0.62);
    box(g, 0.5, 0.04, 0.04, 0x1a202c, 0, 1.03, 0.62);
    box(g, 0.05, 0.05, 0.9, 0xe4572e, 0, 0.2, 0.15);
    box(g, 0.12, 0.03, 0.08, 0x1a202c, -0.14, 0.2, 0.1);
    box(g, 0.12, 0.03, 0.08, 0x1a202c, 0.14, 0.2, 0.2);
  },

  chessTable(g) {
    box(g, 0.8, 0.06, 0.8, 0x6b4f3a, 0, 0.72, 0);
    for (const [lx, lz] of [[-0.34, -0.34], [0.34, -0.34], [-0.34, 0.34], [0.34, 0.34]]) box(g, 0.06, 0.7, 0.06, 0x5a4230, lx, 0.35, lz);
    const cv = document.createElement('canvas');
    cv.width = cv.height = 64;
    const c = cv.getContext('2d');
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
      c.fillStyle = (i + j) % 2 ? 0x6b4f3a : 0xf0d9b5;
      c.fillRect(i * 8, j * 8, 8, 8);
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.NearestFilter;
    const board = add(g, new THREE.PlaneGeometry(0.56, 0.56), new THREE.MeshLambertMaterial({ map: tex }), 0, 0.752, 0, false);
    board.rotation.x = -Math.PI / 2;
    const pieces = [[-0.21, -0.21, 0xffffff], [-0.07, -0.14, 0xffffff], [0.07, -0.21, 0xffffff], [0.21, 0.21, 0x222222], [0.07, 0.14, 0x222222], [-0.07, 0.21, 0x222222], [0.21, -0.07, 0xffffff], [-0.21, 0.07, 0x222222]];
    for (const [px, pz, col] of pieces) {
      cyl(g, 0.022, 0.03, 0.07, col, px, 0.79, pz, 8);
      sph(g, 0.026, col, px, 0.835, pz);
    }
    chair(g, -0.72, 0, Math.PI / 2, 0x5a4230);
    chair(g, 0.72, 0, -Math.PI / 2, 0x5a4230);
  },

  bench(g) {
    box(g, 1.8, 0.05, 0.2, WOOD, 0, 0.45, -0.07);
    box(g, 1.8, 0.05, 0.2, WOOD, 0, 0.45, 0.15);
    box(g, 1.8, 0.16, 0.05, WOOD, 0, 0.66, -0.2);
    box(g, 1.8, 0.16, 0.05, WOOD, 0, 0.86, -0.22);
    box(g, 0.06, 0.45, 0.42, 0x4a5568, -0.75, 0.225, 0.03);
    box(g, 0.06, 0.45, 0.42, 0x4a5568, 0.75, 0.225, 0.03);
    box(g, 0.06, 0.55, 0.06, 0x4a5568, -0.75, 0.7, -0.22);
    box(g, 0.06, 0.55, 0.06, 0x4a5568, 0.75, 0.7, -0.22);
  },

  fountain(g) {
    const w = water();
    cyl(g, 0.95, 0.9, 0.42, 0xcfd6dc, 0, 0.21, 0, 22);
    cyl(g, 0.98, 0.98, 0.06, 0xe2e8ee, 0, 0.44, 0, 22);
    cyl(g, 0.86, 0.86, 0.02, 0, 0, 0.475, 0, 22, w).castShadow = false;
    cyl(g, 0.14, 0.18, 0.9, 0xcfd6dc, 0, 0.85, 0, 10);
    cyl(g, 0.42, 0.2, 0.16, 0xe2e8ee, 0, 1.3, 0, 16);
    cyl(g, 0.36, 0.36, 0.02, 0, 0, 1.385, 0, 16, w).castShadow = false;
    sph(g, 0.09, 0x9fd8ff, 0, 1.5, 0);
    g.userData.fountain = true;
  },

  plant(g, v) {
    cyl(g, 0.22, 0.16, 0.34, 0xc97b4a, 0, 0.17, 0, 10);
    cyl(g, 0.2, 0.2, 0.02, 0x5a3d28, 0, 0.345, 0, 10);
    cyl(g, 0.03, 0.03, 0.5, 0x3f7d3a, 0, 0.6, 0, 6);
    const greens = [0x4fae5a, 0x3f9a58, 0x5cbd66];
    ico(g, 0.3, greens[v % 3], 0, 1.0, 0);
    ico(g, 0.2, greens[(v + 1) % 3], 0.2, 0.72, 0.1);
    ico(g, 0.2, greens[(v + 2) % 3], -0.18, 0.78, -0.1);
    ico(g, 0.19, greens[v % 3], 0.05, 0.68, -0.2);
    ico(g, 0.19, greens[(v + 1) % 3], -0.1, 0.72, 0.2);
  },

  lamp(g) {
    cyl(g, 0.18, 0.2, 0.04, 0x4a5568, 0, 0.02, 0, 12);
    cyl(g, 0.025, 0.025, 1.3, 0x4a5568, 0, 0.67, 0, 8);
    cyl(g, 0.16, 0.24, 0.3, 0, 0, 1.45, 0, 14, glowMat(0xffe2a8, 0.15, 1.3)).castShadow = false;
    const h = halo(1.5); h.position.set(0, 1.45, 0); g.add(h);
  },

  rug(g, v) {
    const sets = [[0x2a9d8f, 0xf1faee], [0xe76f51, 0xfef3c7], [0x457b9d, 0xe0fbfc], [0x8e7cc3, 0xf3e8ff], [0xe9c46a, 0x264653]];
    const [a, b] = sets[v % sets.length];
    box(g, 1.8, 0.02, 1.8, a, 0, 0.04, 0).castShadow = false;
    box(g, 1.44, 0.022, 1.44, b, 0, 0.041, 0).castShadow = false;
    const d = box(g, 0.62, 0.024, 0.62, a, 0, 0.042, 0);
    d.rotation.y = Math.PI / 4;
    d.castShadow = false;
  },

  flowerbed(g, v) {
    const rnd = lcg(v + 3);
    box(g, 0.9, 0.16, 0.9, 0xa9825a, 0, 0.08, 0);
    box(g, 0.8, 0.04, 0.8, 0x5a3d28, 0, 0.17, 0);
    for (let i = 0; i < 9; i++) {
      const fx = -0.3 + rnd() * 0.6, fz = -0.3 + rnd() * 0.6, h = 0.16 + rnd() * 0.14;
      cyl(g, 0.012, 0.012, h, 0x3f9a58, fx, 0.19 + h / 2, fz, 5);
      ico(g, 0.065, FLOWERS[Math.floor(rnd() * FLOWERS.length)], fx, 0.2 + h, fz);
    }
  },

  tree(g, v) {
    const greens = [0x4fae5a, 0x5cbd66, 0x46a053];
    cyl(g, 0.14, 0.2, 1.3, 0x8a5a3c, 0, 0.65, 0, 7);
    ico(g, 0.95, greens[v % 3], 0, 2.0, 0, 1, 0.9, 1);
    ico(g, 0.6, greens[(v + 1) % 3], 0.5, 1.6, 0.2);
    ico(g, 0.6, greens[(v + 2) % 3], -0.45, 1.7, -0.25);
    ico(g, 0.55, greens[(v + 1) % 3], 0.05, 2.7, -0.05);
  },

  cafeCounter(g, v) {
    box(g, 1.96, 0.98, 0.62, 0x9b6b43, 0, 0.49, -0.05);
    box(g, 1.8, 0.7, 0.02, WOOD, 0, 0.5, 0.27);
    box(g, 2.0, 0.06, 0.7, 0xf3e9dc, 0, 1.01, -0.03);
    const side = v % 2 ? 1 : -1;
    box(g, 0.3, 0.22, 0.26, DARK, -0.6 * side, 1.15, -0.05);
    box(g, 0.24, 0.16, 0.02, 0, -0.6 * side, 1.3, 0.09, glowMat(0x4ade80, 0.4, 0.9)).castShadow = false;
    cyl(g, 0.16, 0.16, 0.02, WHITE, 0.45 * side, 1.06, 0, 14);
    cyl(g, 0.13, 0.13, 0.12, [0xf9a8d4, 0xfde68a, 0xbbf7d0][v % 3], 0.45 * side, 1.13, 0, 14);
    sph(g, 0.03, 0xe63946, 0.45 * side, 1.21, 0);
    cyl(g, 0.04, 0.03, 0.07, WHITE, 0, 1.075, -0.05, 8);
  },

  coffeeMachine(g) {
    box(g, 0.96, 0.9, 0.6, 0x9b6b43, 0, 0.45, -0.1);
    box(g, 1.0, 0.05, 0.66, 0xf3e9dc, 0, 0.925, -0.08);
    box(g, 0.5, 0.5, 0.4, DARK, -0.1, 1.2, -0.15);
    box(g, 0.06, 0.06, 0.02, 0, 0.05, 1.36, 0.06, glowMat(0x4ade80, 0.5, 1.0)).castShadow = false;
    box(g, 0.08, 0.08, 0.08, METAL, -0.1, 1.02, 0.02);
    for (let i = 0; i < 3; i++) cyl(g, 0.04, 0.03, 0.06, WHITE, 0.3, 0.98 + i * 0.05, 0.05, 8);
    cyl(g, 0.07, 0.07, 0.16, 0x7c4a2d, 0.32, 1.03, -0.2, 10);
  },

  vending(g) {
    box(g, 0.84, 1.85, 0.7, 0xe63946, 0, 0.925, -0.1);
    box(g, 0.7, 1.1, 0.02, 0xf8f9fa, -0.03, 1.15, 0.26);
    for (let r = 0; r < 3; r++) for (let i = 0; i < 4; i++) {
      cyl(g, 0.045, 0.045, 0.14, PRODUCTS[(r * 4 + i) % PRODUCTS.length], -0.26 + i * 0.155, 0.8 + r * 0.33, 0.28, 8);
    }
    box(g, 0.6, 0.2, 0.03, 0x1e2227, 0, 0.3, 0.26);
    box(g, 0.1, 0.5, 0.02, DARK, 0.36, 1.1, 0.26);
    box(g, 0.05, 0.05, 0.02, 0, 0.36, 1.25, 0.275, glowMat(0xffd166, 0.5, 1.0)).castShadow = false;
    box(g, 0.84, 0.2, 0.7, 0xffd166, 0, 1.95, -0.1);
  },

  shelf(g, v) {
    const rnd = lcg(v + 29);
    box(g, 1.8, 1.5, 0.05, 0xe9ecef, 0, 0.75, -0.22);
    box(g, 0.05, 1.5, 0.5, 0xdee2e6, -0.88, 0.75, 0);
    box(g, 0.05, 1.5, 0.5, 0xdee2e6, 0.88, 0.75, 0);
    for (const y of [0.1, 0.55, 1.0, 1.45]) box(g, 1.76, 0.04, 0.48, 0xf8f9fa, 0, y, 0);
    for (const y of [0.12, 0.57, 1.02]) {
      for (let i = 0; i < 7; i++) {
        const h = 0.2 + rnd() * 0.14;
        box(g, 0.18, h, 0.2, PRODUCTS[Math.floor(rnd() * PRODUCTS.length)], -0.72 + i * 0.24, y + h / 2, 0.04);
      }
    }
    box(g, 1.8, 0.18, 0.5, 0x2a9d8f, 0, 1.6, 0);
  },

  streetLamp(g) {
    cyl(g, 0.12, 0.16, 0.2, 0x374151, 0, 0.1, 0, 8);
    cyl(g, 0.05, 0.06, 3.2, 0x374151, 0, 1.7, 0, 8);
    box(g, 0.5, 0.05, 0.05, 0x374151, 0.2, 3.25, 0);
    box(g, 0.3, 0.1, 0.18, 0x374151, 0.42, 3.2, 0);
    sph(g, 0.11, 0, 0.42, 3.12, 0, glowMat(0xffe9a8, 0.2, 1.8)).castShadow = false;
    const h = halo(2.6); h.position.set(0.42, 3.1, 0); g.add(h);
    const pool = lightPool(2.6); pool.position.set(0.42, 0.035, 0); g.add(pool);
  },
};

/** Constrói o modelo 3D de um item do catálogo. variant: inteiro para variar cores. */
export function buildFurniture(type, variant = 0) {
  const g = new THREE.Group();
  const fn = BUILDERS[type];
  if (fn) fn(g, variant);
  g.userData.type = type;
  return g;
}

/** Caixa-surpresa que aparece no parque. */
export function buildLootBox() {
  const g = new THREE.Group();
  box(g, 0.6, 0.45, 0.6, 0xffd166, 0, 0.225, 0);
  box(g, 0.62, 0.12, 0.62, 0xef476f, 0, 0.5, 0);
  box(g, 0.12, 0.47, 0.62, 0xef476f, 0, 0.225, 0);
  box(g, 0.62, 0.47, 0.12, 0xef476f, 0, 0.225, 0);
  sph(g, 0.09, 0xef476f, 0, 0.62, 0);
  sph(g, 0.09, 0xef476f, 0.1, 0.62, 0);
  return g;
}

/** Caixa de contorno para destacar objetos. */
export function buildOutline() {
  const geo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1));
  const mat2 = new THREE.LineBasicMaterial({ color: 0x2ec27e, transparent: true, opacity: 0.95, depthTest: false });
  const line = new THREE.LineSegments(geo, mat2);
  line.renderOrder = 10;
  line.visible = false;
  return line;
}
