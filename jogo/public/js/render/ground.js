// Chão do arquipélago: terreno em relevo (praias inclinando para o mar), textura pintada em canvas,
// mar com espuma na costa e vegetação dos jardins.

import * as THREE from 'three';
import {
  W, H, LOTS, HOUSE_STYLES, SURF, SURFACES, ROADS, SD, heightAt, findLotAt,
} from '/shared/world.js';
import { mat, rbox, box, mergeStatic, icoGeo, std } from './geo.js';
import { fx } from './shading.js';
import { sandTex, grassTex, paveTex, waveTex } from './tex.js';
import { bushGeometry, bushMaterial } from './flora.js';

// Densidade da textura do chão: limita a área do canvas para não estourar a memória da GPU
// (com o mundo ampliado 4x, a textura não pode crescer na mesma proporção).
const S = Math.max(2, Math.floor(Math.sqrt((25e6) / (W * H))));   // pixels por célula na textura do chão
const SM = Math.max(2, Math.floor(S / 2.5));                        // pixels por célula na máscara de materiais
export const SEA_LEVEL = -0.16;
const CH_ASPH = 0, CH_GRASS = 1, CH_PAVE = 2, CH_SAND = 3;
const FLOWERS = [0xff6b9d, 0xffd23f, 0xff4d4d, 0xffffff, 0xb388ff, 0xff9f1c];

// Piso externo dos lotes públicos (o interior é desenhado pelos prédios)
const YARD = {
  cafe: [216, 164, 127], office: [207, 211, 214], gym: [170, 179, 194], shop: [230, 220, 200], barber: [213, 227, 234],
  cinema: [143, 134, 168], market: [223, 232, 216], restaurant: [226, 201, 166], hospital: [233, 238, 240],
  school: [232, 220, 192], factory: [185, 190, 196], studio: [227, 211, 187], library: [217, 205, 184],
};
const BASE = {
  sand: [240, 226, 176], grass: [124, 198, 107], asphalt: [86, 91, 100], sidewalk: [214, 208, 196], plaza: [226, 218, 204],
  path: [222, 203, 150], deck: [185, 138, 86], court: [232, 214, 168], rock: [141, 143, 148], yard: [134, 207, 118],
};
const NATURAL = { sand: 1, grass: 1, path: 1, rock: 1, yard: 1 };

function lcg(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
function hash2(x, z) {
  let h = (x * 374761393 + z * 668265263) | 0;
  h = (h ^ (h >>> 13)) * 1274126177 | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Ruído suave (valor interpolado) para variar o tom do terreno sem criar quadrados. */
function vnoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi), b = hash2(xi + 1, zi), c = hash2(xi, zi + 1), d = hash2(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const rgb = (c, k = 1) => `rgb(${Math.round(c[0] * k)},${Math.round(c[1] * k)},${Math.round(c[2] * k)})`;
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Cor do fundo do mar conforme a distância à costa. */
function seabed(sd) {
  const d = -sd;
  if (d < 1.2) return mix([214, 196, 142], [176, 214, 186], d / 1.2);
  if (d < 4.5) return mix([176, 214, 186], [96, 190, 186], (d - 1.2) / 3.3);
  if (d < 9) return mix([96, 190, 186], [38, 128, 160], (d - 4.5) / 4.5);
  return [24, 92, 128];
}

function paintGround(scale = S, maskScale = SM) {
  const cv = document.createElement('canvas');
  cv.width = W * scale; cv.height = H * scale;
  const c = cv.getContext('2d');
  const MW = W * maskScale, MH = H * maskScale;
  let md = new Uint8Array(MW * MH * 4);
  const rnd = lcg(20240607);
  const R = (a, b) => a + rnd() * (b - a);
  const cell = (x, z, w, h, color) => { c.fillStyle = color; c.fillRect(x * scale, z * scale, w * scale, h * scale); };
  const mcell = (x, z, w, h, ch) => {
    for (let j = 0; j < h * maskScale; j++) for (let i = 0; i < w * maskScale; i++) md[((x * maskScale + i) + (z * maskScale + j) * MW) * 4 + ch] = 255;
  };
  const surf = (x, z) => (x < 0 || z < 0 || x >= W || z >= H ? -1 : SURFACES[x + z * W]);
  const isAsph = (x, z) => surf(x, z) === SURF.asphalt;
  const isWalk = (x, z) => surf(x, z) === SURF.sidewalk;

  // ── Base: uma cor por célula; o tom varia com ruído suave (sem mosaico) e as bordas são suavizadas
  const bv = document.createElement('canvas');
  bv.width = W * scale; bv.height = H * scale;
  const b = bv.getContext('2d');
  const bcell = (x, z, color) => { b.fillStyle = color; b.fillRect(x * scale, z * scale, scale, scale); };
  for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
    const i = x + z * W, s = SURFACES[i];
    if (s === SURF.water) { bcell(x, z, rgb(seabed(SD[i]), 0.97 + hash2(x, z) * 0.06)); continue; }
    let col = BASE[Object.keys(SURF)[s]] || BASE.plaza;
    if (s === SURF.plaza || s === SURF.grass || s === SURF.sand) {
      const lot = findLotAt(x + 0.5, z + 0.5);
      if (lot && s === SURF.plaza && YARD[lot.type]) col = YARD[lot.type];
    }
    const n = 0.6 * vnoise(x * 0.19, z * 0.19) + 0.4 * vnoise(x * 0.06 + 31, z * 0.06 + 17);
    const k = NATURAL[Object.keys(SURF)[s]] ? 0.9 + n * 0.17 : 0.97 + n * 0.05;
    bcell(x, z, rgb(col, k));
    mcell(x, z, 1, 1, s === SURF.asphalt ? CH_ASPH : s === SURF.grass || s === SURF.yard ? CH_GRASS : (s === SURF.sidewalk || s === SURF.plaza || s === SURF.court) ? CH_PAVE : (s === SURF.sand || s === SURF.path) ? CH_SAND : -1);
  }
  c.fillStyle = '#18607f'; c.fillRect(0, 0, cv.width, cv.height);
  try { c.filter = 'blur(2.2px)'; } catch { /* navegador sem suporte: sem suavização */ }
  c.drawImage(bv, 0, 0);
  c.filter = 'none';

  // ── Areia: grãos, e faixa molhada perto da água
  for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
    const i = x + z * W;
    if (SURFACES[i] === SURF.sand && SD[i] < 1.6) {
      c.fillStyle = `rgba(120,96,50,${0.1 + (1.6 - SD[i]) * 0.07})`;
      c.fillRect(x * scale, z * scale, scale, scale);
    }
  }
  for (let i = 0; i < 260000; i++) {
    const x = Math.floor(R(0, W)), z = Math.floor(R(0, H)), s = SURFACES[x + z * W];
    if (s === SURF.sand) { c.fillStyle = rnd() < 0.5 ? 'rgba(255,250,225,0.5)' : 'rgba(150,120,70,0.22)'; c.fillRect(x * scale + R(0, scale - 2), z * scale + R(0, scale - 2), 2, 2); }
    else if (s === SURF.grass) { c.fillStyle = ['#86cf74', '#73bd63', '#8ad47a', '#6fb85f'][Math.floor(rnd() * 4)]; c.fillRect(x * scale + R(0, scale - 2), z * scale + R(0, scale - 2), 2, 2); }
    else if (s === SURF.asphalt) { c.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.12)'; c.fillRect(x * scale + R(0, scale - 2), z * scale + R(0, scale - 2), 2, 2); }
  }
  // Manchas suaves na grama
  for (let i = 0; i < 2600; i++) {
    const x = Math.floor(R(0, W)), z = Math.floor(R(0, H));
    if (SURFACES[x + z * W] !== SURF.grass) continue;
    c.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,70,0,0.06)';
    c.beginPath(); c.ellipse(x * scale, z * scale, R(10, 34), R(6, 20), R(0, 3), 0, 7); c.fill();
  }

  // ── Calçadas: juntas; asfalto: meio-fio
  for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
    const s = surf(x, z);
    if (s === SURF.sidewalk) {
      c.strokeStyle = 'rgba(90,80,60,0.22)'; c.lineWidth = 1;
      c.strokeRect(x * scale + 0.5, z * scale + 0.5, scale - 1, scale - 1);
    } else if (s === SURF.asphalt) {
      c.fillStyle = '#3d4148';
      if (isWalk(x - 1, z)) c.fillRect(x * scale, z * scale, 2, scale);
      if (isWalk(x + 1, z)) c.fillRect((x + 1) * scale - 2, z * scale, 2, scale);
      if (isWalk(x, z - 1)) c.fillRect(x * scale, z * scale, scale, 2);
      if (isWalk(x, z + 1)) c.fillRect(x * scale, (z + 1) * scale - 2, scale, 2);
    } else if (s === SURF.plaza) {
      c.strokeStyle = 'rgba(110,95,70,0.16)'; c.lineWidth = 1;
      c.strokeRect(x * scale + 0.5, z * scale + 0.5, scale - 1, scale - 1);
    } else if (s === SURF.deck) {
      c.fillStyle = 'rgba(70,40,15,0.35)';
      for (let k = 1; k < 4; k++) c.fillRect(x * scale, z * scale + k * (S / 4), scale, 1);
    } else if (s === SURF.court) {
      c.strokeStyle = 'rgba(255,255,255,0.8)'; c.lineWidth = 1.5;
      if (surf(x - 1, z) !== SURF.court) { c.beginPath(); c.moveTo(x * scale + 2, z * scale); c.lineTo(x * scale + 2, (z + 1) * scale); c.stroke(); }
      if (surf(x + 1, z) !== SURF.court) { c.beginPath(); c.moveTo((x + 1) * scale - 2, z * scale); c.lineTo((x + 1) * scale - 2, (z + 1) * scale); c.stroke(); }
      if (surf(x, z - 1) !== SURF.court) { c.beginPath(); c.moveTo(x * scale, z * scale + 2); c.lineTo((x + 1) * scale, z * scale + 2); c.stroke(); }
      if (surf(x, z + 1) !== SURF.court) { c.beginPath(); c.moveTo(x * scale, (z + 1) * scale - 2); c.lineTo((x + 1) * scale, (z + 1) * scale - 2); c.stroke(); }
    }
  }

  // ── Ruas: faixas centrais e de pedestres
  c.strokeStyle = '#f3e6b3'; c.lineWidth = 2; c.setLineDash([8, 8]);
  const verts = ROADS.filter((r) => r.kind !== 'path' && r.kind !== 'promenade' && r.h > r.w);
  const horzs = ROADS.filter((r) => r.kind !== 'path' && r.kind !== 'promenade' && r.w > r.h);
  for (const r of ROADS) {
    if (r.kind === 'path' || r.kind === 'promenade') continue;
    if (r.w > r.h) {
      for (let x = r.x; x < r.x + r.w; x++) {
        if (!isAsph(x, r.z + Math.floor(r.h / 2)) || verts.some((v) => x >= v.x && x < v.x + v.w && r.z < v.z + v.h && r.z + r.h > v.z)) continue;
        c.beginPath(); c.moveTo(x * scale, (r.z + r.h / 2) * scale); c.lineTo((x + 1) * scale, (r.z + r.h / 2) * scale); c.stroke();
      }
    } else {
      for (let z = r.z; z < r.z + r.h; z++) {
        if (!isAsph(r.x + Math.floor(r.w / 2), z) || horzs.some((h) => z >= h.z && z < h.z + h.h && r.x < h.x + h.w && r.x + r.w > h.x)) continue;
        c.beginPath(); c.moveTo((r.x + r.w / 2) * scale, z * scale); c.lineTo((r.x + r.w / 2) * scale, (z + 1) * scale); c.stroke();
      }
    }
  }
  c.setLineDash([]);
  const zebra = (x, z, w, h, horizontal) => {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (!isAsph(x + i, z + j)) return;
    c.fillStyle = '#f4f1e6';
    if (horizontal) for (let i = 0; i < h * 2; i++) c.fillRect(x * scale + 1, z * scale + i * (S / 2) + 2, w * scale - 2, scale / 2 - 5);
    else for (let i = 0; i < w * 2; i++) c.fillRect(x * scale + i * (S / 2) + 2, z * scale + 1, scale / 2 - 5, h * scale - 2);
  };
  for (const v of verts) for (const h of horzs) {
    if (v.island !== h.island || v.x >= h.x + h.w || h.x >= v.x + v.w || v.z >= h.z + h.h || h.z >= v.z + v.h) continue;
    zebra(v.x - 1, h.z, 1, h.h, true); zebra(v.x + v.w, h.z, 1, h.h, true);
    zebra(v.x, h.z - 1, v.w, 1, false); zebra(v.x, h.z + h.h, v.w, 1, false);
  }

  // ── Calçadão: ondas preto e branco
  for (const r of ROADS) {
    if (r.kind !== 'promenade') continue;
    c.save();
    c.beginPath(); c.rect(r.x * scale, r.z * scale, r.w * scale, r.h * scale); c.clip();
    c.fillStyle = '#ece7db'; c.fillRect(r.x * scale, r.z * scale, r.w * scale, r.h * scale);
    c.strokeStyle = '#b3ab9b'; c.lineWidth = 4;
    for (let k = -1; k < r.h * scale / 16 + 1; k++) {
      c.beginPath();
      for (let px = 0; px <= r.w * scale; px += 4) {
        const y = r.z * scale + k * 16 + 8 + Math.sin((r.x * scale + px) * 0.075) * 5;
        if (px) c.lineTo(r.x * scale + px, y); else c.moveTo(r.x * scale + px, y);
      }
      c.stroke();
    }
    c.restore();
  }

  // ── Lotes: caminhos, canteiros e flores
  for (const lot of LOTS) {
    const { x, z, w, h } = lot;
    if (lot.type === 'house') {
      const s = lot.shell, sandy = lot.yard === 'sand';
      const dx = s.doors[0].cells[0];
      const z0 = lot.face === 'S' ? s.z1 + 1 : z, z1 = lot.face === 'S' ? z + h - 1 : s.z0 - 1;
      for (let pz = z0; pz <= z1; pz++) {
        cell(dx, pz, 1, 1, sandy ? '#b98a56' : '#cdbf9f');
        mcell(dx, pz, 1, 1, sandy ? CH_SAND : CH_PAVE);
        for (let j = 0; j < 2; j++) {
          c.fillStyle = sandy ? (j % 2 ? '#c79b68' : '#b38350') : (j % 2 ? '#e3d7bd' : '#d8caa9');
          c.fillRect(dx * scale + (sandy ? 0 : 2), pz * scale + j * (S / 2) + (sandy ? 0 : 1), scale - (sandy ? 0 : 4), scale / 2 - (sandy ? 1 : 2));
        }
      }
      if (!sandy) {
        // Canteiro na frente da casa
        const bz = lot.face === 'S' ? (s.z1 + 1) * scale : s.z0 * scale - 6;
        c.fillStyle = '#6b4a34';
        c.fillRect(s.x0 * scale, bz, (s.x1 - s.x0 + 1) * scale, 6);
        for (let i = 0; i < 70; i++) {
          c.fillStyle = '#' + FLOWERS[Math.floor(rnd() * FLOWERS.length)].toString(16).padStart(6, '0');
          c.fillRect(R(s.x0 * scale, (s.x1 + 1) * scale), bz + R(1, 4), 2, 2);
        }
        for (let i = 0; i < 40; i++) { c.fillStyle = '#4fae5a'; c.fillRect(R(s.x0 * scale, (s.x1 + 1) * scale), bz + R(1, 4), 2, 2); }
      }
      // Flores espalhadas pelo jardim (poucas e pequenas)
      for (let i = 0; i < 16; i++) {
        const fx = x + R(0.3, w - 0.3), fz = z + R(0.3, h - 0.3);
        const inside = fx > s.x0 && fx < s.x1 + 1 && fz > s.z0 && fz < s.z1 + 1;
        if (inside || SURFACES[Math.floor(fx) + Math.floor(fz) * W] === SURF.plaza) continue;
        c.fillStyle = '#' + FLOWERS[Math.floor(rnd() * FLOWERS.length)].toString(16).padStart(6, '0');
        c.fillRect(fx * scale, fz * scale, 2, 2); c.fillRect(fx * scale + 2, fz * scale + 2, 1, 1);
      }
    } else if (lot.type === 'park') {
      const n = Math.round((lot.w * lot.h) / 16);
      for (let i = 0; i < n; i++) {
        const fx = x + R(0.3, w - 0.3), fz = z + R(0.3, h - 0.3);
        if (SURFACES[Math.floor(fx) + Math.floor(fz) * W] !== SURF.grass) continue;
        c.fillStyle = '#' + FLOWERS[Math.floor(rnd() * FLOWERS.length)].toString(16).padStart(6, '0');
        c.fillRect(fx * scale, fz * scale, 2, 2); c.fillRect(fx * scale + 2, fz * scale + 2, 1, 1);
      }
    } else if (lot.shell && lot.shell.doors.length && !lot.decor) {
      // Faixa de boas-vindas na frente da porta
      const s = lot.shell, d = s.doors[0], n = d.cells.length;
      if (lot.face === 'S') cell(d.cells[0], s.z1 + 1, n, Math.max(0, z + h - (s.z1 + 1)), 'rgba(255,255,255,0.25)');
      else if (lot.face === 'N') cell(d.cells[0], z, n, Math.max(0, s.z0 - z), 'rgba(255,255,255,0.25)');
    }
  }

  // Suaviza a máscara (bordas de 0,3 m) e vira as linhas para casar com a textura do chão
  const tmp = new Uint8Array(MW * MH * 4);
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
      const o = (x + y * MW) * 4, l = x > 0 ? o - 4 : o, r = x < MW - 1 ? o + 4 : o;
      for (let c = 0; c < 4; c++) tmp[o + c] = (md[l + c] + md[o + c] * 2 + md[r + c]) >> 2;
    }
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
      const o = (x + y * MW) * 4, u = y > 0 ? o - MW * 4 : o, d = y < MH - 1 ? o + MW * 4 : o;
      for (let c = 0; c < 4; c++) md[o + c] = (tmp[u + c] + tmp[o + c] * 2 + tmp[d + c]) >> 2;
    }
  }
  const flipped = new Uint8Array(MW * MH * 4);
  for (let y = 0; y < MH; y++) flipped.set(md.subarray(y * MW * 4, (y + 1) * MW * 4), (MH - 1 - y) * MW * 4);
  const mask = new THREE.DataTexture(flipped, MW, MH, THREE.RGBAFormat, THREE.UnsignedByteType);
  mask.magFilter = THREE.LinearFilter;
  mask.minFilter = THREE.LinearMipmapLinearFilter;
  mask.generateMipmaps = true;
  mask.anisotropy = 4;
  mask.needsUpdate = true;
  return { cv, mask };
}

/** Textura com a distância à costa (0.5 = linha da praia) para a espuma e a profundidade do mar. */
function shoreTexture() {
  const data = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) data[i] = Math.max(0, Math.min(255, Math.round((SD[i] + 8) / 16 * 255)));
  const t = new THREE.DataTexture(data, W, H, THREE.RedFormat, THREE.UnsignedByteType);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.needsUpdate = true;
  return t;
}

/** Malha do terreno: vértices nos centros das células, altura de heightAt. `step` reduz a
 *  resolução (celular: malha mais grossa, poupando memória de geometria). */
function terrainGeometry(step = 1) {
  const cols = Math.ceil(W / step), rows = Math.ceil(H / step);
  const vidx = new Int32Array(cols * rows).fill(-1);
  let n = 0;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const x = c * step, z = r * step;
    if (SD[x + z * W] > -9) n++;
  }
  const pos = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  let v = 0;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const x = c * step, z = r * step;
    if (SD[x + z * W] <= -9) continue;
    vidx[r * cols + c] = v;
    pos[v * 3] = x + 0.5; pos[v * 3 + 1] = heightAt(x + 0.5, z + 0.5); pos[v * 3 + 2] = z + 0.5;
    uv[v * 2] = (x + 0.5) / W; uv[v * 2 + 1] = 1 - (z + 0.5) / H;
    v++;
  }
  const index = [];
  for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) {
    const a = vidx[r * cols + c], b = vidx[r * cols + c + 1], cc = vidx[(r + 1) * cols + c], d = vidx[(r + 1) * cols + c + 1];
    if (a < 0 || b < 0 || cc < 0 || d < 0) continue;
    index.push(a, cc, b, b, cc, d);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

export function buildGround(stage, mobile = false) {
  const group = new THREE.Group();
  // Celular: textura do chão bem menor — o canvas em resolução completa consome ~64 MB de
  // memória da GPU (e, com o mundo 4x, chegava a ~114 MB com escala 4). A névoa oculta o
  // chão distante, então uma resolução menor não perde aparência. Sem mipmaps para economizar memória.
  const gs = mobile ? 2 : S;
  const { cv, mask } = paintGround(gs, SM);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = mobile ? 1 : Math.min(8, stage.renderer.capabilities.getMaxAnisotropy());
  tex.generateMipmaps = !mobile;
  if (mobile) { tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter; }
  fx.uSandD.value = sandTex();
  fx.uGrassD.value = grassTex();
  fx.uPaveD.value = paveTex();
  fx.uWaveN.value = waveTex();
  const mesh = new THREE.Mesh(terrainGeometry(mobile ? 4 : 1), std({ map: tex, roughness: 0.95 }, { ground: true, mask }));
  if (mobile) mesh.castShadow = false;
  mesh.receiveShadow = !mobile;
  mesh.frustumCulled = false;
  group.add(mesh);

  // Mar: plano translúcido com ondulação, reflexo do céu, espuma na costa e cor que escurece com a profundidade
  fx.uShore.value = shoreTexture();
  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(2600, 2600),
    std({ color: 0xffffff, roughness: 0.34, metalness: 0, transparent: true, depthWrite: false, envMapIntensity: 0 }, { water: true }),
  );
  sea.rotation.x = -Math.PI / 2;
  sea.position.set(W / 2, SEA_LEVEL, H / 2);
  sea.renderOrder = -5;
  sea.frustumCulled = false;
  group.add(sea);

  const rnd = lcg(777);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), sc = new THREE.Vector3();
  const greens = [0x62b04a, 0x58a844, 0x6db650, 0x4f9c40, 0x7ab856];
  const leafMat = bushMaterial();
  const BUSH_K = 1 / 0.95;

  // Arbustos nos cantos dos jardins e dos parques
  const bushes = [];
  for (const lot of LOTS) {
    if (lot.type === 'house') {
      const fz = lot.face === 'S' ? lot.z + lot.h - 0.5 : lot.z + 0.5;
      const bz = lot.face === 'S' ? lot.z + 0.5 : lot.z + lot.h - 0.5;
      if (lot.yard !== 'sand') bushes.push([lot.x + 0.5, fz, 0.5], [lot.x + lot.w - 0.5, fz, 0.5]);
      bushes.push([lot.x + 0.45, bz, 0.42], [lot.x + lot.w - 0.45, bz, 0.42]);
    } else if (lot.type === 'park') {
      for (let bx = lot.x + 1.5; bx < lot.x + lot.w - 1; bx += 3.2) {
        bushes.push([bx, lot.z + 0.5, 0.55]);
        bushes.push([bx, lot.z + lot.h - 0.5, 0.55]);
      }
    }
  }
  const bushMesh = new THREE.InstancedMesh(bushGeometry(), leafMat, bushes.length * 2);
  bushes.forEach(([x, z, s], i) => {
    const s1 = s * (0.9 + rnd() * 0.3);
    q.setFromAxisAngle(up, rnd() * 6.28);
    m.compose(v.set(x, 0, z), q, sc.set(s1 * BUSH_K, s1 * BUSH_K * 0.95, s1 * BUSH_K));
    bushMesh.setMatrixAt(i * 2, m);
    m.compose(v.set(x + 0.35 * s, 0, z + 0.2 * s), q, sc.set(s1 * 0.7 * BUSH_K, s1 * 0.62 * BUSH_K, s1 * 0.7 * BUSH_K));
    bushMesh.setMatrixAt(i * 2 + 1, m);
    col.setHex(greens[Math.floor(rnd() * greens.length)]);
    bushMesh.setColorAt(i * 2, col);
    bushMesh.setColorAt(i * 2 + 1, col.clone().offsetHSL(0.02, 0, 0.05));
  });
  bushMesh.castShadow = true;
  bushMesh.receiveShadow = true;
  bushMesh.instanceMatrix.needsUpdate = true;
  group.add(bushMesh);

  // Caixas de correio na frente das casas
  const boxes = new THREE.Group();
  const post = mat(0x5a4a3f, { roughness: 0.8 });
  for (const lot of LOTS) {
    if (lot.type !== 'house') continue;
    const s = lot.shell;
    const dx = s.doors[0].cells[0];
    const z = lot.face === 'S' ? lot.z + lot.h - 0.3 : lot.z + 0.3;
    const x = dx + 1.15;
    rbox(boxes, 0.07, 0.85, 0.07, post, x, 0.425, z, 0.015);
    rbox(boxes, 0.2, 0.2, 0.32, mat((HOUSE_STYLES[lot.style] || HOUSE_STYLES[0]).accent, { roughness: 0.45, metalness: 0.3 }), x, 0.95, z, 0.06);
    box(boxes, 0.02, 0.12, 0.05, mat(0xfafafa), x + 0.11, 1.0, z + 0.08);
  }
  mergeStatic(boxes);
  group.add(boxes);

  return group;
}
