// Utilitários de modelagem: geometrias com cache, materiais PBR com texturas procedurais
// e fusão de malhas (reduz o número de draw calls).

import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from '/vendor/three/examples/jsm/utils/BufferGeometryUtils.js';
import { enhance, std } from './shading.js';

export { std };

const geoCache = new Map();
/** Geometria compartilhada (mesma chave → mesma instância). */
export function cached(key, make) {
  let g = geoCache.get(key);
  if (!g) { g = make(); geoCache.set(key, g); }
  return g;
}

const r3 = (v) => Math.round(v * 1000) / 1000;

// ───────────────────────── Texturas procedurais
function canvasTex(size, draw, repeat = true) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  draw(cv.getContext('2d'), size);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
let _fabric = null, _wood = null, _plaster = null;
/** Trama de tecido (ruído fino). */
export function fabricTex() {
  if (_fabric) return _fabric;
  let s = 12345;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  _fabric = canvasTex(128, (c, n) => {
    c.fillStyle = '#f4f4f4'; c.fillRect(0, 0, n, n);
    for (let y = 0; y < n; y += 2) for (let x = 0; x < n; x += 2) {
      const v = 226 + Math.floor(rnd() * 29);
      c.fillStyle = `rgb(${v},${v},${v})`;
      c.fillRect(x, y, 2, 2);
    }
    c.globalAlpha = 0.07;
    c.fillStyle = '#000';
    for (let y = 0; y < n; y += 4) c.fillRect(0, y, n, 1);
    for (let x = 0; x < n; x += 4) c.fillRect(x, 0, 1, n);
  });
  return _fabric;
}
/** Veios de madeira (linhas ao longo de V). */
export function woodTex() {
  if (_wood) return _wood;
  let s = 777;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  _wood = canvasTex(128, (c, n) => {
    c.fillStyle = '#f2f2f2'; c.fillRect(0, 0, n, n);
    for (let i = 0; i < 46; i++) {
      const x = rnd() * n, w = 1 + rnd() * 3;
      c.fillStyle = `rgba(70,40,10,${0.05 + rnd() * 0.1})`;
      c.fillRect(x, 0, w, n);
      if (x + w > n) c.fillRect(x - n, 0, w, n);
    }
    for (let i = 0; i < 5; i++) {
      c.strokeStyle = 'rgba(60,35,10,0.10)'; c.lineWidth = 1.2;
      const x = rnd() * n, y = rnd() * n;
      c.beginPath(); c.ellipse(x, y, 2 + rnd() * 3, 8 + rnd() * 14, 0, 0, Math.PI * 2); c.stroke();
    }
  });
  return _wood;
}
/** Reboco/parede (ruído bem suave). */
export function plasterTex() {
  if (_plaster) return _plaster;
  let s = 4242;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  _plaster = canvasTex(128, (c, n) => {
    c.fillStyle = '#f6f6f6'; c.fillRect(0, 0, n, n);
    for (let i = 0; i < 2600; i++) {
      const v = 232 + Math.floor(rnd() * 23);
      c.fillStyle = `rgb(${v},${v},${v})`;
      c.fillRect(rnd() * n, rnd() * n, 1 + rnd() * 2, 1 + rnd() * 2);
    }
  });
  return _plaster;
}

// ───────────────────────── Materiais
const mats = new Map();
/** Material padrão (PBR). Mesma cor + opções → mesmo material. */
function keyOf(color, opts) {
  let k = String(color);
  if (!opts) return k;
  for (const name of Object.keys(opts).sort()) {
    const v = opts[name];
    k += '|' + name + ':' + (v && v.isTexture ? v.uuid : v && v.isColor ? v.getHexString() : v && typeof v === 'object' ? JSON.stringify(v) : String(v));
  }
  return k;
}
export function mat(color, opts) {
  const key = keyOf(color, opts);
  let m = mats.get(key);
  if (!m) { m = enhance(new THREE.MeshStandardMaterial({ color, roughness: 0.78, metalness: 0, ...opts })); mats.set(key, m); }
  return m;
}
export const gloss = (c, o) => mat(c, { roughness: 0.2, ...o });
export const metal = (c, o) => mat(c, { roughness: 0.3, metalness: 0.85, ...o });
function withUV(m, scale) { m.userData.uvScale = scale; return m; }
export const fabric = (c, o) => withUV(mat(c, { roughness: 1, map: fabricTex(), ...o }), 3.2);
export const wood = (c, o) => withUV(mat(c, { roughness: 0.6, map: woodTex(), ...o }), 1.3);
export const plaster = (c, o) => withUV(mat(c, { roughness: 0.95, map: plasterTex(), ...o }), 1.5);

// ───────────────────────── Geometrias
/** Projeta UVs por caixa (densidade constante em metros) — bom para texturas. */
function projectUV(geo, k) {
  const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
  if (!p || !n || !uv) return geo;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u, v;
    if (ay >= ax && ay >= az) { u = p.getX(i); v = p.getZ(i); }
    else if (ax >= az) { u = p.getZ(i); v = p.getY(i); }
    else { u = p.getX(i); v = p.getY(i); }
    uv.setXY(i, u * k, v * k);
  }
  uv.needsUpdate = true;
  return geo;
}

export const boxGeo = (w, h, d) => cached(`b${r3(w)},${r3(h)},${r3(d)}`, () => new THREE.BoxGeometry(w, h, d));
/**
 * Caixa com cantos arredondados leve (44 triângulos): faces planas, arestas chanfradas e
 * normais suaves, o que dá o aspecto arredondado com poucos polígonos.
 */
function chamferBox(w, h, d, r) {
  const hw = w / 2, hh = h / 2, hd = d / 2;
  const pos = [], nor = [], uv = [], idx = {};
  // Cada vértice tem uma normal alinhada a um eixo: o UV sai da projeção naquele eixo (0–1 na face)
  const v = (x, y, z, nx, ny, nz) => {
    pos.push(x, y, z); nor.push(nx, ny, nz);
    if (nx) uv.push((z + hd) / d, (y + hh) / h);
    else if (ny) uv.push((x + hw) / w, (z + hd) / d);
    else uv.push((x + hw) / w, (y + hh) / h);
    return pos.length / 3 - 1;
  };
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    idx[sx + ',' + sy + ',' + sz] = [
      v(sx * hw, sy * (hh - r), sz * (hd - r), sx, 0, 0),
      v(sx * (hw - r), sy * hh, sz * (hd - r), 0, sy, 0),
      v(sx * (hw - r), sy * (hh - r), sz * hd, 0, 0, sz),
    ];
  }
  const tris = [];
  const tri = (a, b, c) => {
    const ax = pos[a * 3], ay = pos[a * 3 + 1], az = pos[a * 3 + 2];
    const ux = pos[b * 3] - ax, uy = pos[b * 3 + 1] - ay, uz = pos[b * 3 + 2] - az;
    const vx = pos[c * 3] - ax, vy = pos[c * 3 + 1] - ay, vz = pos[c * 3 + 2] - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const mx = nor[a * 3] + nor[b * 3] + nor[c * 3], my = nor[a * 3 + 1] + nor[b * 3 + 1] + nor[c * 3 + 1], mz = nor[a * 3 + 2] + nor[b * 3 + 2] + nor[c * 3 + 2];
    if (nx * mx + ny * my + nz * mz >= 0) tris.push(a, b, c); else tris.push(a, c, b);
  };
  const quad = (a, b, c, e) => { tri(a, b, c); tri(a, c, e); };
  const I = (sx, sy, sz, k) => idx[sx + ',' + sy + ',' + sz][k];
  for (const s of [-1, 1]) {
    quad(I(s, -1, -1, 0), I(s, 1, -1, 0), I(s, 1, 1, 0), I(s, -1, 1, 0));
    quad(I(-1, s, -1, 1), I(1, s, -1, 1), I(1, s, 1, 1), I(-1, s, 1, 1));
    quad(I(-1, -1, s, 2), I(1, -1, s, 2), I(1, 1, s, 2), I(-1, 1, s, 2));
  }
  for (const a of [-1, 1]) for (const b of [-1, 1]) {
    quad(I(a, b, -1, 0), I(a, b, 1, 0), I(a, b, 1, 1), I(a, b, -1, 1));
    quad(I(a, -1, b, 0), I(a, 1, b, 0), I(a, 1, b, 2), I(a, -1, b, 2));
    quad(I(-1, a, b, 1), I(1, a, b, 1), I(1, a, b, 2), I(-1, a, b, 2));
  }
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) tri(I(sx, sy, sz, 0), I(sx, sy, sz, 1), I(sx, sy, sz, 2));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(tris);
  return g;
}
export const rboxGeo = (w, h, d, r) => {
  const rr = Math.max(0.004, Math.min(r, Math.min(w, h, d) * 0.49));
  return cached(`r${r3(w)},${r3(h)},${r3(d)},${r3(rr)}`, () => chamferBox(w, h, d, rr));
};
export const cylGeo = (rt, rb, h, seg = 12) => cached(`c${r3(rt)},${r3(rb)},${r3(h)},${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg));
export const sphGeo = (r, ws = 12, hs = 8) => cached(`s${r3(r)},${ws},${hs}`, () => new THREE.SphereGeometry(r, ws, hs));
export const capGeo = (r, len, seg = 12, capSeg = 4) => cached(`k${r3(r)},${r3(len)},${seg},${capSeg}`, () => new THREE.CapsuleGeometry(r, len, capSeg, seg));
export const coneGeo = (r, h, seg = 14) => cached(`o${r3(r)},${r3(h)},${seg}`, () => new THREE.ConeGeometry(r, h, seg));
export const torGeo = (R, r, arc = Math.PI * 2, ts = 8, rs = 20) => cached(`t${r3(R)},${r3(r)},${r3(arc)},${ts},${rs}`, () => new THREE.TorusGeometry(R, r, ts, rs, arc));
export const icoGeo = (r, detail = 0) => cached(`i${r3(r)},${detail}`, () => new THREE.IcosahedronGeometry(r, detail));
export const latheGeo = (pts, seg = 18) => cached(`l${seg}:${pts.map((p) => r3(p[0]) + ',' + r3(p[1])).join(';')}`, () => new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), seg));
/** Prisma de seção retangular arredondada (w × d, raio r) com altura h — perfil ideal para faixas em troncos. */
export const rprismGeo = (w, d, r, h) => cached(`rp${r3(w)},${r3(d)},${r3(r)},${r3(h)}`, () => {
  const rr = Math.max(0.004, Math.min(r, Math.min(w, d) * 0.49));
  const x = -w / 2, y = -d / 2;
  const sh = new THREE.Shape();
  sh.moveTo(x + rr, y);
  sh.lineTo(x + w - rr, y); sh.absarc(x + w - rr, y + rr, rr, -Math.PI / 2, 0, false);
  sh.lineTo(x + w, y + d - rr); sh.absarc(x + w - rr, y + d - rr, rr, 0, Math.PI / 2, false);
  sh.lineTo(x + rr, y + d); sh.absarc(x + rr, y + d - rr, rr, Math.PI / 2, Math.PI, false);
  sh.lineTo(x, y + rr); sh.absarc(x + rr, y + rr, rr, Math.PI, Math.PI * 1.5, false);
  const g = new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: false, curveSegments: 4 });
  g.translate(0, 0, -h / 2);
  g.rotateX(-Math.PI / 2);
  return toCreasedNormals(g, 0.6);
});
export const planeGeo = (w, h) => cached(`p${r3(w)},${r3(h)}`, () => new THREE.PlaneGeometry(w, h));
export const circleGeo = (r, seg = 24) => cached(`q${r3(r)},${seg}`, () => new THREE.CircleGeometry(r, seg));

/** Adiciona uma malha ao grupo. */
export function add(g, geo, m, x = 0, y = 0, z = 0, cast = true) {
  if (m && m.map && !m.userData.keepUV && !geo.userData.uvp) {
    projectUV(geo, m.userData.uvScale || 1.6);
    geo.userData.uvp = true;
  }
  const mesh = new THREE.Mesh(geo, m);
  mesh.position.set(x, y, z);
  mesh.castShadow = cast;
  mesh.receiveShadow = true;
  g.add(mesh);
  return mesh;
}
/** Caixa de cantos arredondados. */
export function rbox(g, w, h, d, m, x = 0, y = 0, z = 0, r = 0.03) {
  return add(g, rboxGeo(w, h, d, r), m, x, y, z);
}
export function rprism(g, w, h, d, r, m, x = 0, y = 0, z = 0) {
  return add(g, rprismGeo(w, d, r, h), m, x, y, z);
}
export function box(g, w, h, d, m, x = 0, y = 0, z = 0) {
  return add(g, boxGeo(w, h, d), m, x, y, z);
}
export function cyl(g, rt, rb, h, m, x = 0, y = 0, z = 0, seg = 14) {
  return add(g, cylGeo(rt, rb, h, seg), m, x, y, z);
}
export function sph(g, r, m, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, lo = false) {
  const mesh = add(g, lo ? sphGeo(r, 8, 6) : sphGeo(r), m, x, y, z);
  mesh.scale.set(sx, sy, sz);
  return mesh;
}
/** Cápsula vertical (membro). */
export function cap(g, r, len, m, x = 0, y = 0, z = 0) {
  return add(g, capGeo(r, len), m, x, y, z);
}
export function cone(g, r, h, m, x = 0, y = 0, z = 0, seg = 14) {
  return add(g, coneGeo(r, h, seg), m, x, y, z);
}
export function tor(g, R, r, m, x = 0, y = 0, z = 0, arc = Math.PI * 2) {
  return add(g, torGeo(R, r, arc), m, x, y, z);
}
export function lathe(g, pts, m, x = 0, y = 0, z = 0, seg = 18) {
  return add(g, latheGeo(pts, seg), m, x, y, z);
}
/** Esfera facetada (folhagens low-poly). */
export function ico(g, r, m, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, detail = 0) {
  const mesh = add(g, icoGeo(r, detail), m, x, y, z);
  mesh.scale.set(sx, sy, sz);
  return mesh;
}

// ───────────────────────── Fusão de malhas
// Materiais com os mesmos parâmetros físicos (rugosidade, metal, textura…) compartilham uma
// única malha; a cor de cada peça vai para os vértices. Isso reduz muito os draw calls.
const ROUGH_LEVELS = [0.2, 0.4, 0.6, 0.8, 1.0];
const snapRough = (r) => ROUGH_LEVELS.reduce((a, b) => (Math.abs(b - r) < Math.abs(a - r) ? b : a));
function classKey(m) {
  if (!m.isMeshStandardMaterial || m.transparent || m.emissive.getHex() !== 0 || m.emissiveMap || m.userData.noClass) return null;
  const r = snapRough(m.roughness), mt = m.metalness > 0.4 ? 0.85 : 0;
  return { r, mt, key: 'r' + r + '|m' + mt + (m.map ? '|t' + m.map.uuid : '') + (m.flatShading ? '|f' : '') + (m.side !== THREE.FrontSide ? '|s' + m.side : '') + (m.alphaTest > 0 ? '|a' + m.alphaTest : '') + (m.userData.wind ? '|w' : '') };
}
const classMats = new Map();
function classMaterial(ck, sample) {
  let m = classMats.get(ck.key);
  if (!m) {
    m = enhance(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: ck.r, metalness: ck.mt, map: sample.map, flatShading: sample.flatShading, side: sample.side, alphaTest: sample.alphaTest }), sample.userData.wind ? { wind: true } : {});
    classMats.set(ck.key, m);
  }
  return m;
}
function prepGeometry(o, inv, color) {
  const src = o.geometry;
  const g = src.index ? src.toNonIndexed() : src.clone();
  for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name);
  const n = g.attributes.position.count;
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  if (!g.attributes.normal) g.computeVertexNormals();
  if (color) {
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = color.r; arr[i * 3 + 1] = color.g; arr[i * 3 + 2] = color.b; }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  }
  g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
  return g;
}
function flush(group, meshes) {
  if (!meshes.length) return;
  const buckets = new Map();
  for (const o of meshes) {
    const ck = classKey(o.material);
    const key = (ck ? 'cls:' + ck.key : 'mat:' + o.material.uuid) + (o.castShadow ? 'c' : '-') + (o.receiveShadow ? 'r' : '-');
    let b = buckets.get(key);
    if (!b) {
      b = { material: ck ? classMaterial(ck, o.material) : o.material, color: ck ? o.material.color : null, cast: o.castShadow, receive: o.receiveShadow, geos: [] };
      buckets.set(key, b);
    }
    b.geos.push(prepGeometry(o, group.userData._inv, b.color));
    o.parent.remove(o);
  }
  for (const b of buckets.values()) {
    let geo = b.geos[0];
    if (b.geos.length > 1) {
      geo = mergeGeometries(b.geos, false);
      for (const x of b.geos) x.dispose();
      if (!geo) continue;
    }
    const m = new THREE.Mesh(geo, b.material);
    m.castShadow = b.cast; m.receiveShadow = b.receive;
    m.userData.merged = true;
    group.add(m);
  }
}
const isPlainGroup = (o) => o.isGroup && !o.isMesh && !o.isSprite && !o.userData.keep;
function clean(group) {
  for (const c of [...group.children]) {
    if (isPlainGroup(c)) { clean(c); if (!c.children.length) group.remove(c); }
  }
}

/**
 * Funde todas as malhas descendentes em poucas malhas (uma por material).
 * Malhas com `userData.keep`, sprites e instanced meshes ficam de fora.
 */
export function mergeStatic(group) {
  group.updateMatrixWorld(true);
  group.userData._inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const meshes = [];
  group.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && !o.userData.keep) meshes.push(o); });
  flush(group, meshes);
  clean(group);
  delete group.userData._inv;
  return group;
}

/**
 * Funde apenas as malhas filhas diretas de cada grupo (mantém a hierarquia de articulações).
 */
export function mergeDeep(group) {
  for (const c of [...group.children]) if (isPlainGroup(c)) mergeDeep(c);
  if (group.userData.keep) return group;
  group.updateMatrixWorld(true);
  group.userData._inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const meshes = group.children.filter((o) => o.isMesh && !o.isInstancedMesh && !o.userData.keep);
  flush(group, meshes);
  delete group.userData._inv;
  return group;
}

/**
 * Funde malhas já posicionadas em espaço de mundo (matrixWorld válida), preservando as cores
 * por vértice. Devolve as malhas fundidas, sem adicioná-las a nenhum grupo.
 */
export function mergeWorld(meshes) {
  const buckets = new Map();
  const out = [];
  for (const o of meshes) {
    const mat = o.material;
    if (Array.isArray(mat)) { out.push(o); continue; }   // vários materiais: fica como está
    const ck = classKey(mat);
    const key = (ck ? 'cls:' + ck.key : 'mat:' + mat.uuid) + (o.castShadow ? 'c' : '-') + (o.receiveShadow ? 'r' : '-') + '|o' + o.renderOrder;
    let b = buckets.get(key);
    if (!b) {
      b = { material: ck ? classMaterial(ck, mat) : mat, cast: o.castShadow, receive: o.receiveShadow, order: o.renderOrder, geos: [] };
      buckets.set(key, b);
    }
    const src = o.geometry;
    const g = src.index ? src.toNonIndexed() : src.clone();
    const keepColor = !!ck || !!mat.vertexColors;
    for (const name of Object.keys(g.attributes)) {
      if (name !== 'position' && name !== 'normal' && name !== 'uv' && !(name === 'color' && keepColor)) g.deleteAttribute(name);
    }
    const n = g.attributes.position.count;
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    if (!g.attributes.normal) g.computeVertexNormals();
    if (keepColor && !g.attributes.color) {
      const c = mat.color, arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
      g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    }
    g.applyMatrix4(o.matrixWorld);
    b.geos.push(g);
  }
  for (const b of buckets.values()) {
    let geo = b.geos[0];
    if (b.geos.length > 1) {
      geo = mergeGeometries(b.geos, false);
      for (const x of b.geos) x.dispose();
      if (!geo) continue;
    }
    const m = new THREE.Mesh(geo, b.material);
    m.castShadow = b.cast; m.receiveShadow = b.receive; m.renderOrder = b.order;
    m.userData.merged = true;
    m.matrixAutoUpdate = false;
    out.push(m);
  }
  return out;
}

/** Caixa com cor por vértice (permite fundir peças de cores diferentes numa malha só). */
export function colorBox(w, h, d, color, x = 0, y = 0, z = 0) {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
  g.translate(x, y, z);
  const n = g.attributes.position.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { col[i * 3] = color.r; col[i * 3 + 1] = color.g; col[i * 3 + 2] = color.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
/** Funde geometrias compatíveis numa só. */
export function mergeGeos(list) {
  const g = mergeGeometries(list, false);
  for (const x of list) x.dispose();
  return g;
}

/** Libera apenas as geometrias fundidas (exclusivas de cada instância). */
export function disposeGroup(group) {
  group.traverse((o) => { if (o.isMesh && o.userData.merged) o.geometry.dispose(); });
}

export { projectUV };
