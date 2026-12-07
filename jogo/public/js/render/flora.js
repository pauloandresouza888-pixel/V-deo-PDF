// Vegetação: palmeiras, árvores e arbustos com folhas em cartões (texturas com recorte alfa),
// troncos com casca e sombreamento volumétrico (normais voltadas para o centro da copa).

import * as THREE from 'three';
import { std, mat, add, cyl, sph } from './geo.js';

function lcg(seed) {
  let s = seed >>> 0 || 1;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
const lerp = (a, b, t) => a + (b - a) * t;

/** Junta cor (canvas opaco) e recorte alfa (canvas em branco e preto) numa textura. */
function packAlpha(colorCv, alphaCv) {
  const w = colorCv.width, h = colorCv.height;
  const cd = colorCv.getContext('2d').getImageData(0, 0, w, h).data;
  const ad = alphaCv.getContext('2d').getImageData(0, 0, w, h).data;
  const data = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) { data[i * 4] = cd[i * 4]; data[i * 4 + 1] = cd[i * 4 + 1]; data[i * 4 + 2] = cd[i * 4 + 2]; data[i * 4 + 3] = ad[i * 4]; }
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
function canvasPair(w, h, bg) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const av = document.createElement('canvas'); av.width = w; av.height = h;
  const c = cv.getContext('2d'), a = av.getContext('2d');
  c.fillStyle = bg; c.fillRect(0, 0, w, h);
  a.fillStyle = '#000'; a.fillRect(0, 0, w, h);
  return { cv, av, c, a };
}

let _frond = null, _leaf = null, _bark = null, _palmBark = null;
/** Folha de palmeira (ráquis ao longo de U, folíolos até as bordas). Cor clara: o tom vem do material. */
function frondTexture() {
  if (_frond) return _frond;
  const W = 768, H = 256, { cv, av, c, a } = canvasPair(W, H, '#bcd39a');
  const rnd = lcg(5150);
  const both = (fn) => { fn(c, false); fn(a, true); };
  for (let i = 0; i < 58; i++) {
    const s = (i + 0.4) / 58, x0 = 34 + s * 706;
    const len = 122 * (0.8 + 0.2 * rnd());
    const ang = (64 - 40 * s) * Math.PI / 180 + (rnd() - 0.5) * 0.14;
    for (const side of [-1, 1]) {
      const x1 = x0 + Math.cos(ang) * len, y1 = H / 2 + side * Math.sin(ang) * len;
      const sh = 0.74 + rnd() * 0.34, bw = 4.2 + rnd() * 2.2;
      const mx = x0 + (x1 - x0) * 0.55, my = H / 2 + (y1 - H / 2) * 0.55;
      both((g, mask) => {
        g.fillStyle = mask ? '#fff' : `rgb(${(198 * sh) | 0},${(222 * sh) | 0},${(150 * sh) | 0})`;
        g.beginPath(); g.moveTo(x0 - bw, H / 2); g.quadraticCurveTo(mx - bw * 0.5, my, x1, y1); g.quadraticCurveTo(mx + bw * 0.7, my, x0 + bw, H / 2); g.closePath(); g.fill();
      });
    }
  }
  both((g, mask) => {       // ráquis
    g.fillStyle = mask ? '#fff' : '#e6ecc4';
    g.beginPath(); g.moveTo(0, H / 2 - 5); g.lineTo(W, H / 2 - 1.2); g.lineTo(W, H / 2 + 1.2); g.lineTo(0, H / 2 + 5); g.closePath(); g.fill();
  });
  return (_frond = packAlpha(cv, av));
}
/** Tufo de folhas (forma circular irregular). */
function leafTexture() {
  if (_leaf) return _leaf;
  const S = 256, { cv, av, c, a } = canvasPair(S, S, '#b4c98c');
  const rnd = lcg(8086);
  const both = (fn) => { fn(c, false); fn(a, true); };
  for (let i = 0; i < 26; i++) {       // galhos
    const ang = rnd() * 6.283, r = 60 + rnd() * 50;
    both((g, mask) => {
      g.strokeStyle = mask ? '#fff' : '#7d6a4a'; g.lineWidth = 2.2;
      g.beginPath(); g.moveTo(128, 128); g.lineTo(128 + Math.cos(ang) * r, 128 + Math.sin(ang) * r); g.stroke();
    });
  }
  for (let i = 0; i < 300; i++) {
    const ang = rnd() * 6.283, r = Math.pow(rnd(), 0.6) * 116;
    const x = 128 + Math.cos(ang) * r, y = 128 + Math.sin(ang) * r;
    const len = 9 + rnd() * 9, wid = len * (0.36 + rnd() * 0.16), rot = rnd() * 3.14;
    const sh = 0.62 + rnd() * 0.5, warm = rnd() * 26;
    both((g, mask) => {
      g.fillStyle = mask ? '#fff' : `rgb(${(186 * sh + warm) | 0},${(214 * sh) | 0},${(140 * sh) | 0})`;
      g.beginPath(); g.ellipse(x, y, len, wid, rot, 0, 6.2832); g.fill();
    });
  }
  return (_leaf = packAlpha(cv, av));
}
/** Casca de árvore (fissuras verticais). */
function barkTexture() {
  if (_bark) return _bark;
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 256;
  const c = cv.getContext('2d'), rnd = lcg(3131);
  c.fillStyle = '#cfc6ba'; c.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 240; i++) {
    const x = rnd() * 128, y = rnd() * 256, len = 14 + rnd() * 50;
    c.strokeStyle = rnd() < 0.6 ? `rgba(60,45,30,${0.12 + rnd() * 0.3})` : `rgba(255,250,240,${0.1 + rnd() * 0.2})`;
    c.lineWidth = 1 + rnd() * 2.4;
    for (const oy of [-256, 0, 256]) { c.beginPath(); c.moveTo(x, y + oy); c.lineTo(x + (rnd() - 0.5) * 6, y + oy + len); c.stroke(); }
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return (_bark = t);
}
/** Tronco de palmeira (anéis horizontais). */
function palmBarkTexture() {
  if (_palmBark) return _palmBark;
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 256;
  const c = cv.getContext('2d'), rnd = lcg(2718);
  c.fillStyle = '#d8cfc0'; c.fillRect(0, 0, 64, 256);
  for (let i = 0; i < 16; i++) {
    const y = i * 16;
    c.fillStyle = `rgba(70,55,40,${0.3 + rnd() * 0.25})`; c.fillRect(0, y, 64, 2.5);
    c.fillStyle = `rgba(255,250,240,${0.12 + rnd() * 0.15})`; c.fillRect(0, y + 3, 64, 3);
  }
  for (let i = 0; i < 500; i++) { c.fillStyle = `rgba(80,65,50,${rnd() * 0.16})`; c.fillRect(rnd() * 64, rnd() * 256, 1, 2 + rnd() * 6); }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return (_palmBark = t);
}

const leafMats = new Map();
/** Material de folhas em cartões (recorte alfa, dois lados, vento). A cor multiplica a textura. */
export function leafMaterial(tex, color, wind = true) {
  const key = tex.uuid + color + (wind ? 'w' : '');
  let m = leafMats.get(key);
  if (!m) {
    m = std({ color, map: tex, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.74 }, wind ? { wind: true } : {});
    m.userData.wind = wind;
    m.userData.keepUV = true;
    leafMats.set(key, m);
  }
  return m;
}

/** Geometria com normais apontando para fora de um centro (sombreamento de copa). */
function outwardNormals(geo, cx, cy, cz, up = 0.35) {
  const p = geo.attributes.position, n = geo.attributes.normal;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.set(p.getX(i) - cx, p.getY(i) - cy + up, p.getZ(i) - cz).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  return geo;
}
/** Cartão quadrado de lado `size`, centrado na origem, com a normal apontando para `n`. */
function cardGeo(size, n, roll) {
  const g = new THREE.PlaneGeometry(size, size);
  if (roll) g.rotateZ(roll);                 // gira no próprio plano antes de orientar
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n.clone().normalize()));
  return g;
}
/** Cartões de folhas espalhados numa casca elipsoidal (copa de árvore ou arbusto). */
function canopyGeo(rx, ry, rz, count, size, rnd, cy = 0, inner = 0.55) {
  const parts = [];
  const n = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const u = rnd() * 2 - 1, th = rnd() * Math.PI * 2, r = Math.sqrt(1 - u * u);
    const k = 1 - rnd() * inner;
    const x = Math.cos(th) * r * rx * k, y = cy + u * ry * k, z = Math.sin(th) * r * rz * k;
    n.set(Math.cos(th) * r, u * 0.8 + 0.45, Math.sin(th) * r).normalize();
    const s = size * (0.75 + rnd() * 0.5);
    const g = cardGeo(s, n, rnd() * 6.283);
    g.rotateY(rnd() * 6.283);
    g.translate(x, y, z);
    parts.push(g);
  }
  const pos = [], nor = [], uv = [], idx = [];
  let base = 0;
  for (const g of parts) {
    pos.push(...g.attributes.position.array); uv.push(...g.attributes.uv.array);
    const p = g.attributes.position, nn = g.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      const v = new THREE.Vector3(p.getX(i), p.getY(i) - cy + 0.3 * ry, p.getZ(i)).normalize();
      nor.push(v.x, v.y, v.z);
    }
    for (let i = 0; i < g.index.count; i++) idx.push(g.index.array[i] + base);
    base += p.count;
    g.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.userData.uvp = true;
  return geo;
}

// ───────────────────────── Palmeiras
/** Tronco curvo de palmeira (tubo com base alargada). */
function palmTrunkGeo(H, lean) {
  const N = 12, R = 9;
  const pos = [], nor = [], uv = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const cx = lean * Math.pow(t, 1.7), cy = H * t;
    const r = (0.1 + 0.075 * (1 - t) + 0.13 * Math.exp(-t * 10)) * (1 + 0.05 * Math.sin(t * 46));
    const tx = lean * 1.7 * Math.pow(Math.max(t, 1e-3), 0.7), ty = H, tl = Math.hypot(tx, ty);
    const nx = ty / tl, ny = -tx / tl;
    for (let j = 0; j <= R; j++) {
      const a = j / R * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      pos.push(cx + nx * ca * r, cy + ny * ca * r, sa * r);
      nor.push(nx * ca, ny * ca, sa);
      uv.push(j / R * 2, t * H / 1.3);
    }
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < R; j++) {
    const a = i * (R + 1) + j, b = a + 1, c = a + R + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.userData.uvp = true;
  return geo;
}
/** Folha de palmeira: fita em V ao longo de +X, subindo e depois tombando. */
function frondGeo(L, Wd, rise, droop, fold, segs = 7) {
  const pos = [], nor = [], uv = [], idx = [];
  const hw = (s) => Wd / 2 * (0.1 + 0.9 * Math.pow(Math.sin(Math.PI * Math.pow(s, 0.72)), 0.75));
  const sf = Math.sin(fold), cf = Math.cos(fold);
  for (const side of [-1, 1]) {
    const base = pos.length / 3;
    for (let i = 0; i <= segs; i++) {
      const s = i / segs, x = L * s, y = rise * s - droop * s * s, w = hw(s);
      const m = (rise - 2 * droop * s) / L, ml = Math.hypot(1, m);
      // normal do meio-folha: para cima e para fora
      const nx = -m / ml * cf, ny = cf / ml, nz = side * sf;
      pos.push(x, y, 0, x, y - w * sf, side * w * cf);
      nor.push(nx, ny, nz, nx, ny, nz);
      uv.push(s, 0.5, s, side > 0 ? 1 : 0);
    }
    for (let i = 0; i < segs; i++) {
      const a = base + i * 2, b = a + 1, c = a + 2, d = a + 3;
      if (side > 0) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.userData.uvp = true;
  return geo;
}

const PALM_TINTS = [0x62b04a, 0x4c9a40, 0x79ad48];
/** Palmeira (coqueiro): tronco anelado e curvo, coroa de folhas em arco e cocos. */
export function palmTree(g, v) {
  const rnd = lcg(977 + v * 131);
  const H = 4.5 + (v % 4) * 0.6, lean = 0.45 + (v % 3) * 0.4, dir = v * 1.3 + 0.4;
  const trunk = std({ color: 0xa08a6c, map: palmBarkTexture(), roughness: 0.95 });
  trunk.userData.keepUV = true;
  const tg = palmTrunkGeo(H, lean);
  tg.rotateY(dir);
  add(g, tg, trunk, 0, 0, 0);
  const tx = Math.cos(-dir) * lean, tz = Math.sin(-dir) * lean;        // topo do tronco
  const shaft = mat(0x6f9a42, { roughness: 0.7 });
  sph(g, 0.2, shaft, tx, H + 0.05, tz, 1, 1.5, 1);
  const tex = frondTexture();
  const n = 17;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const yaw = i * 2.39996 + rnd() * 0.5;
    const L = lerp(2.3, 3.4, t) * (0.9 + rnd() * 0.2), rise = lerp(2.3, 0.05, t) + rnd() * 0.25, droop = lerp(0.8, 2.5, t) + rnd() * 0.3;
    const tint = PALM_TINTS[(i + v) % 3];
    const fg = frondGeo(L, 1.25 + rnd() * 0.25, rise, droop, lerp(0.3, 0.8, t));
    fg.rotateY(yaw);
    fg.translate(tx, H + 0.12, tz);
    add(g, fg, leafMaterial(tex, tint), 0, 0, 0);
  }
  // folhas secas penduradas
  for (let i = 0; i < 3; i++) {
    const fg = frondGeo(2.2 + rnd() * 0.5, 0.9, -0.4, 1.5, 0.9);
    fg.rotateY(rnd() * 6.283);
    fg.translate(tx, H - 0.05, tz);
    add(g, fg, leafMaterial(tex, 0xa58a55), 0, 0, 0);
  }
  const nut = mat(0x6b4a2f, { roughness: 0.8 }), nutG = mat(0x7d9440, { roughness: 0.7 });
  for (let i = 0; i < 5; i++) {
    const a = i * 1.257 + rnd();
    sph(g, 0.115, i % 2 ? nut : nutG, tx + Math.cos(a) * 0.2, H - 0.16 - rnd() * 0.1, tz + Math.sin(a) * 0.2, 1, 1.15, 1, true);
  }
}

// ───────────────────────── Árvores
const TREE_TINTS = [0x5aa646, 0x4a9640, 0x6bb04c, 0x3f8a3c];
/** Árvore de copa larga: tronco com casca, galhos e tufos de folhas. */
export function tree(g, v) {
  const rnd = lcg(4401 + v * 97);
  const bark = std({ color: 0x8a6a4c, map: barkTexture(), roughness: 0.95 });
  bark.userData.keepUV = true;
  const H = 1.9 + (v % 3) * 0.25;
  const tg = new THREE.CylinderGeometry(0.15, 0.27, H, 9, 1, true);
  tg.translate(0, H / 2, 0);
  add(g, tg, bark, 0, 0, 0);
  for (let i = 0; i < 4; i++) {
    const a = i * 1.57 + rnd() * 0.9, len = 1.1 + rnd() * 0.5, tilt = 0.75 + rnd() * 0.35;
    const br = new THREE.CylinderGeometry(0.045, 0.1, len, 6, 1, true);
    br.translate(0, len / 2, 0);
    br.rotateZ(-tilt);
    br.rotateY(a);
    br.translate(0, H - 0.25, 0);
    add(g, br, bark, 0, 0, 0);
  }
  const tex = leafTexture();
  const rx = 1.55 + (v % 3) * 0.12, ry = 1.25, cy = H + 1.05;
  const geo = canopyGeo(rx, ry, rx, 34, 1.55, rnd, cy, 0.5);
  add(g, geo, leafMaterial(tex, TREE_TINTS[v % 4]), 0, 0, 0);
}

/** Arbusto: tufos de folhas numa esfera baixa (geometria compartilhada, para instâncias). */
export function bushGeometry() {
  const rnd = lcg(606);
  const geo = canopyGeo(0.95, 0.62, 0.95, 22, 0.82, rnd, 0.55, 0.45);
  return geo;
}
export const bushMaterial = () => leafMaterial(leafTexture(), 0xffffff);
