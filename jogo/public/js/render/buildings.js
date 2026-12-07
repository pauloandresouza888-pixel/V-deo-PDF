// Prédios do bairro: pisos, paredes com recorte dinâmico (corte estilo "casa de boneca"),
// portas, janelas, placas e o prédio residencial.

import * as THREE from 'three';
import { LOTS, HOUSE_STYLES, wallRuns, doorEdges, findLotAt, K } from '/shared/world.js';
import { mat, plaster, plasterTex, rbox, box, cyl, sph, cone, metal, add, mergeStatic, colorBox, mergeGeos, mergeWorld, std } from './geo.js';
import { night, glowMat } from './furniture.js';

const TALL = 2.7 * K, LOW = 0.35 * K, INNER = 1.0 * K, ROOF_H = 3.4 * K;
const NX = [0, 1, 0, -1], NZ = [-1, 0, 1, 0];
const styleOf = (lot) => (lot.type === 'house' ? HOUSE_STYLES[lot.style] || HOUSE_STYLES[0] : lot.colors);
const _ray = new THREE.Ray(), _hit = new THREE.Vector3();
let _rayLen = 0;
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function lcg(seed) {
  let s = seed >>> 0 || 1;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

const FLOOR_ROUGH = { wood: 0.5, wood2: 0.5, tile: 0.3, checker: 0.35, carpet: 1, rubber: 0.9, bath: 0.25, cinema: 1, concrete: 0.9 };
const _floorMats = {};
function floorMaterial(kind) {
  if (_floorMats[kind]) return _floorMats[kind];
  const N = 128;
  const cv = document.createElement('canvas');
  cv.width = cv.height = N;
  const c = cv.getContext('2d');
  const rnd = lcg(kind.length * 7 + kind.charCodeAt(0));
  const noise = (n, cols) => { for (let i = 0; i < n; i++) { c.fillStyle = cols[Math.floor(rnd() * cols.length)]; c.fillRect(rnd() * N, rnd() * N, 2, 2); } };
  if (kind === 'wood' || kind === 'wood2') {
    const base = kind === 'wood' ? ['#d9b48a', '#d2ab7f', '#e0bd95', '#cfa678'] : ['#c0935f', '#b98a56', '#c79b68', '#b38350'];
    const ph = N / 4;
    for (let i = 0; i < 4; i++) {
      c.fillStyle = base[i]; c.fillRect(0, i * ph, N, ph);
      for (let k = 0; k < 6; k++) { c.fillStyle = 'rgba(90,55,20,0.07)'; c.fillRect(0, i * ph + rnd() * ph, N, 1); }
      c.fillStyle = 'rgba(70,45,20,0.3)'; c.fillRect(0, i * ph, N, 1.5);
      const off = (i * 53) % N;
      c.fillRect(off, i * ph, 1.5, ph); c.fillRect((off + N / 2) % N, i * ph, 1.5, ph);
    }
    noise(300, ['rgba(255,255,255,0.05)', 'rgba(0,0,0,0.05)']);
  } else if (kind === 'tile') {
    c.fillStyle = '#ece8df'; c.fillRect(0, 0, N, N);
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { c.fillStyle = (i + j) % 2 ? '#e6e1d6' : '#f1ede5'; c.fillRect(i * 64 + 1.5, j * 64 + 1.5, 61, 61); }
    c.fillStyle = 'rgba(120,110,95,0.35)';
    for (let i = 0; i <= 2; i++) { c.fillRect(i * 64 - 1, 0, 2, N); c.fillRect(0, i * 64 - 1, N, 2); }
    noise(300, ['rgba(255,255,255,0.06)', 'rgba(0,0,0,0.04)']);
  } else if (kind === 'checker') {
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { c.fillStyle = (i + j) % 2 ? '#cdbfa8' : '#f6efe2'; c.fillRect(i * 64, j * 64, 64, 64); }
    c.fillStyle = 'rgba(90,80,60,0.2)';
    for (let i = 0; i <= 2; i++) { c.fillRect(i * 64 - 0.5, 0, 1, N); c.fillRect(0, i * 64 - 0.5, N, 1); }
    noise(300, ['rgba(255,255,255,0.06)', 'rgba(0,0,0,0.04)']);
  } else if (kind === 'carpet') {
    c.fillStyle = '#6f93ba'; c.fillRect(0, 0, N, N);
    noise(1500, ['rgba(255,255,255,0.07)', 'rgba(0,0,0,0.06)']);
  } else if (kind === 'rubber') {
    c.fillStyle = '#5a6680'; c.fillRect(0, 0, N, N);
    noise(1600, ['rgba(255,255,255,0.08)', 'rgba(0,0,0,0.10)', 'rgba(120,200,255,0.14)']);
  } else if (kind === 'cinema') {
    c.fillStyle = '#5a2a3c'; c.fillRect(0, 0, N, N);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { c.fillStyle = (i + j) % 2 ? 'rgba(255,200,120,0.07)' : 'rgba(0,0,0,0.08)'; c.fillRect(i * 32, j * 32, 32, 32); }
    noise(1200, ['rgba(255,255,255,0.06)', 'rgba(0,0,0,0.08)']);
  } else if (kind === 'concrete') {
    c.fillStyle = '#a9adb1'; c.fillRect(0, 0, N, N);
    noise(1800, ['rgba(255,255,255,0.10)', 'rgba(0,0,0,0.10)', 'rgba(90,80,60,0.08)']);
    c.fillStyle = 'rgba(40,45,50,0.35)'; c.fillRect(0, 0, N, 2); c.fillRect(0, 0, 2, N);
  } else {
    c.fillStyle = '#d3edf4'; c.fillRect(0, 0, N, N);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { c.fillStyle = (i + j) % 2 ? '#c9e7f0' : '#dcf2f7'; c.fillRect(i * 32 + 1, j * 32 + 1, 30, 30); }
    c.fillStyle = 'rgba(40,110,140,0.25)';
    for (let i = 0; i <= 4; i++) { c.fillRect(i * 32 - 1, 0, 2, N); c.fillRect(0, i * 32 - 1, N, 2); }
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return (_floorMats[kind] = std({ map: t, roughness: FLOOR_ROUGH[kind] || 0.6 }));
}

/** Faixas de telhas no telhado (sombra alternada por fileira) para um visual mais realista. */
function tileShade(geo, color, band = 0.55) {
  const p = geo.attributes.position, n = p.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const b = Math.floor(p.getY(i) / band);
    const f = (b % 2 ? 0.9 : 1.0);
    col[i * 3] = color.r * f; col[i * 3 + 1] = color.g * f; col[i * 3 + 2] = color.b * f;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}
/** Geometria de telhado a partir de triângulos soltos, com cor por vértice. */
function roofGeo(tris, color, tile = false) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(tris, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(tris.length / 3 * 2), 2));
  geo.computeVertexNormals();
  if (tile) return tileShade(geo, color);
  const n = geo.attributes.position.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { col[i * 3] = color.r; col[i * 3 + 1] = color.g; col[i * 3 + 2] = color.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}
/** Telhado de quatro águas (cumeeira ao longo de X); vira 90° quando o lote é mais fundo que largo. */
function hipGeo(w, d, h, color) {
  const a = w / 2, b = d / 2, r = Math.max(0, (w - d) / 2);
  const A = [-a, 0, -b], B = [a, 0, -b], C = [a, 0, b], D = [-a, 0, b], R1 = [-r, h, 0], R2 = [r, h, 0];
  const t = [];
  const tri = (p, q, s) => t.push(...p, ...q, ...s);
  tri(D, C, R2); tri(D, R2, R1); tri(B, A, R1); tri(B, R1, R2); tri(C, B, R2); tri(A, D, R1);
  return roofGeo(t, color, true);
}
/** Telhado de duas águas (cumeeira ao longo de X): duas águas na cor do telhado e duas oitavas na cor da parede. */
function gableRoof(w, d, h, ov, roofC, wallC) {
  const a = w / 2 + ov, b = d / 2 + ov, e = w / 2;
  const R1 = [-a, h, 0], R2 = [a, h, 0], E1 = [-e, h, 0], E2 = [e, h, 0];
  const t = [], t2 = [];
  const tri = (arr, p, q, s) => arr.push(...p, ...q, ...s);
  tri(t, [-a, 0, b], [a, 0, b], R2); tri(t, [-a, 0, b], R2, R1);
  tri(t, [a, 0, -b], [-a, 0, -b], R1); tri(t, [a, 0, -b], R1, R2);
  tri(t2, [-e, 0, -b], [-e, 0, b], E1); tri(t2, [e, 0, b], [e, 0, -b], E2);
  return [roofGeo(t, roofC, true), roofGeo(t2, wallC)];
}
/** Telhado de quatro águas (pirâmide) cobrindo um retângulo w × d. */
function pyramid(g, w, d, h, m, x, y, z) {
  const r = Math.hypot(w, d) / 2;
  const mesh = cone(g, r, h, m, x, y + h / 2, z, 4);
  mesh.rotation.y = Math.PI / 4;
  mesh.scale.set((w / 2) / (r / Math.SQRT2), 1, (d / 2) / (r / Math.SQRT2));
  return mesh;
}
/** Telhado de duas águas: cumeeira ao longo de Z. */
function gableGeo(w, h, d) {
  const a = w / 2, b = d / 2;
  const pos = [
    -a, 0, b, 0, h, b, 0, h, -b, -a, 0, b, 0, h, -b, -a, 0, -b,
    a, 0, -b, 0, h, -b, 0, h, b, a, 0, -b, 0, h, b, a, 0, b,
    -a, 0, b, a, 0, b, 0, h, b,
    a, 0, -b, -a, 0, -b, 0, h, -b,
  ];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
  geo.computeVertexNormals();
  return tileShade(geo, new THREE.Color(0xb5503a));
}

function signTexture(text, accent) {
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 128;
  const c = cv.getContext('2d');
  const col = '#' + new THREE.Color(accent).getHexString();
  c.fillStyle = col; c.fillRect(0, 0, 512, 128);
  c.strokeStyle = 'rgba(255,255,255,0.85)'; c.lineWidth = 8; c.strokeRect(10, 10, 492, 108);
  c.fillStyle = '#ffffff';
  c.font = '900 72px ui-rounded, "Arial Rounded MT Bold", Arial, sans-serif';
  c.textAlign = 'center'; c.textBaseline = 'middle';
  let size = 72;
  while (c.measureText(text).width > 440 && size > 30) { size -= 4; c.font = `900 ${size}px ui-rounded, "Arial Rounded MT Bold", Arial, sans-serif`; }
  c.fillText(text, 256, 68);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export class Buildings {
  constructor(grid, island = null) {
    this.island = island;              // no celular: só a ilha atual é construída
    this.group = new THREE.Group();
    this.walls = [];
    this.windowMat = std({ color: 0xa9dcf5, roughness: 0.08, metalness: 0.35, emissive: 0xffd98a, emissiveIntensity: 0 });
    night.mats.push({ m: this.windowMat, day: 0.05, night: 0.95 });
    this.frameMat = mat(0xffffff, { roughness: 0.55 });
    this.windowDim = std({ color: 0x5d7f95, roughness: 0.1, metalness: 0.4, emissive: 0xffd98a, emissiveIntensity: 0 });
    night.mats.push({ m: this.windowDim, day: 0, night: 0.12 });
    // Paredes: reboco texturizado; a cor do reboco e do acabamento vai nos vértices
    this.wallMat = std({ color: 0xffffff, vertexColors: true, map: plasterTex(), roughness: 0.95 }, { wall: true });
    this._floors();
    this._walls(grid);
    this._doors(grid);
    this._signs();
    this._decor();
    this._roofs();
  }

  /** Telhados: aparecem quando o jogador está longe e somem (subindo) quando ele entra ou fica atrás do prédio. */
  _roofs() {
    this.roofMat = std({ vertexColors: true, roughness: 0.9 });
    this.roofs = [];
    const C = (hex) => new THREE.Color(hex);
    const rnd = lcg(4242);
    for (const lot of LOTS) {
      const s = lot.shell;
      if (!s || s.closed) continue;
      if (this.island && lot.island !== this.island) continue;
      const w = s.x1 - s.x0 + 1, d = s.z1 - s.z0 + 1;
      const style = styleOf(lot);
      const wallC = C(style.wall), trimC = C(0xfdfbf7);
      const roofC = C(style.roof != null ? style.roof : 0xaeb4bb);
      const parts = [];
      const kind = lot.roof || 'flat';
      if (kind === 'gable') {
        const alongX = w >= d, h = 3.3 * K, ov = 0.55 * K;
        const [r1, r2] = alongX ? gableRoof(w, d, h, ov, roofC, wallC) : gableRoof(d, w, h, ov, roofC, wallC);
        for (const g of [r1, r2]) { if (!alongX) g.rotateY(Math.PI / 2); g.translate(0, TALL, 0); }
        parts.push(r1, r2);
        const L = (alongX ? w : d) + ov * 2, Wd = (alongX ? d : w) + ov * 2;
        parts.push(colorBox(L + 0.06, 0.16, 0.1, trimC, 0, TALL + 0.02, Wd / 2), colorBox(L + 0.06, 0.16, 0.1, trimC, 0, TALL + 0.02, -Wd / 2));
        parts.push(colorBox(alongX ? L : 0.22, 0.14, alongX ? 0.22 : L, C(0x8d8f94), 0, TALL + h + 0.03, 0));
        if (rnd() < 0.6) {      // chaminé
          const cx = (rnd() - 0.5) * L * 0.5, cz = (rnd() < 0.5 ? -1 : 1) * Wd * 0.2;
          parts.push(colorBox(0.8 * K, h * 0.75, 0.8 * K, C(0xa45a3d), alongX ? cx : cz, TALL + h * 0.55, alongX ? cz : cx));
          parts.push(colorBox(0.96 * K, 0.14, 0.96 * K, C(0x6b7280), alongX ? cx : cz, TALL + h * 0.95, alongX ? cz : cx));
        }
      } else if (kind === 'thatch') {
        const ov = 0.9 * K, alongX = w >= d;
        const h = 2.9 * K;
        const g1 = alongX ? hipGeo(w + ov * 2, d + ov * 2, h, roofC) : hipGeo(d + ov * 2, w + ov * 2, h, roofC);
        if (!alongX) g1.rotateY(Math.PI / 2);
        g1.translate(0, TALL, 0);
        const g2 = alongX ? hipGeo((w + ov * 2) * 0.55, (d + ov * 2) * 0.55, h * 0.62, C(roofC).multiplyScalar(0.86)) : hipGeo((d + ov * 2) * 0.55, (w + ov * 2) * 0.55, h * 0.62, C(roofC).multiplyScalar(0.86));
        if (!alongX) g2.rotateY(Math.PI / 2);
        g2.translate(0, TALL + h * 0.45, 0);
        parts.push(g1, g2);
        parts.push(colorBox(w + ov * 2 - 0.2, 0.14, d + ov * 2 - 0.2, C(0x8a6a42), 0, TALL + 0.02, 0));       // forro de bambu
      } else if (kind === 'tile') {
        const ov = 0.6 * K, alongX = w >= d, h = 2.0 * K;
        const g1 = alongX ? hipGeo(w + ov * 2, d + ov * 2, h, roofC) : hipGeo(d + ov * 2, w + ov * 2, h, roofC);
        if (!alongX) g1.rotateY(Math.PI / 2);
        g1.translate(0, TALL, 0);
        parts.push(g1);
        const L = (alongX ? w : d) + ov * 2, Wd = (alongX ? d : w) + ov * 2;
        parts.push(colorBox(alongX ? L : 0.3, 0.14, alongX ? 0.3 : L, C(roofC).multiplyScalar(0.8), 0, TALL + h + 0.02, 0));
        parts.push(colorBox(L - 0.1, 0.12, 0.12, trimC, 0, TALL + 0.02, Wd / 2), colorBox(L - 0.1, 0.12, 0.12, trimC, 0, TALL + 0.02, -Wd / 2));
        parts.push(colorBox(0.12, 0.12, Wd - 0.1, trimC, L / 2, TALL + 0.02, 0), colorBox(0.12, 0.12, Wd - 0.1, trimC, -L / 2, TALL + 0.02, 0));
      } else {
        // laje com platibanda e objetos de cobertura
        const ov = 0.25 * K, W2 = w + ov * 2, D2 = d + ov * 2, y = TALL;
        const deck = lot.type === 'house' ? C(0xb98a56) : roofC;
        parts.push(colorBox(W2, 0.2 * K, D2, deck, 0, y + 0.1 * K, 0));
        const ph = 0.5 * K, pc = lot.type === 'house' ? wallC : C(style.accent || 0x6b7280);
        parts.push(colorBox(W2, ph, 0.2 * K, pc, 0, y + 0.2 * K + ph / 2, D2 / 2 - 0.1), colorBox(W2, ph, 0.2 * K, pc, 0, y + 0.2 * K + ph / 2, -D2 / 2 + 0.1));
        parts.push(colorBox(0.2 * K, ph, D2 - 0.4 * K, pc, W2 / 2 - 0.1, y + 0.2 * K + ph / 2, 0), colorBox(0.2 * K, ph, D2 - 0.4 * K, pc, -W2 / 2 + 0.1, y + 0.2 * K + ph / 2, 0));
        // volume de escada, caixa d'água e ar-condicionado
        const bx = (rnd() - 0.5) * (W2 - 5 * K), bz = (rnd() - 0.5) * (D2 - 5 * K);
        parts.push(colorBox(2.2 * K, 2.0 * K, 2.4 * K, wallC, bx, y + 1.2 * K, bz), colorBox(2.4 * K, 0.14 * K, 2.6 * K, roofC, bx, y + 2.27 * K, bz));
        if (lot.type !== 'house') {
          parts.push(colorBox(1.1 * K, 0.7 * K, 0.8 * K, C(0xd5d9de), -bx * 0.7, y + 0.55 * K, -bz * 0.7), colorBox(0.9 * K, 0.06 * K, 0.6 * K, C(0x6b7280), -bx * 0.7, y + 0.92 * K, -bz * 0.7));
          const tank = new THREE.CylinderGeometry(0.7 * K, 0.7 * K, 1.3 * K, 12).toNonIndexed();
          tank.translate(bx * 0.6, y + 1.05 * K, -bz * 0.8);
          const n = tank.attributes.position.count, col = new Float32Array(n * 3), tc = C(0x7fb7e6);
          for (let i = 0; i < n; i++) { col[i * 3] = tc.r; col[i * 3 + 1] = tc.g; col[i * 3 + 2] = tc.b; }
          tank.setAttribute('color', new THREE.BufferAttribute(col, 3));
          parts.push(tank);
        } else {
          for (let i = 0; i < 3; i++) {      // floreiras do terraço
            const fx = -W2 / 2 + 1.4 * K + i * 1.5 * K, fz = D2 / 2 - 1.1 * K;
            parts.push(colorBox(1.1 * K, 0.4 * K, 0.5 * K, C(0x8d6e63), fx, y + 0.4 * K, fz), colorBox(1.0 * K, 0.3 * K, 0.4 * K, C(0x3f9a58), fx, y + 0.72 * K, fz));
          }
        }
      }
      const mesh = new THREE.Mesh(mergeGeos(parts), this.roofMat);
      mesh.position.set(s.x0 + w / 2, 0, s.z0 + d / 2);
      mesh.castShadow = true; mesh.receiveShadow = true;
      this.group.add(mesh);
      const ov = kind === 'flat' ? 0.3 : 0.7;
      const top = kind === 'flat' ? TALL + 1.0 : TALL + ROOF_H;
      this.roofs.push({
        lot, mesh, k: 0, isHouse: lot.type === 'house',
        box: new THREE.Box3(new THREE.Vector3(s.x0 - ov, TALL - 0.1, s.z0 - ov), new THREE.Vector3(s.x1 + 1 + ov, top, s.z1 + 1 + ov)),
      });
    }
  }

  _floor(tg, x0, z0, x1, z1, kind, y = 0.02) {
    const w = x1 - x0 + 1, h = z1 - z0 + 1;
    const geo = new THREE.PlaneGeometry(w, h);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * h);
    const m = new THREE.Mesh(geo, floorMaterial(kind));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x0 + w / 2, y, z0 + h / 2);
    m.receiveShadow = true;
    tg.add(m);
  }

  _floors() {
    const tg = new THREE.Group();
    for (const lot of LOTS) {
      const s = lot.shell;
      if (!s || s.closed) continue;
      if (this.island && lot.island !== this.island) continue;
      const style = styleOf(lot);
      const rooms = s.rooms && s.rooms.length ? s.rooms : [{ x0: s.x0, z0: s.z0, x1: s.x1, z1: s.z1, floor: 'style' }];
      for (const r of rooms) {
        const kind = r.floor === 'style' ? style.floor : r.floor;
        this._floor(tg, r.x0, r.z0, r.x1, r.z1, kind, kind === 'bath' ? 0.03 : 0.02);
      }
      // Soleira da porta
      for (const d of s.doors) {
        const c = d.cells[0], n = d.cells.length;
        const horizontal = d.side === 'N' || d.side === 'S';
        const z = d.side === 'N' ? s.z0 : d.side === 'S' ? s.z1 + 1 : c + 0.5;
        const x = d.side === 'W' ? s.x0 : d.side === 'E' ? s.x1 + 1 : c + n / 2;
        const m = rbox(tg, horizontal ? n : 0.9, 0.03, horizontal ? 0.9 : n, mat(styleOf(lot).accent), x, 0.025, z, 0.01);
        m.castShadow = false;
      }
    }
    tg.updateMatrixWorld(true);
    for (const m of mergeWorld(tg.children)) this.group.add(m);
  }

  _walls(grid) {
    const runs = wallRuns(grid);
    const winGeo = new THREE.BoxGeometry(0.72, 1.0 * K, 0.2);
    const frameGeo = new THREE.BoxGeometry(0.86, 1.14 * K, 0.19);
    const barV = new THREE.BoxGeometry(0.04, 1.0 * K, 0.215);
    const barH = new THREE.BoxGeometry(0.72, 0.04 * K, 0.215);
    const sillGeo = new THREE.BoxGeometry(0.94, 0.05 * K, 0.3);
    const byN = new Map();
    const bucket = (n) => { let b = byN.get(n); if (!b) { b = { walls: [], extras: [] }; byN.set(n, b); } return b; };
    // Janelas e cortinas: a geometria é criada para paredes ao longo de X e girada nas paredes ao longo de Z
    const at = (geo, material, x, y, z, vertical) => {
      const m = new THREE.Mesh(geo, material);
      m.matrixAutoUpdate = false;
      if (vertical) m.matrixWorld.makeRotationY(Math.PI / 2).setPosition(x, y, z);
      else m.matrixWorld.makeTranslation(x, y, z);
      return m;
    };
    const tintGeo = (geo, color, k = 1) => {
      const g = geo.clone();
      const n = g.attributes.position.count, col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { col[i * 3] = color.r * k; col[i * 3 + 1] = color.g * k; col[i * 3 + 2] = color.b * k; }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      return g;
    };
    this.curtainMat = std({ vertexColors: true, roughness: 1 });
    const curtainL = new THREE.BoxGeometry(0.2, 1.25 * K, 0.04).translate(0.44, 0, 0);
    const curtainR = new THREE.BoxGeometry(0.2, 1.25 * K, 0.04).translate(-0.44, 0, 0);
    const rodGeo = new THREE.BoxGeometry(1.14, 0.035 * K, 0.035);
    for (const r of runs) {
      const len = r.b - r.a + 1;
      const mid = (r.a + r.b + 1) / 2;
      const px = r.o === 'H' ? mid : r.line, pz = r.o === 'H' ? r.line : mid;
      // Descobre o lote pelo lado interno da parede
      let lot = null;
      if (r.n === 4) lot = findLotAt(px + 0.5, pz + 0.5) || findLotAt(px - 0.5, pz - 0.5);
      else lot = findLotAt(px - NX[r.n] * 0.5, pz - NZ[r.n] * 0.5);
      if (!lot || !lot.shell || lot.shell.closed) continue;
      if (this.island && lot.island !== this.island) continue;
      const color = styleOf(lot).wall;
      const vertical = r.o === 'V';
      const trim = new THREE.Color(lot.type === 'house' ? 0xffffff : 0xf4f6f8);
      // Parede (altura unitária, escalada depois) + rodapé + topo numa geometria só
      const L = len + 0.16;
      const wall = colorBox(L, 1, 0.16, new THREE.Color(color), 0, 0.5, 0);
      const uv = wall.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * L * 0.5, uv.getY(i) * TALL * 0.5);
      const geo = mergeGeos([wall, colorBox(L + 0.02, 0.09 / TALL, 0.2, trim, 0, 0.045 / TALL, 0), colorBox(L + 0.04, 0.014 / TALL, 0.22, trim, 0, 1 + 0.007 / TALL, 0)]);
      const b = bucket(r.n);
      const wm = new THREE.Mesh(geo, this.wallMat);
      wm.matrixAutoUpdate = false;
      wm.matrixWorld.makeRotationY(r.o === 'H' ? 0 : Math.PI / 2).setPosition(px, 0, pz);
      b.walls.push(wm);
      if (r.n !== 4 && len >= 2) {
        for (let i = 0; i < len; i++) {
          if (i % 2 !== 1) continue;
          const off = i + 0.5 - len / 2;
          const wx = r.o === 'H' ? px + off : px, wz = r.o === 'H' ? pz : pz - off;
          b.extras.push(at(winGeo, this.windowMat, wx, 1.55 * K, wz, vertical));
          b.extras.push(at(frameGeo, this.frameMat, wx, 1.55 * K, wz, vertical));
          b.extras.push(at(barV, this.frameMat, wx, 1.55 * K, wz, vertical));
          b.extras.push(at(barH, this.frameMat, wx, 1.6 * K, wz, vertical));
          b.extras.push(at(sillGeo, this.frameMat, wx, 0.955 * K, wz, vertical));
          // Persianas (casas) e floreira sob a janela
          if (lot.type === 'house') {
            const sc = new THREE.Color(styleOf(lot).accent || 0xe76f51);
            const shGeo = new THREE.BoxGeometry(0.92, 1.18 * K, 0.06);
            const shL = shGeo.clone().translate(0.48, 0, 0), shR = shGeo.clone().translate(-0.48, 0, 0);
            b.extras.push(at(tintGeo(shL, sc, 0.9), this.curtainMat, wx, 1.58 * K, wz, vertical));
            b.extras.push(at(tintGeo(shR, sc, 0.82), this.curtainMat, wx, 1.58 * K, wz, vertical));
            const fb = new THREE.BoxGeometry(1.0, 0.22 * K, 0.3);
            b.extras.push(at(tintGeo(fb, sc, 0.85), this.curtainMat, wx, 0.66 * K, wz, vertical));
          }
          // Cortinas do lado de dentro
          const ix = -NX[r.n] * 0.13, iz = -NZ[r.n] * 0.13;
          const cc = new THREE.Color(styleOf(lot).accent || 0xe76f51);
          b.extras.push(at(tintGeo(curtainL, cc), this.curtainMat, wx + ix, 1.6 * K, wz + iz, vertical));
          b.extras.push(at(tintGeo(curtainR, cc, 0.82), this.curtainMat, wx + ix, 1.6 * K, wz + iz, vertical));
          b.extras.push(at(rodGeo, this.frameMat, wx + ix, 2.25 * K, wz + iz, vertical));
        }
      }
    }

    for (const [n, b] of byN) {
      const [mesh] = mergeWorld(b.walls);
      mesh.matrixAutoUpdate = true;
      mesh.scale.set(1, TALL, 1);
      mesh.castShadow = true; mesh.receiveShadow = true;
      const extras = new THREE.Group();
      for (const m of mergeWorld(b.extras)) extras.add(m);
      this.group.add(mesh, extras);
      this.walls.push({ mesh, extras, n, h: TALL });
    }
  }

  _doors(grid) {
    const lantern = glowMat(0xffe2a8, 0.2, 1.6);
    const byN = new Map();
    for (const d of doorEdges(grid)) {
      const px = d.o === 'H' ? d.c + 0.5 : d.line, pz = d.o === 'H' ? d.line : d.c + 0.5;
      let lot = null;
      if (d.n === 4) lot = findLotAt(px + 0.5, pz + 0.5) || findLotAt(px - 0.5, pz - 0.5);
      else lot = findLotAt(px - NX[d.n] * 0.5, pz - NZ[d.n] * 0.5);
      if (!lot || !lot.shell || lot.shell.closed || d.n === 4) continue;
      if (this.island && lot.island !== this.island) continue;
      const g = new THREE.Group();
      g.position.set(px, 0, pz);
      g.rotation.y = d.o === 'H' ? 0 : Math.PI / 2;
      const color = styleOf(lot).accent;
      const am = mat(color, { roughness: 0.6 });
      rbox(g, 0.12, TALL, 0.22, am, -0.5, TALL / 2, 0, 0.02);
      rbox(g, 0.12, TALL, 0.22, am, 0.5, TALL / 2, 0, 0.02);
      rbox(g, 1.14, 0.16 * K, 0.22, am, 0, TALL - 0.08 * K, 0, 0.02);
      // Degrau de entrada e bandeira com janela basculante
      rbox(g, 1.5, 0.12 * K, 0.5, mat(0xb8b2a5, { roughness: 0.9 }), 0, 0.06 * K, 0.32, 0.02).castShadow = false;
      rbox(g, 1.3, 0.1 * K, 0.26, mat(styleOf(lot).accent, { roughness: 0.6 }), 0, TALL + 0.05 * K, 0.02, 0.02);
      rbox(g, 0.7, 0.45 * K, 0.14, this.windowMat, 0, TALL + 0.3 * K, 0.03, 0.02);
      // Lanterna do lado de fora
      const out = d.o === 'H' ? NZ[d.n] : NX[d.n];
      rbox(g, 0.16, 0.12 * K, 0.1, lantern, 0, TALL - 0.08 * K, out * 0.14, 0.02).castShadow = false;
      g.updateMatrixWorld(true);
      let list = byN.get(d.n);
      if (!list) { list = []; byN.set(d.n, list); }
      for (const c of g.children) {
        const m = new THREE.Mesh(c.geometry, c.material);
        m.matrixAutoUpdate = false;
        m.matrixWorld.copy(c.matrixWorld);
        m.castShadow = c.castShadow; m.receiveShadow = c.receiveShadow;
        list.push(m);
      }
    }
    for (const [n, list] of byN) {
      const extras = new THREE.Group();
      for (const m of mergeWorld(list)) extras.add(m);
      this.group.add(extras);
      this.walls.push({ mesh: null, extras, n, h: TALL, isDoor: true });
    }
  }

  _signs() {
    for (const lot of LOTS) {
      if (!lot.sign) continue;
      if (this.island && lot.island !== this.island) continue;
      const faceS = lot.face === 'S' || (!lot.face && lot.z < 45);
      const g = new THREE.Group();
      const x = lot.door.x + 2.6 * K;
      const z = faceS ? lot.z + lot.h - 0.5 * K : lot.z + 0.5 * K;
      g.position.set(x, 0, z);
      g.rotation.y = faceS ? 0 : Math.PI;
      const pm = mat(0x5a4a3f, { roughness: 0.7 });
      for (const sx of [-1.15 * K, 1.15 * K]) {
        rbox(g, 0.1, 2.3 * K, 0.1, pm, sx, 1.15 * K, 0, 0.02);
        sph(g, 0.07, pm, sx, 2.32 * K, 0);
      }
      const tex = signTexture(lot.sign, lot.colors ? lot.colors.accent : 0x2a9d8f);
      const face = std({ map: tex, roughness: 0.5 });
      face.userData.keepUV = true;
      const board = new THREE.Mesh(new THREE.BoxGeometry(2.7 * K, 0.7 * K, 0.1), [pm, pm, pm, pm, face, face]);
      board.position.set(0, 2.35 * K, 0);
      board.castShadow = true;
      g.add(board);
      this.group.add(g);
    }
  }

  // ───────── Prédios decorativos (fechados): torres, casarões, igreja e faróis
  _decor() {
    const dg = new THREE.Group();
    const rnd = lcg(991);
    for (const lot of LOTS) {
      if (!lot.decor) continue;
      if (this.island && lot.island !== this.island) continue;
      const s = lot.shell, f = lot.facade || {};
      const w = s.x1 - s.x0 + 1, d = s.z1 - s.z0 + 1;
      const g = new THREE.Group();
      g.position.set(s.x0 + w / 2, 0, s.z0 + d / 2);
      dg.add(g);
      const sd = lot.face === 'S' ? 1 : -1;       // lado da porta
      if (f.kind === 'lighthouse') this._lighthouse(g, sd);
      else if (f.kind === 'tower') this._tower(g, w, d, f, sd, rnd);
      else if (f.kind === 'church') this._church(g, w, d, f, sd);
      else this._colonial(g, w, d, f, sd, rnd);
    }
    mergeStatic(dg);
    this.group.add(dg);
  }

  _tower(g, w, d, f, sd, rnd) {
    const FH = 2.9 * K, floors = f.floors || 12;
    const bw = w - 1.2 * K, bd = d - 1.2 * K, h = floors * FH + 1.2 * K;
    const style = f.style || 'glass';
    const acc = mat(f.accent || 0x2d3748, { roughness: 0.55 });
    const body = style === 'glass' ? mat(f.color, { roughness: 0.14, metalness: 0.55 }) : plaster(f.color);
    rbox(g, bw, h, bd, body, 0, h / 2, 0, 0.08);
    rbox(g, bw + 0.12 * K, 3.5 * K, bd + 0.12 * K, acc, 0, 1.75 * K, 0, 0.05);                       // térreo
    rbox(g, bw + 0.5 * K, 0.8 * K, bd + 0.5 * K, plaster(0x8f959c), 0, 0.4 * K, 0, 0.06);            // plinto de base
    const y0 = 1.0 * K;
    if (style === 'glass') {
      // faixas de janelas por andar com divisores (mullions) — visual de cortina de vidro
      for (let fl = 1; fl < floors; fl++) {
        const y = fl * FH + y0;
        for (let side = 0; side < 4; side++) {
          const m = rnd() < 0.55 ? this.windowMat : this.windowDim;
          const inset = 0.03;
          if (side < 2) {
            box(g, bw - 1.2 * K, 1.5 * K, 0.06, m, 0, y, (side ? -1 : 1) * (bd / 2 + inset));
            for (let nx = -bw / 2 + 1.4 * K; nx <= bw / 2 - 1.4 * K; nx += 2.2 * K) {
              box(g, 0.05, 1.5 * K, 0.09, this.frameMat, nx, y, (side ? -1 : 1) * (bd / 2 + 0.045));
            }
          } else {
            box(g, 0.06, 1.5 * K, bd - 1.2 * K, m, (side === 2 ? 1 : -1) * (bw / 2 + inset), y, 0);
            for (let nz = -bd / 2 + 1.4 * K; nz <= bd / 2 - 1.4 * K; nz += 2.2 * K) {
              box(g, 0.09, 1.5 * K, 0.05, this.frameMat, (side === 2 ? 1 : -1) * (bw / 2 + 0.045), y, nz);
            }
          }
        }
        box(g, bw - 1.2 * K, 0.06, 0.06, this.frameMat, 0, y - 0.78 * K, (bd / 2) + 0.045);
        box(g, bw - 1.2 * K, 0.06, 0.06, this.frameMat, 0, y - 0.78 * K, -(bd / 2) - 0.045);
        box(g, 0.06, 0.06, bd - 1.2 * K, this.frameMat, (bw / 2) + 0.045, y - 0.78 * K, 0);
        box(g, 0.06, 0.06, bd - 1.2 * K, this.frameMat, -(bw / 2) - 0.045, y - 0.78 * K, 0);
      }
    } else {
      const cx = Math.max(2, Math.floor(bw / 2.4)), cz = Math.max(2, Math.floor(bd / 2.4));
      for (let fl = 1; fl < floors; fl++) {
        const y = fl * FH + y0;
        for (let c = 0; c < cx; c++) for (const side of [1, -1]) {
          box(g, 1.1, 1.5 * K, 0.08, rnd() < 0.5 ? this.windowMat : this.windowDim, -bw / 2 + (c + 0.5) * (bw / cx), y, side * (bd / 2 + 0.02));
        }
        for (let c = 0; c < cz; c++) for (const side of [1, -1]) {
          box(g, 0.08, 1.5 * K, 1.1, rnd() < 0.5 ? this.windowMat : this.windowDim, side * (bw / 2 + 0.02), y, -bd / 2 + (c + 0.5) * (bd / cz));
        }
      }
      if (style === 'concrete') for (let fl = 2; fl < floors; fl += 2) rbox(g, bw + 0.1, 0.16, bd + 0.1, acc, 0, fl * FH - 0.5 * K, 0, 0.03);
    }
    // topo
    rbox(g, bw + 0.3 * K, 0.5 * K, bd + 0.3 * K, acc, 0, h + 0.25 * K, 0, 0.05);
    rbox(g, bw * 0.4, 2.2 * K, bd * 0.4, plaster(0xb9bec4), -bw * 0.15, h + 1.6 * K, bd * 0.1, 0.06);
    cyl(g, 0.05, 0.08, 6, metal(0x9aa5ad), bw * 0.3, h + 3.5 * K, -bd * 0.25, 6);
    sph(g, 0.17, glowMat(0xff3b30, 0.4, 2.4), bw * 0.3, h + 6.6 * K, -bd * 0.25, 1, 1, 1, true);
    // entrada
    rbox(g, 3.2 * K, 2.6 * K, 0.3, mat(0x1f2937, { roughness: 0.3, metalness: 0.5 }), 0, 1.3 * K, sd * (bd / 2 + 0.12), 0.04);
    rbox(g, 4.4 * K, 0.18, 1.7 * K, acc, 0, 2.9 * K, sd * (bd / 2 + 0.75), 0.04);
  }

  _colonial(g, w, d, f, sd, rnd) {
    const FH = 3.1 * K, floors = f.floors || 2, h = floors * FH + 0.4 * K;
    const bw = w - 0.6 * K, bd = d - 1.2 * K;
    const trim = mat(0xfdf8ee, { roughness: 0.7 }), acc = mat(f.accent || 0x6a994e, { roughness: 0.6 });
    rbox(g, bw, h, bd, plaster(f.color), 0, h / 2, 0, 0.06);
    rbox(g, bw + 0.12 * K, 0.7 * K, bd + 0.12 * K, plaster(0xd9d2c5), 0, 0.35 * K, 0, 0.04);
    rbox(g, bw + 0.3 * K, 0.22 * K, bd + 0.3 * K, trim, 0, h + 0.05 * K, 0, 0.04);
    pyramid(g, bw + 0.8 * K, bd + 0.8 * K, 2.1 * K, mat(0xb5503a, { roughness: 0.85 }), 0, h + 0.16 * K, 0);
    const cols = Math.max(2, Math.floor(bw / 2.3));
    for (let fl = 0; fl < floors; fl++) for (let c = 0; c < cols; c++) {
      const x = -bw / 2 + (c + 0.5) * (bw / cols), y = fl * FH + 1.6 * K;
      if (fl === 0 && c === Math.floor(cols / 2)) {
        rbox(g, 1.25 * K, 2.3 * K, 0.16, acc, x, 1.15 * K, sd * (bd / 2 + 0.04), 0.05);
        rbox(g, 1.7 * K, 0.16, 0.5 * K, trim, x, 2.45 * K, sd * (bd / 2 + 0.2), 0.03);
      } else {
        rbox(g, 1.3 * K, 1.8 * K, 0.14, trim, x, y, sd * (bd / 2 + 0.03), 0.04);
        box(g, 0.95 * K, 1.45 * K, 0.16, rnd() < 0.45 ? this.windowMat : this.windowDim, x, y, sd * (bd / 2 + 0.04));
        box(g, 0.3 * K, 1.5 * K, 0.06, acc, x - 0.68 * K, y, sd * (bd / 2 + 0.07));
        box(g, 0.3 * K, 1.5 * K, 0.06, acc, x + 0.68 * K, y, sd * (bd / 2 + 0.07));
      }
    }
    const cz = Math.max(2, Math.floor(bd / 2.8));
    for (let fl = 0; fl < floors; fl++) for (let c = 0; c < cz; c++) for (const side of [1, -1]) {
      box(g, 0.16, 1.45 * K, 0.95, rnd() < 0.4 ? this.windowMat : this.windowDim, side * (bw / 2 + 0.03), fl * FH + 1.6 * K, -bd / 2 + (c + 0.5) * (bd / cz));
    }
  }

  _church(g, w, d, f, sd) {
    const wall = plaster(f.color || 0xfff8ec), acc = mat(f.accent || 0x5b8fb9, { roughness: 0.6 });
    const roofM = mat(0xb5503a, { roughness: 0.85 });
    const bw = w - 4.6 * K, bd = d - 1.6 * K, h = 7.6 * K, nx = 1.3 * K;
    rbox(g, bw, h, bd, wall, nx, h / 2, 0, 0.06);
    rbox(g, bw + 0.3 * K, 0.8 * K, bd + 0.3 * K, plaster(0xd9d2c5), nx, 0.4 * K, 0, 0.04);
    add(g, gableGeo(bw + 0.8 * K, 3.4 * K, bd + 0.8 * K), roofM, nx, h, 0);
    // porta, rosácea e janelas
    const fz = sd * (bd / 2 + 0.04);
    rbox(g, 2.2 * K, 3.4 * K, 0.2, acc, nx, 1.7 * K, fz, 0.08);
    rbox(g, 2.9 * K, 0.22 * K, 0.6, mat(0xfdf8ee, { roughness: 0.7 }), nx, 3.6 * K, sd * (bd / 2 + 0.25), 0.04);
    const rose = cyl(g, 1.0 * K, 1.0 * K, 0.14, this.windowMat, nx, 5.6 * K, fz, 20);
    rose.rotation.x = Math.PI / 2;
    const ringM = cyl(g, 1.18 * K, 1.18 * K, 0.1, mat(0xfdf8ee, { roughness: 0.7 }), nx, 5.6 * K, fz - sd * 0.03, 20);
    ringM.rotation.x = Math.PI / 2;
    const nz = Math.max(2, Math.floor(bd / 3));
    for (let i = 0; i < nz; i++) for (const side of [1, -1]) {
      const z = -bd / 2 + (i + 0.5) * (bd / nz);
      rbox(g, 0.16, 3.0 * K, 1.0, mat(0xfdf8ee, { roughness: 0.7 }), nx + side * (bw / 2 + 0.02), 3.9 * K, z, 0.04);
      box(g, 0.2, 2.6 * K, 0.7, this.windowMat, nx + side * (bw / 2 + 0.03), 3.9 * K, z);
    }
    // torre do sino
    const tx = -w / 2 + 1.9 * K, tz = sd * (d / 2 - 1.9 * K), th = 13.5 * K;
    rbox(g, 3.2 * K, th, 3.2 * K, wall, tx, th / 2, tz, 0.06);
    rbox(g, 3.5 * K, 0.25 * K, 3.5 * K, mat(0xfdf8ee, { roughness: 0.7 }), tx, th * 0.72, tz, 0.04);
    for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) box(g, ox ? 0.12 : 1.1 * K, 1.9 * K, oz ? 0.12 : 1.1 * K, mat(0x2d3748, { roughness: 0.6 }), tx + ox * 1.6 * K, th - 1.6 * K, tz + oz * 1.6 * K);
    pyramid(g, 3.9 * K, 3.9 * K, 3.2 * K, roofM, tx, th, tz);
    const gold = metal(0xe9c46a, { roughness: 0.35 });
    box(g, 0.14, 1.5 * K, 0.14, gold, tx, th + 3.2 * K + 0.75 * K, tz);
    box(g, 0.8 * K, 0.14, 0.14, gold, tx, th + 3.2 * K + 0.95 * K, tz);
  }

  _lighthouse(g, sd) {
    const white = plaster(0xfdfbf7), red = mat(0xd64545, { roughness: 0.7 });
    cyl(g, 1.2 * K, 1.55 * K, 2.2 * K, plaster(0xd9d2c5), 0, 1.1 * K, 0, 16);
    const H = 9 * K, seg = H / 5;
    for (let i = 0; i < 5; i++) cyl(g, (1.15 - (i + 1) * 0.1) * K, (1.15 - i * 0.1) * K, seg, i % 2 ? red : white, 0, (2.2 + (i + 0.5) * seg), 0, 16);
    const top = (2.2 + H);
    cyl(g, 1.3 * K, 1.3 * K, 0.18 * K, mat(0x2d3748, { roughness: 0.6 }), 0, top + 0.09 * K, 0, 16);
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; cyl(g, 0.03, 0.03, 0.6 * K, mat(0x2d3748), Math.cos(a) * 1.22 * K, top + 0.48 * K, Math.sin(a) * 1.22 * K, 5); }
    cyl(g, 0.62 * K, 0.62 * K, 1.2 * K, glowMat(0xfff1b8, 0.35, 2.6), 0, top + 0.78 * K, 0, 12);
    cone(g, 0.9 * K, 0.95 * K, red, 0, top + 1.85 * K, 0, 12);
    sph(g, 0.12, metal(0xe9c46a), 0, top + 2.4 * K, 0, 1, 1, 1, true);
    rbox(g, 0.8 * K, 1.7 * K, 0.14, mat(0x5a4a3f, { roughness: 0.6 }), 0, 0.85 * K, sd * 1.52 * K, 0.03);
  }

  /** Ajusta a altura das paredes conforme a direção da câmera. */
  update(camYaw, dt, cam = null, focus = null) {
    const cx = Math.sin(camYaw), cz = Math.cos(camYaw);
    const k = 1 - Math.exp(-dt * 9);
    for (const w of this.walls) {
      let target;
      if (w.n === 4) target = INNER;
      else {
        const dot = NX[w.n] * cx + NZ[w.n] * cz;
        target = TALL + (LOW - TALL) * smooth(-0.02, 0.45, dot);   // de frente para a câmera: parede baixa
      }
      w.h += (target - w.h) * k;
      if (w.mesh) w.mesh.scale.y = w.h;
      // Janelas só aparecem quando a parede está alta o suficiente (proporcional a K).
      w.extras.visible = w.h > 1.2 * K;
    }
    // Telhados
    let occl = false;
    if (cam && focus) {
      occl = true;
      _ray.origin.copy(cam);
      _ray.direction.set(focus.x - cam.x, 1.0 - cam.y, focus.z - cam.z);
      _rayLen = _ray.direction.length();
      _ray.direction.multiplyScalar(1 / _rayLen);
    }
    for (const r of this.roofs) {
      let hide = false;
      const s = r.lot.shell;
      if (focus) {
        // Dentro da casa: o envelope cobre a área de paredes + a área de entrada,
        // para o telhado sumir assim que o jogador entrar (mesmo na porta).
        if (focus.x > s.x0 - 1.0 && focus.x < s.x1 + 2.0 && focus.z > s.z0 - 1.0 && focus.z < s.z1 + 2.0) hide = true;
        else if (!r.isHouse && focus.x > s.x0 - 9 && focus.x < s.x1 + 10 && focus.z > s.z0 - 9 && focus.z < s.z1 + 10) hide = true;   // perto de um comércio: corte aberto
        else if (occl && _ray.intersectBox(r.box, _hit) && _hit.distanceTo(cam) < _rayLen - 0.3) hide = true;                      // o telhado esconde o jogador
      }
      r.k += ((hide ? 1 : 0) - r.k) * (1 - Math.exp(-dt * 10));
      if (r.k < 0.01) r.k = 0;
      r.mesh.visible = r.k < 0.97;
      // O telhado sobe proporcional à altura (dollhouse): com o escalonamento K,
      // subir só 3.2 não revela o interior — precisa subir acima do topo da casa.
      r.mesh.position.y = r.k * r.k * ROOF_H * 1.4;
      r.mesh.scale.setScalar(1 - r.k * 0.35);
    }
  }
}
