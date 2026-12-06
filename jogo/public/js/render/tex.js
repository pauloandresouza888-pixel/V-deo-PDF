// Texturas de detalhe geradas em tempo de carregamento (ladrilháveis): ondulação do mar,
// areia, grama e piso. Cada uma guarda cor (RGB) e altura (A) para o relevo.

import * as THREE from 'three';

function lcg(seed) {
  let s = seed >>> 0 || 1;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

/** Ruído de valor periódico (ladrilhável): P = período da grade em células. */
function pnoise(seed, P) {
  const rnd = lcg(seed);
  const tab = new Float32Array(P * P);
  for (let i = 0; i < tab.length; i++) tab[i] = rnd();
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const x0 = ((xi % P) + P) % P, x1 = (x0 + 1) % P, y0 = ((yi % P) + P) % P, y1 = (y0 + 1) % P;
    const a = tab[x0 + y0 * P], b = tab[x1 + y0 * P], c = tab[x0 + y1 * P], d = tab[x1 + y1 * P];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}
/** Soma de oitavas (a textura inteira cobre `span` células da primeira oitava). */
function fbm(n, x, y, oct, span) {
  let s = 0, a = 0.5, f = 1, tot = 0;
  for (let o = 0; o < oct; o++) { s += a * n(x * f, y * f); tot += a; a *= 0.5; f *= 2; }
  return s / tot;
}

function dataTex(data, size, srgb) {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}
const clamp255 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v | 0);

/**
 * Ondulação do mar: soma de ondas com vetores inteiros (ladrilhável). R e G guardam a inclinação
 * (x, z) da superfície; B guarda a altura (para espuma nas cristas).
 */
export function waveTexture(size = 256) {
  const rnd = lcg(9001);
  const waves = [];
  while (waves.length < 46) {
    const k = 1 + Math.floor(rnd() * 23), ang = rnd() * Math.PI * 2;
    const kx = Math.round(Math.cos(ang) * k), ky = Math.round(Math.sin(ang) * k);
    if (!kx && !ky) continue;
    waves.push({ kx, ky, ph: rnd() * 6.2832, a: 1 / Math.pow(Math.hypot(kx, ky), 1.15) });
  }
  const h = new Float32Array(size * size);
  let mx = 0;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let s = 0;
    for (const w of waves) s += w.a * Math.sin((w.kx * x + w.ky * y) / size * 6.2832 + w.ph);
    h[x + y * size] = s;
    if (Math.abs(s) > mx) mx = Math.abs(s);
  }
  for (let i = 0; i < h.length; i++) { const v = h[i] / mx; h[i] = v + 0.32 * v * v; }   // cristas mais afiladas
  let ms = 0;
  const sx = new Float32Array(size * size), sy = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = x + y * size;
    const xm = (x + size - 1) % size, xp = (x + 1) % size, ym = (y + size - 1) % size, yp = (y + 1) % size;
    sx[i] = h[xp + y * size] - h[xm + y * size];
    sy[i] = h[x + yp * size] - h[x + ym * size];
    ms = Math.max(ms, Math.abs(sx[i]), Math.abs(sy[i]));
  }
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    data[i * 4] = clamp255(127.5 + sx[i] / ms * 127.5);
    data[i * 4 + 1] = clamp255(127.5 + sy[i] / ms * 127.5);
    data[i * 4 + 2] = clamp255(127.5 + h[i] * 110);
    data[i * 4 + 3] = 255;
  }
  return dataTex(data, size, false);
}

/** Areia: R = tom (grãos + ondulações), G = variação ampla, A = altura. */
export function sandTexture(size = 256) {
  const n1 = pnoise(11, 8), n2 = pnoise(12, 32), n3 = pnoise(13, 128);
  const rnd = lcg(77);
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size;
    const warp = fbm(n1, u * 8, v * 8, 3, 8);
    const rip = Math.sin((u * 9 + v * 2 + warp * 1.6) * 6.2832) * 0.5 + 0.5;       // marcas de ondulação
    const blot = fbm(n2, u * 32, v * 32, 3, 32);
    const grain = n3(u * 128, v * 128) * 0.6 + rnd() * 0.4;
    const tone = 0.5 + (grain - 0.5) * 0.5 + (blot - 0.5) * 0.35 + (rip - 0.5) * 0.12;
    const height = 0.5 + (grain - 0.5) * 0.55 + (rip - 0.5) * 0.3 + (blot - 0.5) * 0.2;
    const i = (x + y * size) * 4;
    data[i] = clamp255(tone * 255);
    data[i + 1] = clamp255((0.5 + (fbm(n1, u * 8 + 3.3, v * 8 + 1.7, 4, 8) - 0.5) * 1.3) * 255);
    data[i + 2] = clamp255((0.5 + (fbm(n2, u * 32 + 9.1, v * 32 + 4.2, 2, 32) - 0.5) * 1.2) * 255);
    data[i + 3] = clamp255(height * 255);
  }
  return dataTex(data, size, false);
}

/** Piso de concreto/calçada: R = manchas e granulado, A = altura. */
export function paveTexture(size = 256) {
  const n1 = pnoise(21, 4), n2 = pnoise(22, 16), n3 = pnoise(23, 128);
  const rnd = lcg(99);
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size;
    const stain = fbm(n1, u * 4, v * 4, 4, 4);
    const mid = fbm(n2, u * 16, v * 16, 2, 16);
    const grain = n3(u * 128, v * 128) * 0.5 + rnd() * 0.5;
    const i = (x + y * size) * 4;
    data[i] = clamp255((0.5 + (stain - 0.5) * 0.55 + (mid - 0.5) * 0.3 + (grain - 0.5) * 0.3) * 255);
    data[i + 1] = clamp255((0.5 + (mid - 0.5) * 0.9) * 255);
    data[i + 2] = clamp255((0.5 + (stain - 0.5) * 0.9) * 255);
    data[i + 3] = clamp255((0.5 + (grain - 0.5) * 0.7 + (mid - 0.5) * 0.3) * 255);
  }
  return dataTex(data, size, false);
}

/** Grama: lâminas desenhadas em canvas (RGB = cor, A = altura). */
export function grassTexture(size = 256) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  const hv = document.createElement('canvas'); hv.width = hv.height = size;
  const c = cv.getContext('2d'), h = hv.getContext('2d');
  c.fillStyle = '#3f6a24'; c.fillRect(0, 0, size, size);
  h.fillStyle = '#303030'; h.fillRect(0, 0, size, size);
  const rnd = lcg(4711);
  c.lineCap = 'round'; h.lineCap = 'round';
  const stroke = (x0, y0, x1, y1, col, hv2, w) => {
    for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
      if (Math.max(x0, x1) + ox < -2 || Math.min(x0, x1) + ox > size + 2 || Math.max(y0, y1) + oy < -2 || Math.min(y0, y1) + oy > size + 2) continue;
      c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(x0 + ox, y0 + oy); c.lineTo(x1 + ox, y1 + oy); c.stroke();
      h.strokeStyle = hv2; h.lineWidth = w; h.beginPath(); h.moveTo(x0 + ox, y0 + oy); h.lineTo(x1 + ox, y1 + oy); h.stroke();
    }
  };
  for (let i = 0; i < 9000; i++) {
    const x = rnd() * size, y = rnd() * size, len = 4 + rnd() * 9;
    const ang = -Math.PI / 2 + (rnd() - 0.5) * 1.7;
    const x1 = x + Math.cos(ang) * len, y1 = y + Math.sin(ang) * len;
    const t = rnd();
    const r = 44 + t * 86, g = 86 + t * 92, b = 24 + t * 40;
    const hv2 = 70 + Math.floor(rnd() * 185);
    stroke(x, y, x1, y1, `rgb(${r | 0},${g | 0},${b | 0})`, `rgb(${hv2},${hv2},${hv2})`, 0.9 + rnd() * 1.1);
  }
  const cd = c.getImageData(0, 0, size, size), hd = h.getImageData(0, 0, size, size);
  const data = new Uint8Array(size * size * 4);
  const n1 = pnoise(31, 4), n2 = pnoise(32, 16);
  let mr = 0, mg = 0, mb = 0;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (x + y * size) * 4, u = x / size, v = y / size;
    const k = 0.8 + fbm(n1, u * 4, v * 4, 3, 4) * 0.4 + (fbm(n2, u * 16, v * 16, 2, 16) - 0.5) * 0.16;
    data[i] = clamp255(cd.data[i] * k); data[i + 1] = clamp255(cd.data[i + 1] * k); data[i + 2] = clamp255(cd.data[i + 2] * k);
    data[i + 3] = hd.data[i];
    mr += data[i]; mg += data[i + 1]; mb += data[i + 2];
  }
  // normaliza o tom médio para um verde natural
  const n = size * size, tr = 98, tg = 140, tb = 58;
  for (let i = 0; i < n; i++) {
    data[i * 4] = clamp255(data[i * 4] * tr / (mr / n)); data[i * 4 + 1] = clamp255(data[i * 4 + 1] * tg / (mg / n)); data[i * 4 + 2] = clamp255(data[i * 4 + 2] * tb / (mb / n));
  }
  return dataTex(data, size, true);
}

let _wave = null, _sand = null, _pave = null, _grass = null;
export const waveTex = () => (_wave ||= waveTexture());
export const sandTex = () => (_sand ||= sandTexture());
export const paveTex = () => (_pave ||= paveTexture());
export const grassTex = () => (_grass ||= grassTexture());
