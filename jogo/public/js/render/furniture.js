// Modelos 3D low-poly dos móveis e objetos do bairro.
// Cada modelo é centrado na origem da sua pegada (x ∈ [-w/2, w/2], z ∈ [-d/2, d/2]) e a frente aponta para +Z.

import * as THREE from 'three';
import { mat, gloss, metal, fabric, wood, plaster, add, rbox, box, cyl, sph, cone, tor, lathe, ico, planeGeo, mergeStatic, std } from './geo.js';
import { palmTree as buildPalm, tree as buildTree } from './flora.js';

export { mat };

// ───────────────────────── Luzes noturnas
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
const haloTex = () => { if (!_haloTex) { _haloTex = haloTexture(); haloMat.map = _haloTex; poolMat.map = _haloTex; } return _haloTex; };
/** Brilho que sempre encara a câmera. */
export function halo(size) {
  haloTex();
  const s = new THREE.Sprite(haloMat);
  s.scale.set(size, size, 1);
  s.renderOrder = 5;
  return s;
}
/** Mancha de luz no chão. */
export function lightPool(radius) {
  haloTex();
  const m = new THREE.Mesh(new THREE.CircleGeometry(radius, 20), poolMat);
  m.rotation.x = -Math.PI / 2;
  m.renderOrder = 4;
  return m;
}
const _glowMats = new Map();
/** Material que brilha (lâmpadas, visores). Materiais iguais são compartilhados, o que deixa
 *  todos os objetos acesos de um lote numa única malha. */
export function glowMat(color, day, nightI, opts = {}) {
  const key = color + '|' + day + '|' + nightI + '|' + JSON.stringify(opts);
  let m = _glowMats.get(key);
  if (!m) {
    m = std({ color, emissive: color, emissiveIntensity: day, roughness: 0.4, ...opts });
    night.mats.push({ m, day, night: nightI });
    _glowMats.set(key, m);
  }
  return m;
}
export function applyNight(n) {
  for (const e of night.mats) e.m.emissiveIntensity = e.day + (e.night - e.day) * n;
  haloMat.opacity = 0.85 * n;
  poolMat.opacity = 0.34 * n;
}

// ───────────────────────── Ajudantes
function lcg(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
const WHITE = new THREE.Color(0xffffff);
/** Clareia (k > 0) ou escurece (k < 0) uma cor. */
const tint = (hex, k) => {
  const c = new THREE.Color(hex);
  if (k >= 0) c.lerp(WHITE, k); else c.multiplyScalar(1 + k);
  return c.getHex();
};
/** Haste cilíndrica deitada (axis 'x' ou 'z'). */
const rod = (g, r, len, m, x, y, z, axis = 'x', seg = 8) => {
  const c = cyl(g, r, r, len, m, x, y, z, seg);
  if (axis === 'x') c.rotation.z = Math.PI / 2; else if (axis === 'z') c.rotation.x = Math.PI / 2;
  return c;
};
/** Anel deitado. */
const ring = (g, R, r, m, x, y, z) => { const t = tor(g, R, r, m, x, y, z); t.rotation.x = Math.PI / 2; return t; };
const canvasTexture = (w, h, draw) => {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  draw(cv.getContext('2d'));
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
};

const BOOKS = [0xe63946, 0xf4a261, 0x2a9d8f, 0x457b9d, 0xe9c46a, 0x8b5cf6, 0xf78fb3, 0x6b705c, 0x264653];
const PRODUCTS = [0xef476f, 0xffd166, 0x06d6a0, 0x118ab2, 0x9b5de5, 0xf15bb5, 0xf3722c, 0x4cc9f0];
const FLOWERS = [0xff6b9d, 0xffd23f, 0xff4d4d, 0xffffff, 0xb388ff, 0xff9f1c];
export const ACCENTS = [0x5b8fb9, 0xd97b66, 0x6a994e, 0x8e7cc3, 0xe09f3e, 0x4a9d8f, 0xc96f7a, 0x7a7a7a];
/** Cor da manta que cobre o personagem ao dormir (a mesma da cama em que dorme). */
export const blanketColor = (v) => ACCENTS[((v % 8) + 8) % 8];
const RUGS = [[0x2a9d8f, 0xf1faee], [0xe76f51, 0xfef3c7], [0x457b9d, 0xe0fbfc], [0x8e7cc3, 0xf3e8ff], [0xe9c46a, 0x264653]];

const WOOD = 0xb07d4f, WOOD_D = 0x8d6e63, WOOD_L = 0xd2a679, METAL = 0x9aa5ad, DARK = 0x2d3748, WHITE_C = 0xfafafa;
const glass = () => mat(0xbfe9ff, { transparent: true, opacity: 0.32, roughness: 0.06, metalness: 0.1 });
const water = () => mat(0x5cc8f5, { transparent: true, opacity: 0.85, emissive: 0x2a9fd6, emissiveIntensity: 0.25, roughness: 0.08 });

// ───────────────────────── Água do chuveiro (gotas caindo)
// Partículas de gotas que caem do chuveiro até o piso e somem. Ativada enquanto alguém toma banho.
const _showerWaters = [];
function makeShowerWater(x, y, z) {
  const N = 120;
  const pos = new Float32Array(N * 3);
  const vel = new Float32Array(N * 3);
  const life = new Float32Array(N);
  for (let i = 0; i < N; i++) { pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z; life[i] = Math.random(); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const m = new THREE.PointsMaterial({
    color: 0xbfe9ff, size: 0.028, transparent: true, opacity: 0.85,
    emissive: 0x4cc9f0, emissiveIntensity: 0.5, depthWrite: false, sizeAttenuation: true,
  });
  const pts = new THREE.Points(geo, m);
  pts.userData = { x, y, z, vel, life, N, geo, m };
  pts.visible = false;
  pts.frustumCulled = false;
  _showerWaters.push(pts);
  return pts;
}
/** Atualiza todas as águas de chuveiro ativas. `dt` em segundos; `active` alterna as gotas. */
export function updateShowerWaters(dt, active) {
  for (const pts of _showerWaters) {
    if (!pts.visible) continue;
    const u = pts.userData, pos = u.geo.attributes.position.array;
    for (let i = 0; i < u.N; i++) {
      u.life[i] += dt * 1.3;
      if (u.life[i] > 1) {
        // renasce no chuveiro com leve afastamento
        u.life[i] = 0;
        pos[i * 3] = u.x + (Math.random() - 0.5) * 0.18;
        pos[i * 3 + 1] = u.y;
        pos[i * 3 + 2] = u.z + (Math.random() - 0.5) * 0.18;
        u.vel[i * 3] = (Math.random() - 0.5) * 0.15;
        u.vel[i * 3 + 1] = -2.4 - Math.random() * 0.8;
        u.vel[i * 3 + 2] = (Math.random() - 0.5) * 0.15;
      } else {
        pos[i * 3] += u.vel[i * 3] * dt;
        pos[i * 3 + 1] += u.vel[i * 3 + 1] * dt;
        pos[i * 3 + 2] += u.vel[i * 3 + 2] * dt;
        // gravidade leve
        u.vel[i * 3 + 1] -= dt * 1.5;
      }
    }
    u.geo.attributes.position.needsUpdate = true;
  }
}
/** Ativa/desativa a água de todos os chuveiros (chamado pela ação shower). */
export function setShowerWater(active) {
  for (const pts of _showerWaters) pts.visible = active;
}
const ceramic = () => gloss(0xffffff, { roughness: 0.14 });
const chrome = () => metal(0xd9dee3, { roughness: 0.16 });
const dark = () => mat(DARK, { roughness: 0.55 });
const black = () => mat(0x1a202c, { roughness: 0.5 });
const leaf = () => mat(0x3f9a58, { roughness: 0.9 });
const leafy = (c) => mat(c, { roughness: 0.9, flatShading: true });

// ───────────────────────── Texturas pintadas
const _screens = {};
function screenTexture(kind) {
  if (_screens[kind]) return _screens[kind];
  return (_screens[kind] = canvasTexture(128, 80, (c) => {
    if (kind === 'tv') {
      const g = c.createLinearGradient(0, 0, 0, 80);
      g.addColorStop(0, '#4aa8ff'); g.addColorStop(1, '#bfe6ff');
      c.fillStyle = g; c.fillRect(0, 0, 128, 80);
      c.fillStyle = '#ffe066'; c.beginPath(); c.arc(98, 22, 11, 0, 7); c.fill();
      c.fillStyle = '#5fbf5a'; c.beginPath(); c.ellipse(30, 80, 60, 34, 0, 0, 7); c.fill();
      c.fillStyle = '#4aa64a'; c.beginPath(); c.ellipse(104, 84, 56, 30, 0, 0, 7); c.fill();
      c.fillStyle = '#f4f1de'; c.fillRect(46, 46, 26, 20);
      c.fillStyle = '#e63946'; c.beginPath(); c.moveTo(42, 47); c.lineTo(59, 32); c.lineTo(76, 47); c.fill();
      c.fillStyle = '#8d6e63'; c.fillRect(55, 54, 8, 12);
    } else if (kind === 'pc') {
      c.fillStyle = '#1d3557'; c.fillRect(0, 0, 128, 80);
      c.fillStyle = '#f1faee'; c.fillRect(14, 10, 78, 52);
      c.fillStyle = '#457b9d'; c.fillRect(14, 10, 78, 8);
      c.fillStyle = '#a8dadc';
      for (let i = 0; i < 5; i++) c.fillRect(20, 24 + i * 7, 50 + ((i * 13) % 20), 3);
      for (let i = 0; i < 4; i++) { c.fillStyle = ['#ef476f', '#ffd166', '#06d6a0', '#f78c6b'][i]; c.fillRect(102, 12 + i * 15, 10, 10); }
      c.fillStyle = '#0f1e36'; c.fillRect(0, 70, 128, 10);
      c.fillStyle = '#e63946'; c.fillRect(54, 72, 20, 6);
    } else if (kind === 'tread') {
      c.fillStyle = '#0b1320'; c.fillRect(0, 0, 128, 80);
      c.strokeStyle = '#38bdf8'; c.lineWidth = 3; c.beginPath();
      for (let i = 0; i <= 8; i++) { const x = 10 + i * 13.5, y = 56 - Math.sin(i * 0.9) * 14 - i * 2; if (i) c.lineTo(x, y); else c.moveTo(x, y); }
      c.stroke();
      c.fillStyle = '#f8fafc'; c.font = 'bold 16px sans-serif'; c.fillText('8.5', 88, 22);
      c.font = '9px sans-serif'; c.fillText('km/h', 90, 32);
      c.fillStyle = '#22c55e'; c.fillRect(10, 68, 70, 5);
    } else {
      // Caixa registradora: cupom com linhas e total (sem texto)
      c.fillStyle = '#0f5132'; c.fillRect(0, 0, 128, 80);
      c.fillStyle = '#ecfdf5'; c.fillRect(92, 10, 26, 20);
      c.fillStyle = '#34d399'; c.fillRect(96, 15, 18, 4); c.fillRect(96, 22, 12, 3);
      c.fillStyle = '#d1fae5';
      for (let i = 0; i < 3; i++) c.fillRect(10, 14 + i * 10, 62 - i * 12, 5);
      c.fillStyle = '#fde68a'; c.fillRect(10, 52, 74, 14);
      c.fillStyle = '#0f5132'; c.fillRect(16, 57, 40, 4);
    }
  }));
}
/**
 * Material de tela que brilha (com imagem). Cada TV tem o seu (liga/desliga sozinha); os demais
 * tipos de tela são compartilhados.
 */
const _screenMats = {};
function screenMat(kind, day, nightI) {
  const key = kind + '|' + day + '|' + nightI;
  if (kind !== 'tv' && _screenMats[key]) return _screenMats[key];
  const t = screenTexture(kind);
  const m = std({ color: 0xffffff, map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: day, roughness: 0.22, metalness: 0.05 });
  m.userData.keepUV = true;
  night.mats.push({ m, day, night: nightI });
  return (_screenMats[key] = m);
}

// Filme do cinema: uma cena simples redesenhada algumas vezes por segundo.
const _movie = { cv: null, c: null, tex: null, last: -1 };
function drawMovie(c, t) {
  const g = c.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, '#1b2a6b'); g.addColorStop(0.6, '#f08a5d'); g.addColorStop(1, '#f9d56e');
  c.fillStyle = g; c.fillRect(0, 0, 256, 128);
  c.fillStyle = '#fff3b0';
  c.beginPath(); c.arc(40 + ((t * 9) % 190), 74, 15, 0, 7); c.fill();
  c.fillStyle = '#3d2c5e';
  for (let i = 0; i < 6; i++) {
    const x = (((i * 70 - t * 16) % 420) + 420) % 420 - 80;
    c.beginPath(); c.ellipse(x, 130, 62, 36, 0, 0, 7); c.fill();
  }
  c.fillStyle = '#2a1f45';
  for (let i = 0; i < 5; i++) {
    const x = (((i * 90 - t * 30) % 450) + 450) % 450 - 90;
    c.beginPath(); c.ellipse(x, 140, 50, 26, 0, 0, 7); c.fill();
  }
  // Uma nave atravessando o céu
  const px = ((t * 34) % 300) - 24;
  c.fillStyle = '#ffffff'; c.fillRect(px, 30, 16, 4); c.fillRect(px + 5, 25, 4, 14);
  c.fillStyle = '#ffd166'; c.fillRect(px - 8, 31, 8, 2);
  for (let i = 0; i < 14; i++) { c.fillStyle = `rgba(255,255,255,${0.35 + 0.5 * Math.abs(Math.sin(t * 2 + i * 1.7))})`; c.fillRect((i * 37) % 256, 12 + ((i * 53) % 40), 2, 2); }
  c.fillStyle = '#000'; c.fillRect(0, 0, 256, 9); c.fillRect(0, 119, 256, 9);
}
export function movieTexture() {
  if (!_movie.tex) {
    _movie.cv = document.createElement('canvas');
    _movie.cv.width = 256; _movie.cv.height = 128;
    _movie.c = _movie.cv.getContext('2d');
    drawMovie(_movie.c, 0);
    _movie.tex = new THREE.CanvasTexture(_movie.cv);
    _movie.tex.colorSpace = THREE.SRGBColorSpace;
    _movie.tex.anisotropy = 4;
  }
  return _movie.tex;
}
/** Avança o filme (time em segundos). Só redesenha ~5 vezes por segundo. */
export function updateMovie(time) {
  if (!_movie.tex) return;
  const f = Math.floor(time * 5);
  if (f === _movie.last) return;
  _movie.last = f;
  drawMovie(_movie.c, f / 5);
  _movie.tex.needsUpdate = true;
}

// ───────────────────────── TV com conteúdo animado
// Uma tela de TV que mostra "canais" com conteúdo em movimento (programa, jornal, natureza,
// esportes…). A textura é redesenhada algumas vezes por segundo quando alguma TV está ligada.
const _tv = { cv: null, c: null, tex: null, last: -1, ch: 0, chT: 0 };
const TV_CHANNELS = [
  { name: 'Natureza', bg: ['#1b3a2b', '#3f6b4a', '#7fb069'] },
  { name: 'Jornal', bg: ['#0f2030', '#1d3a55', '#2c5277'] },
  { name: 'Aventura', bg: ['#2a1a45', '#5a3a7a', '#8a5fb0'] },
  { name: 'Esportes', bg: ['#0a3d2e', '#1a5f3f', '#3f9a58'] },
];
function drawTV(c, t) {
  // cicla os canais a cada ~18s
  const ch = Math.floor(t / 18) % TV_CHANNELS.length;
  const chan = TV_CHANNELS[ch];
  const g = c.createLinearGradient(0, 0, 0, 80);
  g.addColorStop(0, chan.bg[0]); g.addColorStop(0.6, chan.bg[1]); g.addColorStop(1, chan.bg[2]);
  c.fillStyle = g; c.fillRect(0, 0, 128, 80);
  if (ch === 0) {
    // Natureza: árvores balançando e um sol pulsante
    c.fillStyle = '#ffe066'; c.beginPath(); c.arc(100, 18, 9 + Math.sin(t * 2) * 1.2, 0, 7); c.fill();
    for (let i = 0; i < 4; i++) {
      const x = 14 + i * 30, sw = Math.sin(t * 1.5 + i) * 4;
      c.fillStyle = '#2d5a3a'; c.beginPath(); c.ellipse(x + sw, 50, 14, 22, 0, 0, 7); c.fill();
      c.fillStyle = '#1b3a2b'; c.fillRect(x - 1, 50, 2, 20);
    }
  } else if (ch === 1) {
    // Jornal: caixa de texto com linhas que "revezam" e um ícone de transmissão
    c.fillStyle = '#e8f0f5'; c.fillRect(12, 12, 78, 30);
    c.fillStyle = '#c0392b'; c.fillRect(12, 12, 78, 5);
    c.fillStyle = '#2c3e50';
    for (let i = 0; i < 4; i++) c.fillRect(18, 22 + i * 5, 50 - ((t * 3 + i * 7) % 12), 2);
    c.fillStyle = '#fff'; c.font = 'bold 10px sans-serif'; c.fillText('BN', 96, 22);
    const blink = Math.sin(t * 6) > 0;
    if (blink) { c.fillStyle = '#e63946'; c.fillRect(96, 60, 22, 8); }
  } else if (ch === 2) {
    // Aventura: um personagem se movendo e explosões de pontos
    const px = 20 + ((t * 14) % 88);
    c.fillStyle = '#f4d35e'; c.beginPath(); c.arc(px, 48, 6, 0, 7); c.fill();
    c.fillStyle = '#3a2a5a'; c.fillRect(px - 2, 54, 4, 14);
    c.fillStyle = '#ffd166';
    for (let i = 0; i < 10; i++) { c.globalAlpha = 0.4 + 0.5 * Math.abs(Math.sin(t * 3 + i)); c.fillRect((i * 23 + t * 8) % 128, 10 + (i * 11) % 40, 3, 3); }
    c.globalAlpha = 1;
  } else {
    // Esportes: campo com bola rolando
    c.fillStyle = '#2e7d32'; c.fillRect(0, 55, 128, 25);
    c.strokeStyle = '#fff'; c.lineWidth = 1; c.strokeRect(20, 58, 88, 18);
    const bx = 20 + ((t * 20) % 88);
    c.fillStyle = '#fff'; c.beginPath(); c.arc(bx, 67, 5, 0, 7); c.fill();
    c.fillStyle = '#000'; c.font = 'bold 9px sans-serif'; c.fillText('LIVE', 4, 12);
  }
  // logo do canal + volume
  c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(0, 72, 128, 8);
  c.fillStyle = '#fff'; c.font = '8px sans-serif'; c.fillText('BV TV · ' + chan.name, 4, 79);
}
export function tvTexture() {
  if (!_tv.tex) {
    _tv.cv = document.createElement('canvas');
    _tv.cv.width = 128; _tv.cv.height = 80;
    _tv.c = _tv.cv.getContext('2d');
    drawTV(_tv.c, 0);
    _tv.tex = new THREE.CanvasTexture(_tv.cv);
    _tv.tex.colorSpace = THREE.SRGBColorSpace;
    _tv.tex.anisotropy = 4;
  }
  return _tv.tex;
}
/** Avança o conteúdo da TV (time em segundos). Só redesenha ~5 vezes por segundo. */
export function updateTV(time) {
  if (!_tv.tex) return;
  const f = Math.floor(time * 5);
  if (f === _tv.last) return;
  _tv.last = f;
  drawTV(_tv.c, f / 5);
  _tv.tex.needsUpdate = true;
}
let _boardMat = null;
const _rugs = {};
function rugTexture(v) {
  const k = ((v % RUGS.length) + RUGS.length) % RUGS.length;
  if (_rugs[k]) return _rugs[k];
  const A = '#' + new THREE.Color(RUGS[k][0]).getHexString(), B = '#' + new THREE.Color(RUGS[k][1]).getHexString();
  const rnd = lcg(k + 77);
  return (_rugs[k] = canvasTexture(256, 256, (c) => {
    c.fillStyle = A; c.fillRect(0, 0, 256, 256);
    c.strokeStyle = B; c.lineWidth = 10; c.strokeRect(14, 14, 228, 228);
    c.lineWidth = 4; c.strokeRect(32, 32, 192, 192);
    c.fillStyle = B;
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      const x = 64 + i * 64, y = 64 + j * 64;
      c.beginPath(); c.moveTo(x, y - 20); c.lineTo(x + 20, y); c.lineTo(x, y + 20); c.lineTo(x - 20, y); c.fill();
    }
    c.fillStyle = A;
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      const x = 64 + i * 64, y = 64 + j * 64;
      c.beginPath(); c.moveTo(x, y - 8); c.lineTo(x + 8, y); c.lineTo(x, y + 8); c.lineTo(x - 8, y); c.fill();
    }
    for (let i = 0; i < 3200; i++) {
      c.fillStyle = rnd() < 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.05)';
      c.fillRect(rnd() * 256, rnd() * 256, 2, 2);
    }
  }));
}
const _paint = {};
function paintingTexture(v) {
  const k = ((v % 4) + 4) % 4;
  if (_paint[k]) return _paint[k];
  const pal = [['#8ecae6', '#ffb703', '#219ebc'], ['#ffcdb2', '#e5989b', '#6d6875'], ['#bde0fe', '#ffc8dd', '#a2d2ff'], ['#fde68a', '#f97316', '#7c2d12']][k];
  return (_paint[k] = canvasTexture(120, 144, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 144);
    g.addColorStop(0, pal[0]); g.addColorStop(0.62, '#fff8e7'); g.addColorStop(1, pal[2]);
    c.fillStyle = g; c.fillRect(0, 0, 120, 144);
    c.fillStyle = pal[1]; c.beginPath(); c.arc(86, 38, 15, 0, 7); c.fill();
    c.fillStyle = pal[2];
    c.beginPath(); c.moveTo(0, 112); c.quadraticCurveTo(40, 62, 82, 106); c.quadraticCurveTo(102, 86, 120, 102); c.lineTo(120, 144); c.lineTo(0, 144); c.fill();
    c.fillStyle = '#ffffff'; c.fillRect(38, 88, 26, 22);
    c.fillStyle = pal[1]; c.beginPath(); c.moveTo(33, 89); c.lineTo(51, 72); c.lineTo(69, 89); c.fill();
    c.fillStyle = pal[2]; c.fillRect(47, 97, 8, 13);
    c.strokeStyle = '#ffffff'; c.lineWidth = 8; c.strokeRect(0, 0, 120, 144);
  }));
}

// ───────────────────────── Cadeira
function chair(g, x, z, yaw, color = WOOD_L, office = false) {
  const c = new THREE.Group();
  c.position.set(x, 0, z);
  c.rotation.y = yaw;
  if (office) {
    const bk = black();
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const l = rbox(c, 0.3, 0.035, 0.05, bk, Math.cos(a) * 0.15, 0.06, Math.sin(a) * 0.15, 0.012);
      l.rotation.y = -a;
      sph(c, 0.03, bk, Math.cos(a) * 0.29, 0.03, Math.sin(a) * 0.29);
    }
    cyl(c, 0.03, 0.03, 0.34, chrome(), 0, 0.24, 0, 10);
    const f = fabric(color);
    rbox(c, 0.46, 0.09, 0.44, f, 0, 0.44, 0, 0.04);
    const back = rbox(c, 0.42, 0.5, 0.07, f, 0, 0.8, -0.21, 0.035);
    back.rotation.x = -0.08;
    for (const sx of [-1, 1]) {
      cyl(c, 0.015, 0.015, 0.2, bk, sx * 0.235, 0.55, -0.03, 8);
      rbox(c, 0.05, 0.03, 0.26, bk, sx * 0.235, 0.655, 0, 0.012);
    }
  } else {
    const w = wood(color), wd = wood(WOOD_D);
    for (const [lx, lz] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]]) box(c, 0.04, 0.44, 0.04, wd, lx, 0.22, lz);
    rbox(c, 0.44, 0.05, 0.44, w, 0, 0.45, 0, 0.02);
    rbox(c, 0.36, 0.035, 0.36, fabric(tint(color, 0.2)), 0, 0.487, 0.01, 0.015);
    for (const sx of [-0.18, 0.18]) box(c, 0.04, 0.52, 0.04, w, sx, 0.73, -0.2);
    rbox(c, 0.42, 0.1, 0.035, w, 0, 0.94, -0.2, 0.015);
    box(c, 0.42, 0.055, 0.03, w, 0, 0.76, -0.2);
  }
  g.add(c);
}

const BUILDERS = {
  bed(g, v) {
    const accent = ACCENTS[v % 8];
    const w = wood(WOOD), wd = wood(WOOD_D);
    for (const [lx, lz] of [[-0.8, -1.08], [0.8, -1.08], [-0.8, 1.08], [0.8, 1.08]]) rbox(g, 0.09, 0.12, 0.09, wd, lx, 0.06, lz, 0.02);
    rbox(g, 1.72, 0.2, 2.3, w, 0, 0.22, 0, 0.04);
    rbox(g, 1.84, 1.05, 0.1, wd, 0, 0.6, -1.2, 0.045);
    rbox(g, 1.58, 0.6, 0.03, fabric(tint(accent, 0.12)), 0, 0.66, -1.14, 0.012);
    rbox(g, 1.88, 0.07, 0.14, w, 0, 1.13, -1.2, 0.03);
    rbox(g, 1.84, 0.46, 0.09, wd, 0, 0.33, 1.2, 0.04);
    rbox(g, 1.62, 0.2, 2.2, fabric(0xfdfdfb), 0, 0.42, 0, 0.07);
    rbox(g, 1.68, 0.09, 1.5, fabric(accent), 0, 0.545, 0.38, 0.045);
    rbox(g, 1.68, 0.075, 0.32, fabric(0xffffff), 0, 0.565, -0.33, 0.035);
    for (const sx of [-0.4, 0.4]) rbox(g, 0.62, 0.13, 0.4, fabric(0xffffff), sx, 0.585, -0.82, 0.06);
    const cushion = rbox(g, 0.34, 0.3, 0.1, fabric(tint(accent, -0.22)), 0, 0.67, -0.6, 0.045);
    cushion.rotation.x = -0.25;
  },

  fridge(g) {
    const body = gloss(0xf3f6f8, { roughness: 0.28, metalness: 0.25 }), ch = chrome();
    for (const [lx, lz] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.2], [0.3, 0.2]]) cyl(g, 0.03, 0.03, 0.04, dark(), lx, 0.02, lz, 8);
    rbox(g, 0.76, 1.78, 0.66, body, 0, 0.91, -0.06, 0.05);
    rbox(g, 0.72, 0.52, 0.03, body, 0, 1.5, 0.265, 0.02);
    rbox(g, 0.72, 1.16, 0.03, body, 0, 0.62, 0.265, 0.02);
    for (const [y, h] of [[1.44, 0.3], [0.95, 0.5]]) {
      cyl(g, 0.014, 0.014, h, ch, -0.28, y, 0.315, 8);
      for (const e of [-1, 1]) rbox(g, 0.02, 0.02, 0.035, ch, -0.28, y + e * (h / 2 - 0.02), 0.295, 0.006);
    }
    rbox(g, 0.1, 0.1, 0.008, mat(0xef476f), 0.1, 1.56, 0.284, 0.003);
    rbox(g, 0.1, 0.14, 0.008, mat(0xffd166), 0.22, 0.8, 0.284, 0.003);
    rbox(g, 0.08, 0.08, 0.008, mat(0x06d6a0), -0.02, 1.42, 0.284, 0.003);
    sph(g, 0.014, mat(0xe63946), 0.1, 1.6, 0.29, 1, 1, 1, true);
    rbox(g, 0.18, 0.24, 0.08, mat(0xf78c6b), -0.18, 1.92, -0.1, 0.01);
    cyl(g, 0.07, 0.05, 0.1, mat(0xc97b4a, { roughness: 0.9 }), 0.18, 1.85, -0.15, 10);
    ico(g, 0.1, leafy(0x4fae5a), 0.18, 1.97, -0.15, 1, 1.1, 1);
  },

  stove(g) {
    const ch = chrome(), bk = mat(0x2d3136, { roughness: 0.4 });
    rbox(g, 0.78, 0.86, 0.66, gloss(0xf7f7f7), 0, 0.45, -0.04, 0.03);
    rbox(g, 0.8, 0.03, 0.68, gloss(0x2d3136, { roughness: 0.25 }), 0, 0.895, -0.04, 0.012);
    rbox(g, 0.6, 0.42, 0.03, gloss(0x33373d), 0, 0.4, 0.295, 0.02);
    rbox(g, 0.44, 0.24, 0.012, gloss(0x111417, { roughness: 0.1 }), 0, 0.37, 0.312, 0.01);
    rod(g, 0.014, 0.52, ch, 0, 0.66, 0.335);
    for (const sx of [-0.24, 0.24]) rbox(g, 0.02, 0.02, 0.04, ch, sx, 0.66, 0.317, 0.006);
    rbox(g, 0.72, 0.1, 0.02, mat(0xe8e8e8), 0, 0.79, 0.295, 0.01);
    for (let i = 0; i < 4; i++) rod(g, 0.025, 0.03, bk, -0.24 + i * 0.16, 0.79, 0.315, 'z', 10);
    for (const [bx, bz] of [[-0.19, -0.2], [0.19, -0.2], [-0.19, 0.1], [0.19, 0.1]]) {
      cyl(g, 0.095, 0.095, 0.012, mat(0x555b63), bx, 0.915, bz, 16);
      cyl(g, 0.06, 0.06, 0.016, mat(0x1a1d21), bx, 0.918, bz, 12);
    }
    const pot = gloss(0xe63946, { roughness: 0.3, metalness: 0.3 });
    cyl(g, 0.13, 0.115, 0.13, pot, 0.19, 0.99, -0.2, 16);
    cyl(g, 0.135, 0.135, 0.02, pot, 0.19, 1.065, -0.2, 16);
    sph(g, 0.022, bk, 0.19, 1.09, -0.2, 1, 1, 1, true);
    for (const sx of [-1, 1]) rbox(g, 0.06, 0.02, 0.03, bk, 0.19 + sx * 0.155, 1.02, -0.2, 0.008);
    cyl(g, 0.11, 0.09, 0.035, mat(0x2d3136, { metalness: 0.5, roughness: 0.4 }), -0.19, 0.94, 0.1, 16);
    rbox(g, 0.18, 0.02, 0.03, bk, -0.19, 0.95, 0.26, 0.008);
    sph(g, 0.05, mat(0xfff3c4), -0.19, 0.955, 0.1, 1, 0.3, 1);
    sph(g, 0.022, mat(0xffb703), -0.19, 0.968, 0.1, 1, 0.5, 1);
    rbox(g, 0.8, 0.2, 0.05, gloss(0xe8e8e8), 0, 0.99, -0.36, 0.015);
  },

  kitchenCounter(g) {
    const cab = mat(0xf0e6d2, { roughness: 0.6 }), door = mat(0xe2d5bd, { roughness: 0.55 }), ch = chrome();
    rbox(g, 1.9, 0.1, 0.56, dark(), 0, 0.05, -0.06, 0.01);
    rbox(g, 1.92, 0.74, 0.6, cab, 0, 0.47, -0.05, 0.02);
    for (const sx of [-0.64, 0, 0.64]) {
      rbox(g, 0.6, 0.5, 0.025, door, sx, 0.37, 0.255, 0.012);
      rbox(g, 0.6, 0.16, 0.025, door, sx, 0.74, 0.255, 0.012);
      rod(g, 0.012, 0.14, ch, sx, 0.74, 0.282);
      sph(g, 0.016, ch, sx + 0.22, 0.5, 0.275);
    }
    rbox(g, 1.98, 0.06, 0.68, wood(WOOD_D), 0, 0.87, -0.03, 0.02);
    cyl(g, 0.14, 0.1, 0.025, ceramic(), -0.55, 0.912, 0, 18);
    sph(g, 0.07, mat(0xf4a261), -0.55, 0.95, 0, 1, 0.7, 1);
    cyl(g, 0.045, 0.035, 0.1, gloss(0x4cc9f0), -0.15, 0.95, -0.12, 12);
    rbox(g, 0.36, 0.025, 0.24, wood(WOOD_L), 0.3, 0.912, 0.02, 0.01);
    sph(g, 0.055, mat(0xe63946), 0.22, 0.96, 0.02, 1, 0.9, 1);
    sph(g, 0.045, mat(0x9bc53d), 0.34, 0.955, 0.07, 1.3, 0.8, 0.8);
    rod(g, 0.028, 0.2, mat(0xf78c6b), 0.38, 0.95, -0.04);
    lathe(g, [[0, 0], [0.07, 0], [0.14, 0.07], [0.15, 0.09], [0.13, 0.09], [0.06, 0.03]], gloss(0x7dd3fc, { side: THREE.DoubleSide }), 0.75, 0.9, -0.08, 16);
    sph(g, 0.05, mat(0xf78c6b), 0.72, 0.97, -0.08);
    sph(g, 0.05, mat(0xffd166), 0.8, 0.97, -0.05);
    sph(g, 0.045, mat(0xe63946), 0.76, 0.99, -0.13);
  },

  diningTable(g, v) {
    const wd = wood(WOOD_D);
    cyl(g, 0.52, 0.52, 0.02, wd, 0, 0.715, 0, 28);
    cyl(g, 0.5, 0.5, 0.05, wood(WOOD), 0, 0.745, 0, 28);
    cyl(g, 0.06, 0.075, 0.68, wd, 0, 0.37, 0, 12);
    cyl(g, 0.26, 0.3, 0.04, wd, 0, 0.02, 0, 18);
    lathe(g, [[0, 0], [0.045, 0], [0.06, 0.05], [0.035, 0.12], [0.045, 0.15]], gloss(0x7dd3fc, { side: THREE.DoubleSide }), 0, 0.77, 0, 14);
    cyl(g, 0.008, 0.008, 0.16, leaf(), 0, 0.98, 0, 6);
    sph(g, 0.05, mat(FLOWERS[v % FLOWERS.length]), 0, 1.08, 0, 1, 0.7, 1);
    sph(g, 0.022, mat(0xffd23f), 0, 1.085, 0.03, 1, 1, 1, true);
    for (const sx of [-1, 1]) {
      cyl(g, 0.12, 0.09, 0.016, ceramic(), sx * 0.3, 0.78, 0, 18);
      sph(g, 0.06, mat(0xf4a261), sx * 0.3, 0.8, 0, 1, 0.5, 1);
      cyl(g, 0.035, 0.028, 0.1, mat(0xbfe9ff, { transparent: true, opacity: 0.6, roughness: 0.05 }), sx * 0.3, 0.82, 0.2, 10);
    }
    chair(g, -0.72, 0, Math.PI / 2, WOOD_L);
    chair(g, 0.72, 0, -Math.PI / 2, WOOD_L);
  },

  toilet(g) {
    const cer = ceramic(), ch = chrome();
    lathe(g, [[0, 0], [0.15, 0], [0.17, 0.06], [0.13, 0.3], [0.2, 0.38], [0.215, 0.4]], cer, 0, 0, 0.06, 18);
    cyl(g, 0.16, 0.16, 0.01, water(), 0, 0.37, 0.06, 16).castShadow = false;
    ring(g, 0.175, 0.042, cer, 0, 0.42, 0.06);
    rbox(g, 0.44, 0.42, 0.2, cer, 0, 0.6, -0.3, 0.04);
    rbox(g, 0.46, 0.04, 0.22, cer, 0, 0.83, -0.3, 0.015);
    cyl(g, 0.03, 0.03, 0.02, ch, 0, 0.855, -0.3, 10);
    rod(g, 0.05, 0.1, mat(0xffffff, { roughness: 0.9 }), 0.34, 0.45, -0.1);
    rbox(g, 0.03, 0.03, 0.14, ch, 0.34, 0.45, -0.17, 0.008);
  },

  shower(g) {
    const cer = ceramic(), gl = glass(), fr = chrome();
    rbox(g, 0.94, 0.08, 0.94, cer, 0, 0.04, 0, 0.02);
    rbox(g, 0.8, 0.02, 0.8, mat(0xe3e9ee, { roughness: 0.3 }), 0, 0.085, 0, 0.008);
    cyl(g, 0.04, 0.04, 0.008, fr, 0, 0.097, 0, 10);
    for (const [w, d, x, z] of [[0.9, 0.02, 0, -0.45], [0.02, 0.9, -0.45, 0], [0.02, 0.9, 0.45, 0]]) box(g, w, 1.96, d, gl, x, 1.06, z).castShadow = false;
    for (const [x, z] of [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]]) rbox(g, 0.03, 2.0, 0.03, fr, x, 1.06, z, 0.008);
    rbox(g, 0.93, 0.03, 0.03, fr, 0, 2.05, -0.45, 0.008);
    for (const sx of [-1, 1]) rbox(g, 0.03, 0.03, 0.93, fr, sx * 0.45, 2.05, 0, 0.008);
    cyl(g, 0.018, 0.018, 1.86, fr, -0.31, 1.01, -0.4, 8);
    rbox(g, 0.03, 0.03, 0.34, fr, -0.31, 1.94, -0.24, 0.01);
    cyl(g, 0.11, 0.09, 0.03, fr, -0.31, 1.91, -0.08, 16);
    cyl(g, 0.1, 0.1, 0.006, mat(0x9aa5ad), -0.31, 1.892, -0.08, 16);
    rbox(g, 0.14, 0.06, 0.04, fr, -0.31, 1.1, -0.42, 0.015);
    rbox(g, 0.3, 0.02, 0.12, fr, 0.2, 1.2, -0.38, 0.008);
    cyl(g, 0.03, 0.03, 0.13, mat(0xf78fb3), 0.12, 1.275, -0.38, 10);
    cyl(g, 0.03, 0.03, 0.11, mat(0x4cc9f0), 0.2, 1.265, -0.38, 10);
    cyl(g, 0.025, 0.025, 0.09, mat(0xffd166), 0.28, 1.255, -0.38, 10);
    rod(g, 0.015, 0.5, fr, 0.45, 1.05, 0.12, 'z');
    rbox(g, 0.04, 0.34, 0.3, fabric(0x7fb7be), 0.475, 0.9, 0.12, 0.015);
    // Sistema de gotas de água caindo do chuveiro (atuado pelo updateShowerWaters)
    g.userData.water = makeShowerWater(-0.31, 1.88, -0.08);
    g.add(g.userData.water);
  },

  sink(g) {
    const ch = chrome();
    rbox(g, 0.7, 0.04, 0.44, dark(), 0, 0.02, -0.12);
    rbox(g, 0.72, 0.7, 0.46, mat(0xe8eef2, { roughness: 0.5 }), 0, 0.39, -0.12, 0.02);
    for (const sx of [-0.175, 0.175]) {
      rbox(g, 0.33, 0.56, 0.02, mat(0xd5dfe6, { roughness: 0.45 }), sx, 0.39, 0.115, 0.012);
      sph(g, 0.015, ch, sx + (sx < 0 ? 0.12 : -0.12), 0.45, 0.135);
    }
    rbox(g, 0.76, 0.05, 0.5, ceramic(), 0, 0.765, -0.11, 0.02);
    rbox(g, 0.48, 0.12, 0.32, ceramic(), 0, 0.83, -0.1, 0.05);
    rbox(g, 0.4, 0.02, 0.24, mat(0xcfe3ee, { roughness: 0.1 }), 0, 0.885, -0.1, 0.01);
    cyl(g, 0.02, 0.02, 0.2, ch, 0, 0.98, -0.3, 10);
    rbox(g, 0.03, 0.03, 0.16, ch, 0, 1.07, -0.23, 0.012);
    cyl(g, 0.014, 0.014, 0.05, ch, 0, 1.05, -0.1, 8);
    rbox(g, 0.56, 0.66, 0.03, wood(WOOD_L), 0, 1.48, -0.35, 0.02);
    rbox(g, 0.48, 0.58, 0.012, gloss(0xa8d8f0, { roughness: 0.05, metalness: 0.6 }), 0, 1.48, -0.332, 0.01);
    cyl(g, 0.035, 0.03, 0.12, mat(0xf78fb3), 0.27, 0.85, -0.16, 10);
    rbox(g, 0.1, 0.025, 0.06, mat(0xbfe9ff), -0.27, 0.802, -0.15, 0.012);
    cyl(g, 0.035, 0.03, 0.09, mat(0xffffff), -0.28, 0.84, -0.26, 10);
    cyl(g, 0.006, 0.006, 0.12, mat(0x4cc9f0), -0.29, 0.93, -0.26, 6);
    cyl(g, 0.006, 0.006, 0.12, mat(0xef476f), -0.27, 0.93, -0.26, 6);
  },

  sofa(g, v) {
    const color = ACCENTS[v % 8], f = fabric(color), fl = fabric(tint(color, 0.22)), fd = fabric(tint(color, -0.15));
    for (const [lx, lz] of [[-1.25, -0.32], [1.25, -0.32], [-1.25, 0.36], [1.25, 0.36]]) rbox(g, 0.08, 0.1, 0.08, wood(0x4a3b2f), lx, 0.05, lz, 0.02);
    rbox(g, 2.7, 0.26, 0.86, fd, 0, 0.23, 0, 0.06);
    rbox(g, 2.7, 0.56, 0.22, f, 0, 0.6, -0.34, 0.1);
    for (const cx of [-0.82, 0, 0.82]) {
      rbox(g, 0.78, 0.14, 0.6, fl, cx, 0.42, 0.08, 0.06);
      const bc = rbox(g, 0.76, 0.42, 0.16, f, cx, 0.72, -0.2, 0.07);
      bc.rotation.x = -0.12;
    }
    for (const sx of [-1, 1]) {
      rbox(g, 0.24, 0.56, 0.86, fd, sx * 1.36, 0.44, 0, 0.1);
      rbox(g, 0.22, 0.4, 0.06, f, sx * 1.36, 0.44, -0.34, 0.04);
    }
    const p1 = rbox(g, 0.34, 0.34, 0.12, fabric(tint(color, 0.5)), -1.0, 0.66, -0.02, 0.05);
    p1.rotation.set(-0.3, 0.25, 0.1);
    const p2 = rbox(g, 0.32, 0.32, 0.12, fabric(0xfff1d0), 1.02, 0.65, 0, 0.05);
    p2.rotation.set(-0.3, -0.3, -0.08);
  },

  armchair(g, v) {
    const color = [0xe09f3e, 0x5b8fb9, 0xc96f7a, 0x6a994e][v % 4];
    const f = fabric(color), fl = fabric(tint(color, 0.22)), fd = fabric(tint(color, -0.15)), w = wood(WOOD_D);
    for (const [lx, lz] of [[-0.34, -0.3], [0.34, -0.3], [-0.34, 0.32], [0.34, 0.32]]) cyl(g, 0.03, 0.022, 0.12, w, lx, 0.06, lz, 8);
    rbox(g, 0.84, 0.26, 0.8, fd, 0, 0.25, 0, 0.07);
    rbox(g, 0.84, 0.62, 0.22, f, 0, 0.62, -0.3, 0.1);
    rbox(g, 0.6, 0.14, 0.58, fl, 0, 0.42, 0.08, 0.06);
    const bc = rbox(g, 0.56, 0.4, 0.15, f, 0, 0.72, -0.17, 0.07);
    bc.rotation.x = -0.12;
    for (const sx of [-1, 1]) rbox(g, 0.18, 0.48, 0.8, fd, sx * 0.38, 0.42, 0, 0.085);
    const p = rbox(g, 0.3, 0.28, 0.1, fabric(tint(color, 0.45)), 0.05, 0.62, 0.02, 0.045);
    p.rotation.set(-0.35, -0.2, 0.08);
  },

  chair(g, v) {
    chair(g, 0, 0, 0, [WOOD_L, 0xe9c46a, 0x7fb7be, 0xf4a261][v % 4]);
  },

  tv(g) {
    const w = wood(WOOD), wd = wood(WOOD_D), bk = mat(0x33373d, { roughness: 0.5 }), ch = chrome();
    for (const [lx, lz] of [[-0.7, -0.2], [0.7, -0.2], [-0.7, 0.1], [0.7, 0.1]]) rbox(g, 0.06, 0.12, 0.06, w, lx, 0.06, lz, 0.015);
    rbox(g, 1.6, 0.36, 0.44, wd, 0, 0.3, -0.06, 0.03);
    for (const sx of [-0.52, 0, 0.52]) {
      rbox(g, 0.5, 0.28, 0.02, w, sx, 0.3, 0.165, 0.012);
      sph(g, 0.014, ch, sx + 0.19, 0.3, 0.18);
    }
    rbox(g, 0.5, 0.03, 0.26, bk, 0, 0.495, -0.08, 0.01);
    rbox(g, 0.1, 0.16, 0.06, bk, 0, 0.57, -0.1, 0.015);
    rbox(g, 1.6, 0.94, 0.06, gloss(0x1e2227, { roughness: 0.35 }), 0, 1.1, -0.08, 0.025);
    const screenMat = std({
      color: 0x101418, roughness: 0.18, metalness: 0.1, emissive: 0x000000, emissiveIntensity: 0, map: tvTexture(), emissiveMap: tvTexture(),
    });
    screenMat.userData.keepUV = true;
    screenMat.userData.noClass = true;   // liga/desliga em tempo de execução: precisa continuar sendo o mesmo material
    const screen = rbox(g, 1.5, 0.84, 0.012, screenMat, 0, 1.1, -0.046, 0.004);
    screen.castShadow = false;
    screen.userData.keep = true;
    g.userData.screen = screen;
    g.userData.screenMat = screenMat;
    rbox(g, 0.34, 0.07, 0.22, gloss(0xf2f2f2), 0.55, 0.515, -0.05, 0.02);
    sph(g, 0.012, mat(0x4ade80, { emissive: 0x4ade80, emissiveIntensity: 0.6 }), 0.45, 0.52, 0.062);
    rbox(g, 0.05, 0.02, 0.16, mat(0x2d3136), -0.5, 0.49, 0.02, 0.008);
    rbox(g, 0.16, 0.3, 0.16, mat(0x2d3136), -0.68, 0.63, -0.06, 0.02);
    rod(g, 0.05, 0.01, mat(0x555b63), -0.68, 0.58, 0.022, 'z', 12);
    rod(g, 0.025, 0.01, mat(0x555b63), -0.68, 0.7, 0.022, 'z', 12);
  },

  bookshelf(g, v) {
    const rnd = lcg(v + 11);
    const w = wood(WOOD), wd = wood(WOOD_D);
    rbox(g, 1.76, 1.86, 0.04, wd, 0, 0.93, -0.3, 0.01);
    for (const sx of [-1, 1]) rbox(g, 0.07, 1.86, 0.4, w, sx * 0.86, 0.93, -0.12, 0.015);
    rbox(g, 1.84, 0.06, 0.44, w, 0, 1.89, -0.12, 0.02);
    rbox(g, 1.72, 0.1, 0.4, wd, 0, 0.05, -0.12, 0.01);
    for (const y of [0.5, 0.94, 1.38]) rbox(g, 1.68, 0.045, 0.38, w, 0, y, -0.12, 0.01);
    for (const y of [0.1, 0.525, 0.965, 1.405]) {
      let x = -0.8;
      while (x < 0.66) {
        const r = rnd();
        if (r < 0.1) { x += 0.08 + rnd() * 0.1; continue; }
        if (r < 0.17 && y > 0.4) {
          // Objeto decorativo
          if (rnd() < 0.5) {
            cyl(g, 0.05, 0.035, 0.09, mat(0xc97b4a, { roughness: 0.9 }), x + 0.1, y + 0.045, -0.1, 10);
            ico(g, 0.085, leafy(0x4fae5a), x + 0.1, y + 0.17, -0.1, 1, 1.1, 1);
          } else {
            for (let k = 0; k < 3; k++) box(g, 0.2, 0.035, 0.15, mat(BOOKS[Math.floor(rnd() * BOOKS.length)]), x + 0.11, y + 0.018 + k * 0.036, -0.1);
          }
          x += 0.27;
          continue;
        }
        const bw = 0.045 + rnd() * 0.045, bh = 0.26 + rnd() * 0.1;
        const bk = box(g, bw, bh, 0.22, mat(BOOKS[Math.floor(rnd() * BOOKS.length)]), x + bw / 2, y + bh / 2, -0.1);
        let extra = 0.006;
        if (rnd() < 0.12) { bk.rotation.z = 0.2; bk.position.x += 0.03; extra = 0.045; }
        x += bw + extra;
      }
    }
    // Itens no topo
    lathe(g, [[0, 0], [0.05, 0], [0.09, 0.1], [0.05, 0.22], [0.07, 0.26]], gloss(0x4cc9f0, { side: THREE.DoubleSide }), -0.6, 1.92, -0.12, 14);
    rbox(g, 0.26, 0.2, 0.03, wood(WOOD_D), 0.1, 2.02, -0.14, 0.01);
    rbox(g, 0.2, 0.14, 0.01, mat(0x8ecae6), 0.1, 2.02, -0.122, 0.004);
    rbox(g, 0.3, 0.035, 0.2, mat(0x8b5cf6), 0.6, 1.94, -0.12, 0.006);
    rbox(g, 0.26, 0.035, 0.18, mat(0xe9c46a), 0.6, 1.975, -0.12, 0.006);
  },

  desk(g, v) {
    const wl = wood(WOOD_L), wd = wood(WOOD_D), w = wood(WOOD), ch = chrome(), bk = mat(0x33373d, { roughness: 0.5 });
    rbox(g, 1.86, 0.055, 0.84, wl, 0, 0.755, -0.55, 0.02);
    for (const sx of [-1, 1]) rbox(g, 0.06, 0.73, 0.76, wd, sx * 0.87, 0.365, -0.55, 0.015);
    rbox(g, 1.7, 0.42, 0.04, wd, 0, 0.5, -0.9, 0.01);
    rbox(g, 0.5, 0.62, 0.56, wd, 0.56, 0.31, 0.5, 0.02);
    for (const y of [0.15, 0.35, 0.54]) {
      rbox(g, 0.44, 0.17, 0.02, w, 0.56, y, 0.785, 0.01);
      sph(g, 0.014, ch, 0.56, y, 0.8);
    }
    // Monitor
    rbox(g, 0.66, 0.42, 0.04, gloss(0x1e2227, { roughness: 0.4 }), -0.3, 1.13, -0.74, 0.015);
    rbox(g, 0.6, 0.36, 0.01, screenMat('pc', 0.45, 0.95), -0.3, 1.13, -0.716, 0.004).castShadow = false;
    cyl(g, 0.025, 0.025, 0.2, bk, -0.3, 0.88, -0.76, 8);
    rbox(g, 0.26, 0.02, 0.18, bk, -0.3, 0.79, -0.74, 0.008);
    // Teclado e mouse
    rbox(g, 0.44, 0.022, 0.15, mat(0x2d3136), -0.3, 0.795, -0.42, 0.008);
    for (let r = 0; r < 3; r++) for (let i = 0; i < 10; i++) box(g, 0.034, 0.01, 0.034, mat(0x4a5568), -0.48 + i * 0.04, 0.81, -0.465 + r * 0.045);
    rbox(g, 0.065, 0.03, 0.1, mat(0x2d3136), 0.06, 0.795, -0.42, 0.014);
    // Caneca, caderno e luminária
    cyl(g, 0.04, 0.035, 0.09, ceramic(), 0.5, 0.83, -0.72, 12);
    const handle = tor(g, 0.028, 0.008, ceramic(), 0.545, 0.83, -0.72, Math.PI);
    handle.rotation.z = -Math.PI / 2;
    rbox(g, 0.18, 0.012, 0.24, mat(0x457b9d), 0.5, 0.789, -0.38, 0.004);
    rbox(g, 0.17, 0.02, 0.23, mat(0xfef3c7), 0.5, 0.8, -0.38, 0.006);
    rod(g, 0.007, 0.14, mat(0xef476f), 0.62, 0.795, -0.4, 'z', 6);
    cyl(g, 0.07, 0.08, 0.02, bk, -0.75, 0.795, -0.8, 12);
    cyl(g, 0.012, 0.012, 0.34, bk, -0.75, 0.96, -0.8, 6);
    const arm = rod(g, 0.012, 0.26, bk, -0.68, 1.17, -0.74, 'x', 6);
    arm.rotation.z = 0.5;
    cone(g, 0.08, 0.11, glowMat(0xffe2a8, 0.25, 1.2, { side: THREE.DoubleSide }), -0.58, 1.2, -0.72, 12).castShadow = false;
    chair(g, -0.5, 0.5, Math.PI, [0x3d6fb6, 0x2a9d8f, 0xe4572e, 0x8e7cc3][v % 4], true);
  },

  easel(g, v) {
    const w = wood(WOOD);
    for (const sx of [-1, 1]) { const l = rbox(g, 0.045, 1.56, 0.045, w, sx * 0.27, 0.78, -0.04, 0.012); l.rotation.z = sx * 0.06; }
    const back = rbox(g, 0.045, 1.5, 0.045, w, 0, 0.72, -0.3, 0.012);
    back.rotation.x = 0.24;
    rbox(g, 0.72, 0.045, 0.11, wood(WOOD_D), 0, 0.66, 0.07, 0.012);
    rbox(g, 0.66, 0.78, 0.035, mat(0xffffff), 0, 1.08, 0.02, 0.008);
    const pm = std({ map: paintingTexture(v), roughness: 0.9 });
    pm.userData.keepUV = true;
    add(g, planeGeo(0.6, 0.72), pm, 0, 1.08, 0.039, false);
    cyl(g, 0.02, 0.014, 0.1, mat(0x4cc9f0), 0.28, 0.73, 0.09, 8);
    cyl(g, 0.02, 0.014, 0.1, mat(0xef476f), 0.23, 0.73, 0.1, 8);
    cyl(g, 0.035, 0.03, 0.07, mat(0xf8f9fa), -0.22, 0.72, 0.09, 10);
  },

  target(g) {
    // Alvo de tiro: estante com alvo em camadas (cone, anéis e pontos de impacto)
    const w = wood(WOOD_D);
    for (const sx of [-1, 1]) rbox(g, 0.05, 1.5, 0.05, w, sx * 0.35, 0.75, 0, 0.012);
    rbox(g, 0.82, 0.05, 0.06, w, 0, 0.04, 0, 0.015);
    rbox(g, 0.82, 1.0, 0.04, mat(0x3a3a3a, { roughness: 0.7 }), 0, 1.2, 0, 0.01);
    // alvo em camadas
    const cx = 0, cz = 0.045;
    rbox(g, 0.56, 0.56, 0.02, mat(0xf4f4f4, { roughness: 0.9 }), cx, 1.35, cz, 0.01);
    rbox(g, 0.42, 0.42, 0.022, mat(0x1f2937), cx, 1.35, cz + 0.002, 0.01);
    rbox(g, 0.3, 0.3, 0.024, mat(0xf4f4f4), cx, 1.35, cz + 0.004, 0.01);
    rbox(g, 0.18, 0.18, 0.026, mat(0x2563eb), cx, 1.35, cz + 0.006, 0.01);
    rbox(g, 0.06, 0.06, 0.028, mat(0xf4f4f4), cx, 1.35, cz + 0.008, 0.01);
  },

  musicStool(g) {
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.5;
      cyl(g, 0.022, 0.03, 0.44, wood(WOOD_D), Math.cos(a) * 0.15, 0.21, Math.sin(a) * 0.15, 8);
    }
    ring(g, 0.14, 0.012, metal(METAL), 0, 0.16, 0);
    cyl(g, 0.2, 0.19, 0.04, wood(WOOD), 0, 0.43, 0, 18);
    cyl(g, 0.19, 0.2, 0.05, fabric(0x8e7cc3), 0, 0.465, 0, 18);
  },

  dumbbells(g) {
    const dk = mat(0x2d3748, { roughness: 0.5 }), iron = mat(0x1a202c, { roughness: 0.5, metalness: 0.4 });
    rbox(g, 0.92, 0.025, 0.92, mat(0x4a5568, { roughness: 0.95 }), 0, 0.0125, 0, 0.01);
    for (const sx of [-0.3, 0.3]) rbox(g, 0.05, 0.5, 0.3, dk, sx, 0.25, -0.27, 0.015);
    rbox(g, 0.7, 0.04, 0.3, dk, 0, 0.5, -0.27, 0.015);
    rbox(g, 0.7, 0.03, 0.26, dk, 0, 0.22, -0.27, 0.012);
    for (const [dx, y, r] of [[-0.15, 0.56, 0.07], [0.15, 0.56, 0.07], [-0.15, 0.28, 0.085], [0.15, 0.28, 0.085]]) {
      rod(g, 0.018, 0.3, metal(METAL), dx, y, -0.27);
      for (const e of [-0.13, 0.13]) rod(g, r, 0.05, iron, dx + e, y, -0.27, 'x', 10);
    }
    sph(g, 0.09, iron, 0.3, 0.11, 0.25, 1, 0.9, 1);
    tor(g, 0.055, 0.014, iron, 0.3, 0.2, 0.25);
    cyl(g, 0.04, 0.04, 0.2, mat(0x38bdf8), -0.32, 0.12, 0.28, 10);
    cyl(g, 0.02, 0.02, 0.04, mat(0xffffff), -0.32, 0.24, 0.28, 8);
  },

  treadmill(g) {
    const dk = mat(0x2d3748, { roughness: 0.5 }), st = metal(0x718096);
    rbox(g, 0.84, 0.14, 1.86, dk, 0, 0.09, 0, 0.04);
    rbox(g, 0.56, 0.02, 1.5, mat(0x1a202c, { roughness: 0.9 }), 0, 0.165, -0.12, 0.008);
    for (const sx of [-1, 1]) rbox(g, 0.1, 0.03, 1.6, mat(0x4a5568), sx * 0.35, 0.17, -0.1, 0.01);
    rbox(g, 0.84, 0.2, 0.3, dk, 0, 0.2, 0.78, 0.05);
    for (const sx of [-1, 1]) {
      const up = rbox(g, 0.06, 1.15, 0.07, st, sx * 0.36, 0.72, 0.76, 0.02);
      up.rotation.x = -0.1;
      rbox(g, 0.05, 0.05, 0.52, st, sx * 0.36, 0.98, 0.46, 0.02);
      rod(g, 0.03, 0.1, mat(0xef476f), sx * 0.36, 0.98, 0.2, 'z');
    }
    rbox(g, 0.8, 0.34, 0.12, gloss(0x1a202c), 0, 1.28, 0.78, 0.03);
    rbox(g, 0.42, 0.18, 0.012, screenMat('tread', 0.6, 1.0), 0, 1.3, 0.716, 0.004).castShadow = false;
    for (let i = 0; i < 4; i++) rbox(g, 0.05, 0.03, 0.01, mat([0x22c55e, 0xef476f, 0x38bdf8, 0xffd166][i]), -0.27 + i * 0.18, 1.165, 0.716, 0.004);
  },

  bike(g) {
    const dk = mat(0x2d3748, { roughness: 0.5 }), st = metal(0x718096), red = gloss(0xe4572e, { roughness: 0.35, metalness: 0.2 });
    rbox(g, 0.5, 0.06, 1.5, dk, 0, 0.03, 0, 0.02);
    for (const sz of [-0.68, 0.68]) rbox(g, 0.56, 0.06, 0.08, dk, 0, 0.05, sz, 0.02);
    rod(g, 0.27, 0.07, metal(0x9aa5ad), 0, 0.38, 0.5, 'x', 20);
    rod(g, 0.08, 0.1, dk, 0, 0.38, 0.5, 'x', 12);
    const seatPost = rbox(g, 0.05, 0.44, 0.05, st, 0, 0.27, -0.2, 0.015);
    seatPost.rotation.x = -0.15;
    rbox(g, 0.24, 0.07, 0.3, mat(0x1a202c, { roughness: 0.8 }), 0, 0.47, -0.16, 0.03);
    const mast = rbox(g, 0.05, 0.9, 0.05, st, 0, 0.5, 0.6, 0.015);
    mast.rotation.x = 0.1;
    rbox(g, 0.52, 0.045, 0.05, mat(0x1a202c), 0, 0.95, 0.55, 0.02);
    for (const sx of [-1, 1]) rod(g, 0.028, 0.12, mat(0x1a202c), sx * 0.24, 0.95, 0.55);
    const down = rbox(g, 0.06, 0.06, 0.86, red, 0, 0.33, 0.16, 0.02);
    down.rotation.x = -0.32;
    const up = rbox(g, 0.06, 0.06, 0.5, red, 0, 0.36, -0.02, 0.02);
    up.rotation.x = 0.5;
    rod(g, 0.02, 0.34, st, 0, 0.2, 0.3);
    for (const sx of [-1, 1]) rbox(g, 0.13, 0.03, 0.09, dk, sx * 0.19, 0.2 + sx * 0.1, 0.3 + sx * 0.04, 0.01);
    rbox(g, 0.22, 0.16, 0.04, gloss(0x1a202c), 0, 1.07, 0.64, 0.015);
    rbox(g, 0.16, 0.1, 0.01, screenMat('tread', 0.6, 1.0), 0, 1.07, 0.618, 0.003).castShadow = false;
  },

  chessTable(g) {
    const w = wood(0x6b4f3a), wd = wood(0x5a4230);
    for (const [lx, lz] of [[-0.36, -0.36], [0.36, -0.36], [-0.36, 0.36], [0.36, 0.36]]) rbox(g, 0.07, 0.7, 0.07, wd, lx, 0.35, lz, 0.015);
    rbox(g, 0.74, 0.05, 0.74, wd, 0, 0.68, 0, 0.01);
    rbox(g, 0.86, 0.06, 0.86, w, 0, 0.73, 0, 0.02);
    rbox(g, 0.64, 0.02, 0.64, wood(0x3d2c20), 0, 0.765, 0, 0.008);
    const tex = canvasTexture(64, 64, (c) => {
      for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { c.fillStyle = (i + j) % 2 ? '#6b4f3a' : '#f0d9b5'; c.fillRect(i * 8, j * 8, 8, 8); }
    });
    tex.magFilter = THREE.NearestFilter;
    const bm = std({ map: tex, roughness: 0.4 });
    bm.userData.keepUV = true;
    const board = add(g, planeGeo(0.58, 0.58), bm, 0, 0.777, 0, false);
    board.rotation.x = -Math.PI / 2;
    const pieces = [[-0.21, -0.21, 0xffffff], [-0.07, -0.14, 0xffffff], [0.07, -0.21, 0xffffff], [0.21, 0.21, 0x222222], [0.07, 0.14, 0x222222], [-0.07, 0.21, 0x222222], [0.21, -0.07, 0xffffff], [-0.21, 0.07, 0x222222]];
    for (const [px, pz, col] of pieces) {
      const m = gloss(col, { roughness: 0.3 });
      cyl(g, 0.024, 0.03, 0.02, m, px, 0.787, pz, 10);
      cyl(g, 0.013, 0.022, 0.05, m, px, 0.822, pz, 8);
      sph(g, 0.02, m, px, 0.86, pz, 1, 1, 1, true);
    }
    chair(g, -0.72, 0, Math.PI / 2, 0x5a4230);
    chair(g, 0.72, 0, -Math.PI / 2, 0x5a4230);
  },

  bench(g) {
    const w = wood(WOOD), iron = mat(0x374151, { roughness: 0.6, metalness: 0.5 });
    for (const sx of [-0.78, 0.78]) {
      rbox(g, 0.06, 0.44, 0.5, iron, sx, 0.22, 0.02, 0.015);
      const back = rbox(g, 0.06, 0.56, 0.06, iron, sx, 0.7, -0.22, 0.015);
      back.rotation.x = -0.14;
      rbox(g, 0.06, 0.05, 0.46, iron, sx, 0.6, 0.02, 0.015);
    }
    for (const z of [-0.1, 0.06, 0.22]) rbox(g, 1.84, 0.04, 0.14, w, 0, 0.46, z, 0.015);
    for (const [y, z] of [[0.66, -0.215], [0.8, -0.235], [0.94, -0.255]]) { const s = rbox(g, 1.84, 0.11, 0.035, w, 0, y, z, 0.015); s.rotation.x = -0.14; }
    for (const [sx, sz] of [[-0.82, -0.22], [0.82, -0.22], [-0.82, 0.24], [0.82, 0.24]]) cyl(g, 0.03, 0.02, 0.08, iron, sx, 0.04, sz, 8);
  },

  fountain(g) {
    const stone = plaster(0xcfd6dc, { side: THREE.DoubleSide }), stoneL = plaster(0xe2e8ee, { side: THREE.DoubleSide });
    const w = water(), jet = mat(0xbfe9ff, { transparent: true, opacity: 0.42, roughness: 0.05 });
    lathe(g, [[0, 0], [0.9, 0], [0.96, 0.08], [0.98, 0.36], [1.0, 0.42], [0.94, 0.46], [0.86, 0.44], [0.84, 0.3]], stone, 0, 0, 0, 28);
    cyl(g, 0.85, 0.85, 0.02, w, 0, 0.4, 0, 28).castShadow = false;
    lathe(g, [[0.16, 0], [0.13, 0.2], [0.1, 0.6], [0.12, 0.8], [0.2, 0.9]], stone, 0, 0.3, 0, 14);
    lathe(g, [[0.0, 0], [0.2, 0.02], [0.42, 0.14], [0.44, 0.18], [0.38, 0.17], [0.18, 0.08]], stoneL, 0, 1.18, 0, 20);
    cyl(g, 0.37, 0.37, 0.015, w, 0, 1.335, 0, 20).castShadow = false;
    lathe(g, [[0.06, 0], [0.05, 0.14], [0.08, 0.2], [0.03, 0.26]], stone, 0, 1.33, 0, 10);
    sph(g, 0.05, jet, 0, 1.61, 0).castShadow = false;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const j = cyl(g, 0.007, 0.016, 0.4, jet, Math.cos(a) * 0.29, 1.13, Math.sin(a) * 0.29, 5);
      j.rotation.z = Math.cos(a) * 0.36; j.rotation.x = -Math.sin(a) * 0.36;
      j.castShadow = false;
    }
    g.userData.fountain = true;
  },

  plant(g, v) {
    const pot = mat(0xc97b4a, { roughness: 0.85 }), soil = mat(0x5a3d28, { roughness: 1 });
    lathe(g, [[0, 0], [0.15, 0], [0.2, 0.3], [0.23, 0.34], [0.2, 0.34], [0.19, 0.3]], pot, 0, 0, 0, 16);
    cyl(g, 0.19, 0.19, 0.02, soil, 0, 0.31, 0, 16);
    if (v % 2 === 0) {
      cyl(g, 0.025, 0.035, 0.7, leaf(), 0, 0.66, 0, 6);
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + 0.3, y = 0.62 + (i % 3) * 0.2;
        const l = ico(g, 0.2, leafy([0x4fae5a, 0x3f9a58, 0x5cbd66][i % 3]), Math.cos(a) * 0.24, y, Math.sin(a) * 0.24, 1.3, 0.2, 0.7, 1);
        l.rotation.z = 0.5; l.rotation.y = -a;
      }
      ico(g, 0.2, leafy(0x5cbd66), 0, 1.2, 0, 1, 0.9, 1, 1);
      ico(g, 0.13, leafy(0x4fae5a), 0.1, 1.32, 0.05, 1, 0.9, 1, 1);
    } else {
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2, h = 0.62 + (i % 3) * 0.16, r = i === 0 ? 0 : 0.08;
        const l = cone(g, 0.075, h, leafy([0x3f9a58, 0x4fae5a, 0x2f7d4a][i % 3]), Math.cos(a) * r, 0.32 + h / 2, Math.sin(a) * r, 6);
        l.scale.z = 0.38; l.rotation.z = -0.16; l.rotation.y = -a;
      }
    }
  },

  lamp(g) {
    const md = metal(0x4a5568, { roughness: 0.4 });
    cyl(g, 0.17, 0.2, 0.035, md, 0, 0.018, 0, 16);
    cyl(g, 0.02, 0.02, 1.32, md, 0, 0.68, 0, 8);
    sph(g, 0.035, md, 0, 1.33, 0, 1, 1, 1, true);
    const shade = lathe(g, [[0.14, 0], [0.24, 0.3]], glowMat(0xffe2a8, 0.15, 1.3, { side: THREE.DoubleSide, roughness: 0.9 }), 0, 1.34, 0, 18);
    shade.castShadow = false;
    sph(g, 0.05, glowMat(0xfff3d0, 0.6, 2.0), 0, 1.46, 0).castShadow = false;
    const h = halo(1.5); h.position.set(0, 1.46, 0); g.add(h);
  },

  rug(g, v) {
    const [a] = RUGS[v % RUGS.length];
    rbox(g, 1.86, 0.02, 1.86, fabric(tint(a, -0.12)), 0, 0.011, 0, 0.008).castShadow = false;
    const m = std({ map: rugTexture(v), roughness: 1 });
    m.userData.keepUV = true;
    const top = add(g, planeGeo(1.8, 1.8), m, 0, 0.0225, 0, false);
    top.rotation.x = -Math.PI / 2;
    const fr = mat(0xf1e9d6, { roughness: 1 });
    for (let i = 0; i < 12; i++) for (const sz of [-1, 1]) box(g, 0.06, 0.012, 0.07, fr, -0.82 + i * 0.15, 0.008, sz * 0.96).castShadow = false;
  },

  flowerbed(g, v) {
    const rnd = lcg(v + 3), lf = leaf();
    rbox(g, 0.94, 0.2, 0.94, wood(0xa9825a), 0, 0.1, 0, 0.02);
    for (const [x, z, ww, dd] of [[0, 0.47, 0.98, 0.04], [0, -0.47, 0.98, 0.04], [0.47, 0, 0.04, 0.98], [-0.47, 0, 0.04, 0.98]]) rbox(g, ww, 0.05, dd, wood(0x8d6e63), x, 0.215, z, 0.012);
    rbox(g, 0.86, 0.04, 0.86, mat(0x5a3d28, { roughness: 1 }), 0, 0.2, 0, 0.01);
    for (let i = 0; i < 11; i++) {
      const fx = -0.34 + rnd() * 0.68, fz = -0.34 + rnd() * 0.68, h = 0.14 + rnd() * 0.16;
      const col = mat(FLOWERS[Math.floor(rnd() * FLOWERS.length)]);
      cyl(g, 0.01, 0.012, h, lf, fx, 0.22 + h / 2, fz, 5);
      ico(g, 0.024, mat(0xffd23f), fx, 0.232 + h, fz);
      for (let p = 0; p < 5; p++) { const a = (p / 5) * Math.PI * 2; ico(g, 0.034, col, fx + Math.cos(a) * 0.038, 0.224 + h, fz + Math.sin(a) * 0.038, 1, 0.42, 1); }
      if (i % 2) ico(g, 0.055, leafy(0x4fae5a), fx + 0.05, 0.25, fz - 0.02, 1, 0.5, 1);
    }
  },

  tree(g, v) { buildTree(g, v); },
  cafeCounter(g, v) {
    const w = wood(0x9b6b43), wd = wood(WOOD), top = gloss(0xf3e9dc, { roughness: 0.3 });
    rbox(g, 1.94, 0.08, 0.56, dark(), 0, 0.04, -0.05, 0.01);
    rbox(g, 1.96, 0.86, 0.62, w, 0, 0.51, -0.05, 0.025);
    for (let i = 0; i < 4; i++) rbox(g, 0.42, 0.66, 0.02, wd, -0.72 + i * 0.48, 0.5, 0.265, 0.012);
    rbox(g, 2.02, 0.06, 0.72, top, 0, 0.97, -0.03, 0.02);
    const side = v % 2 ? 1 : -1;
    rbox(g, 0.32, 0.2, 0.28, dark(), -0.6 * side, 1.1, -0.05, 0.025);
    const scr = rbox(g, 0.24, 0.15, 0.02, screenMat('pos', 0.5, 0.9), -0.6 * side, 1.3, 0.06, 0.006);
    scr.rotation.x = -0.3; scr.castShadow = false;
    cyl(g, 0.17, 0.17, 0.02, ceramic(), 0.45 * side, 1.01, 0, 18);
    cyl(g, 0.05, 0.05, 0.08, ceramic(), 0.45 * side, 1.05, 0, 10);
    cyl(g, 0.14, 0.14, 0.1, mat([0xf9a8d4, 0xfde68a, 0xbbf7d0][v % 3], { roughness: 0.7 }), 0.45 * side, 1.14, 0, 18);
    cyl(g, 0.145, 0.145, 0.02, mat(0xffffff, { roughness: 0.5 }), 0.45 * side, 1.195, 0, 18);
    sph(g, 0.03, mat(0xe63946), 0.45 * side, 1.225, 0, 1, 1, 1, true);
    cyl(g, 0.07, 0.07, 0.012, ceramic(), 0, 1.006, -0.02, 14);
    cyl(g, 0.045, 0.03, 0.06, ceramic(), 0, 1.04, -0.02, 12);
    cyl(g, 0.04, 0.04, 0.004, mat(0x6f4e37), 0, 1.068, -0.02, 12);
    lathe(g, [[0, 0], [0.05, 0], [0.075, 0.09], [0.05, 0.2], [0.06, 0.24]], gloss(0xffffff, { side: THREE.DoubleSide }), -0.2 * side, 1.0, -0.18, 12);
  },

  coffeeMachine(g) {
    const w = wood(0x9b6b43), top = gloss(0xf3e9dc, { roughness: 0.3 });
    rbox(g, 0.94, 0.08, 0.54, dark(), 0, 0.04, -0.1, 0.01);
    rbox(g, 0.96, 0.8, 0.6, w, 0, 0.48, -0.1, 0.025);
    for (const sx of [-0.24, 0.24]) {
      rbox(g, 0.42, 0.62, 0.02, wood(WOOD), sx, 0.47, 0.205, 0.012);
      sph(g, 0.015, chrome(), sx + (sx < 0 ? 0.15 : -0.15), 0.55, 0.225);
    }
    rbox(g, 1.0, 0.05, 0.66, top, 0, 0.905, -0.08, 0.02);
    const body = gloss(0x2d3748, { roughness: 0.3, metalness: 0.4 });
    rbox(g, 0.46, 0.46, 0.38, body, -0.12, 1.16, -0.18, 0.04);
    rbox(g, 0.4, 0.1, 0.12, body, -0.12, 1.3, 0.03, 0.03);
    cyl(g, 0.045, 0.04, 0.07, chrome(), -0.12, 1.215, 0.05, 12);
    rbox(g, 0.3, 0.02, 0.2, metal(METAL), -0.12, 0.94, 0.05, 0.008);
    cyl(g, 0.04, 0.03, 0.06, ceramic(), -0.12, 0.98, 0.05, 12);
    rbox(g, 0.2, 0.06, 0.01, screenMat('pos', 0.5, 1.0), -0.12, 1.3, 0.094, 0.004).castShadow = false;
    for (let i = 0; i < 3; i++) cyl(g, 0.04, 0.03, 0.06, ceramic(), 0.3, 0.96 + i * 0.035, 0.05, 12);
    cyl(g, 0.07, 0.07, 0.17, gloss(0x7c4a2d, { roughness: 0.2 }), 0.3, 1.015, -0.22, 14);
    cyl(g, 0.075, 0.075, 0.03, wood(WOOD_L), 0.3, 1.115, -0.22, 14);
  },

  vending(g) {
    const red = gloss(0xe63946, { roughness: 0.35, metalness: 0.2 });
    rbox(g, 0.86, 0.04, 0.7, dark(), 0, 0.02, -0.1);
    rbox(g, 0.86, 1.86, 0.72, red, 0, 0.95, -0.1, 0.04);
    rbox(g, 0.62, 1.16, 0.03, mat(0xf8f9fa, { roughness: 0.4 }), -0.08, 1.18, 0.262, 0.012);
    for (let r = 0; r < 3; r++) {
      rbox(g, 0.58, 0.02, 0.06, mat(0xc9d1d6), -0.08, 0.72 + r * 0.34, 0.28, 0.006);
      for (let i = 0; i < 4; i++) {
        const x = -0.3 + i * 0.145, y = 0.81 + r * 0.34;
        cyl(g, 0.042, 0.042, 0.14, gloss(PRODUCTS[(r * 4 + i) % PRODUCTS.length], { roughness: 0.3, metalness: 0.5 }), x, y, 0.285, 10);
        cyl(g, 0.036, 0.036, 0.01, chrome(), x, y + 0.075, 0.285, 10);
      }
    }
    box(g, 0.62, 1.16, 0.012, glass(), -0.08, 1.18, 0.3).castShadow = false;
    rbox(g, 0.14, 0.56, 0.03, dark(), 0.33, 1.18, 0.262, 0.012);
    rbox(g, 0.08, 0.05, 0.012, glowMat(0xffd166, 0.5, 1.0), 0.33, 1.36, 0.28, 0.004);
    for (let i = 0; i < 9; i++) box(g, 0.025, 0.025, 0.008, mat(0x9aa5ad), 0.3 + (i % 3) * 0.03, 1.26 - Math.floor(i / 3) * 0.04, 0.28);
    rbox(g, 0.03, 0.05, 0.01, mat(0x111417), 0.33, 1.0, 0.28, 0.004);
    rbox(g, 0.56, 0.2, 0.04, mat(0x1e2227), -0.08, 0.32, 0.262, 0.015);
    rbox(g, 0.5, 0.12, 0.02, gloss(0x111417), -0.08, 0.31, 0.285, 0.01);
    rbox(g, 0.88, 0.2, 0.74, gloss(0xffd166, { roughness: 0.4 }), 0, 1.98, -0.1, 0.04);
    rbox(g, 0.6, 0.08, 0.01, glowMat(0xffffff, 0.3, 1.2), 0, 1.98, 0.272, 0.004);
  },

  shelf(g, v) {
    const rnd = lcg(v + 29);
    const body = mat(0xe9ecef, { roughness: 0.5 }), side = mat(0xdee2e6), white = mat(0xffffff, { roughness: 0.6 });
    rbox(g, 1.84, 1.5, 0.05, body, 0, 0.75, -0.24, 0.01);
    for (const sx of [-1, 1]) rbox(g, 0.05, 1.5, 0.5, side, sx * 0.9, 0.75, 0, 0.012);
    for (const y of [0.1, 0.55, 1.0, 1.45]) rbox(g, 1.78, 0.04, 0.48, mat(0xf8f9fa), 0, y, 0, 0.01);
    for (const y of [0.12, 0.57, 1.02]) {
      for (let i = 0; i < 7; i++) {
        const h = 0.18 + rnd() * 0.16, col = PRODUCTS[Math.floor(rnd() * PRODUCTS.length)], x = -0.72 + i * 0.24, kind = rnd();
        if (kind < 0.5) {
          rbox(g, 0.17, h, 0.16, mat(col, { roughness: 0.6 }), x, y + h / 2, 0.04, 0.012);
          box(g, 0.12, 0.05, 0.006, white, x, y + h * 0.55, 0.123);
        } else if (kind < 0.8) {
          cyl(g, 0.055, 0.055, h, gloss(col, { roughness: 0.3 }), x, y + h / 2, 0.04, 12);
          cyl(g, 0.03, 0.03, 0.03, white, x, y + h + 0.015, 0.04, 8);
        } else {
          cyl(g, 0.06, 0.06, h * 0.8, metal(METAL), x, y + h * 0.4, 0.04, 12);
          box(g, 0.11, 0.05, 0.006, mat(col), x, y + h * 0.45, 0.103);
        }
      }
    }
    rbox(g, 1.84, 0.2, 0.52, mat(0x2a9d8f, { roughness: 0.5 }), 0, 1.6, 0, 0.03);
  },

  streetLamp(g) {
    const iron = metal(0x374151, { roughness: 0.5 });
    cyl(g, 0.13, 0.17, 0.22, iron, 0, 0.11, 0, 10);
    cyl(g, 0.09, 0.1, 0.12, iron, 0, 0.28, 0, 10);
    cyl(g, 0.045, 0.06, 3.1, iron, 0, 1.75, 0, 10);
    tor(g, 0.25, 0.03, iron, 0.25, 3.3, 0, Math.PI);
    rbox(g, 0.36, 0.09, 0.2, iron, 0.5, 3.3, 0, 0.03);
    sph(g, 0.1, glowMat(0xffe9a8, 0.2, 1.8), 0.5, 3.23, 0, 1, 0.6, 1).castShadow = false;
    const h = halo(2.6); h.position.set(0.5, 3.2, 0); g.add(h);
    const pool = lightPool(2.6); pool.position.set(0.5, 0.035, 0); g.add(pool);
  },

  nightstand(g) {
    const w = wood(WOOD), wd = wood(WOOD_D), ch = chrome();
    for (const [lx, lz] of [[-0.2, -0.17], [0.2, -0.17], [-0.2, 0.17], [0.2, 0.17]]) rbox(g, 0.05, 0.12, 0.05, wd, lx, 0.06, lz, 0.012);
    rbox(g, 0.52, 0.42, 0.44, w, 0, 0.33, 0, 0.03);
    rbox(g, 0.44, 0.16, 0.02, wd, 0, 0.43, 0.225, 0.01);
    rbox(g, 0.44, 0.14, 0.02, wd, 0, 0.24, 0.225, 0.01);
    sph(g, 0.018, ch, 0, 0.43, 0.24);
    sph(g, 0.018, ch, 0, 0.24, 0.24);
    // Abajur
    cyl(g, 0.06, 0.07, 0.02, dark(), 0.12, 0.55, -0.06, 10);
    cyl(g, 0.012, 0.012, 0.2, ch, 0.12, 0.66, -0.06, 6);
    const shade = lathe(g, [[0.07, 0], [0.12, 0.15]], glowMat(0xffe2a8, 0.15, 1.3, { side: THREE.DoubleSide, roughness: 0.9 }), 0.12, 0.74, -0.06, 14);
    shade.castShadow = false;
    const h = halo(1.1); h.position.set(0.12, 0.8, -0.06); g.add(h);
    // Despertador e livro
    rbox(g, 0.12, 0.08, 0.05, gloss(0xef476f), -0.12, 0.58, 0.06, 0.015);
    box(g, 0.09, 0.05, 0.01, mat(0xffffff), -0.12, 0.58, 0.087);
    rbox(g, 0.16, 0.03, 0.12, mat(0x457b9d), -0.1, 0.555, -0.1, 0.006);
  },

  wardrobe(g, v) {
    const w = wood(WOOD), wd = wood(WOOD_D), wl = wood(WOOD_L), ch = chrome();
    rbox(g, 1.86, 0.1, 0.5, wd, 0, 0.05, -0.05, 0.01);
    rbox(g, 1.84, 1.9, 0.56, w, 0, 1.05, -0.05, 0.03);
    rbox(g, 1.92, 0.07, 0.62, wd, 0, 2.035, -0.04, 0.02);
    for (const sx of [-1, 1]) {
      rbox(g, 0.86, 1.5, 0.025, wl, sx * 0.445, 1.17, 0.235, 0.012);
      rbox(g, 0.6, 1.1, 0.012, gloss(0xcfe3ee, { roughness: 0.08, metalness: 0.5 }), sx * 0.445, 1.22, 0.25, 0.004);
      cyl(g, 0.014, 0.014, 0.24, ch, sx * 0.07, 1.1, 0.262, 8);
    }
    rbox(g, 1.76, 0.22, 0.025, wd, 0, 0.26, 0.238, 0.01);
    for (const sx of [-0.45, 0.45]) sph(g, 0.018, ch, sx, 0.26, 0.262);
    // Caixa e chapéu em cima
    rbox(g, 0.5, 0.22, 0.36, fabric(ACCENTS[v % 8]), -0.5, 2.18, -0.05, 0.03);
    rbox(g, 0.52, 0.04, 0.38, fabric(tint(ACCENTS[v % 8], -0.2)), -0.5, 2.3, -0.05, 0.012);
    cyl(g, 0.17, 0.17, 0.02, fabric(0x8d6e63), 0.5, 2.08, -0.05, 14);
    cyl(g, 0.1, 0.11, 0.12, fabric(0x8d6e63), 0.5, 2.15, -0.05, 14);
    cyl(g, 0.112, 0.112, 0.03, fabric(0x5a3825), 0.5, 2.13, -0.05, 14);
  },

  bathtub(g) {
    const cer = ceramic(), ch = chrome();
    const rnd = lcg(41);
    for (const [lx, lz] of [[-0.8, -0.33], [0.8, -0.33], [-0.8, 0.33], [0.8, 0.33]]) sph(g, 0.05, ch, lx, 0.04, lz, 1, 0.8, 1);
    rbox(g, 1.9, 0.14, 0.86, cer, 0, 0.13, 0, 0.05);
    rbox(g, 1.9, 0.42, 0.09, cer, 0, 0.37, 0.385, 0.04);
    rbox(g, 1.9, 0.42, 0.09, cer, 0, 0.37, -0.385, 0.04);
    rbox(g, 0.09, 0.42, 0.86, cer, 0.905, 0.37, 0, 0.04);
    rbox(g, 0.09, 0.42, 0.86, cer, -0.905, 0.37, 0, 0.04);
    rbox(g, 1.72, 0.02, 0.68, water(), 0, 0.47, 0, 0.008).castShadow = false;
    const bub = mat(0xffffff, { transparent: true, opacity: 0.82, roughness: 0.15 });
    for (let i = 0; i < 16; i++) {
      const x = -0.78 + rnd() * 1.56, z = -0.28 + rnd() * 0.56, r = 0.04 + rnd() * 0.05;
      sph(g, r, bub, x, 0.485 + r * 0.4, z, 1, 0.8, 1, true).castShadow = false;
    }
    // Torneira e registros
    cyl(g, 0.02, 0.02, 0.22, ch, -0.86, 0.69, -0.3, 8);
    rbox(g, 0.03, 0.03, 0.16, ch, -0.86, 0.79, -0.22, 0.01);
    for (const sz of [-0.12, 0.12]) cyl(g, 0.025, 0.025, 0.05, ch, -0.86, 0.605, -0.3 + sz, 8);
    // Patinho de borracha
    sph(g, 0.06, mat(0xffd23f), 0.58, 0.52, 0.16, 1, 0.8, 1.2);
    sph(g, 0.035, mat(0xffd23f), 0.63, 0.585, 0.16);
    cone(g, 0.014, 0.04, mat(0xf78c6b), 0.675, 0.58, 0.16, 6).rotation.z = -Math.PI / 2;
    // Toalha no chão
    rbox(g, 0.5, 0.02, 0.3, fabric(0x7fb7be), 0.2, 0.012, 0.62, 0.008).castShadow = false;
  },

  coffeeTable(g) {
    const w = wood(WOOD), wd = wood(WOOD_D);
    for (const [lx, lz] of [[-0.8, -0.3], [0.8, -0.3], [-0.8, 0.3], [0.8, 0.3]]) rbox(g, 0.07, 0.36, 0.07, wd, lx, 0.18, lz, 0.015);
    rbox(g, 1.8, 0.05, 0.8, w, 0, 0.385, 0, 0.02);
    rbox(g, 1.6, 0.03, 0.62, wd, 0, 0.14, 0, 0.01);
    const m1 = rbox(g, 0.3, 0.02, 0.22, mat(0xe63946), -0.42, 0.42, 0.06, 0.005);
    m1.rotation.y = 0.3;
    const m2 = rbox(g, 0.28, 0.02, 0.2, mat(0x457b9d), -0.4, 0.44, 0.04, 0.005);
    m2.rotation.y = -0.15;
    cyl(g, 0.045, 0.04, 0.09, ceramic(), 0.36, 0.455, -0.12, 12);
    rbox(g, 0.05, 0.02, 0.16, mat(0x2d3136), 0.55, 0.42, 0.16, 0.008);
    cyl(g, 0.06, 0.05, 0.08, mat(0xc97b4a, { roughness: 0.85 }), 0.05, 0.45, 0.02, 10);
    ico(g, 0.09, leafy(0x4fae5a), 0.05, 0.56, 0.02, 1, 1, 1, 1);
    // Revistas na prateleira de baixo
    rbox(g, 0.34, 0.04, 0.26, mat(0xe9c46a), -0.4, 0.175, 0, 0.006);
    rbox(g, 0.3, 0.05, 0.24, mat(0x2a9d8f), 0.4, 0.18, 0.02, 0.006);
  },

  cashRegister(g) {
    const body = mat(0xe9ecef, { roughness: 0.5 }), top = gloss(0xf8f9fa, { roughness: 0.3 }), bk = mat(0x2d3748, { roughness: 0.5 });
    rbox(g, 1.9, 0.08, 0.7, dark(), 0, 0.04, 0, 0.01);
    rbox(g, 1.92, 0.8, 0.76, body, 0, 0.48, 0, 0.025);
    rbox(g, 2.0, 0.06, 0.86, top, 0, 0.91, 0, 0.02);
    // Esteira
    rbox(g, 0.86, 0.02, 0.5, mat(0x1a202c, { roughness: 0.9 }), 0.48, 0.945, 0.04, 0.008);
    for (const sx of [-1, 1]) rbox(g, 0.04, 0.04, 0.54, metal(METAL), 0.48 + sx * 0.45, 0.955, 0.04, 0.01);
    // Caixa registradora (do lado do operador, -Z)
    rbox(g, 0.5, 0.18, 0.4, bk, -0.5, 1.03, -0.14, 0.03);
    rbox(g, 0.44, 0.05, 0.3, mat(0x4a5568), -0.5, 1.14, -0.16, 0.012);
    const scr = add(g, planeGeo(0.34, 0.2), screenMat('pos', 0.5, 0.9), -0.5, 1.3, -0.26, false);
    scr.rotation.y = Math.PI;
    rbox(g, 0.38, 0.26, 0.03, bk, -0.5, 1.3, -0.28, 0.01);
    // Visor do cliente
    rbox(g, 0.26, 0.1, 0.04, bk, -0.5, 1.2, 0.12, 0.012);
    box(g, 0.2, 0.05, 0.01, glowMat(0x34d399, 0.5, 1.0), -0.5, 1.2, 0.142).castShadow = false;
    // Compras na esteira
    rbox(g, 0.2, 0.26, 0.14, mat(0xf4a261, { roughness: 0.6 }), 0.3, 1.085, 0.02, 0.012);
    cyl(g, 0.06, 0.06, 0.2, gloss(0x4cc9f0), 0.56, 1.055, 0.08, 12);
    sph(g, 0.06, mat(0xe63946), 0.72, 1.01, -0.04, 1, 0.9, 1);
    sph(g, 0.06, mat(0x9bc53d), 0.66, 1.01, 0.14, 1, 0.9, 1);
  },

  workbench(g) {
    const w = wood(0x9b6b43), wd = wood(0x7a5230), st = metal(0x718096), iron = mat(0x374151, { roughness: 0.6, metalness: 0.5 });
    for (const [lx, lz] of [[-0.85, -0.32], [0.85, -0.32], [-0.85, 0.32], [0.85, 0.32]]) rbox(g, 0.1, 0.82, 0.1, wd, lx, 0.41, lz, 0.02);
    rbox(g, 1.9, 0.08, 0.86, w, 0, 0.86, 0, 0.02);
    rbox(g, 1.7, 0.04, 0.66, wd, 0, 0.26, 0, 0.01);
    // Morsa
    rbox(g, 0.2, 0.12, 0.26, iron, -0.7, 0.96, 0.2, 0.02);
    rbox(g, 0.16, 0.1, 0.06, iron, -0.7, 1.07, 0.1, 0.015);
    rbox(g, 0.16, 0.1, 0.06, iron, -0.7, 1.07, 0.26, 0.015);
    rod(g, 0.012, 0.3, st, -0.7, 1.0, 0.38, 'z', 6);
    rod(g, 0.008, 0.16, st, -0.7, 1.0, 0.44, 'x', 6);
    // Caixa de ferramentas
    rbox(g, 0.5, 0.2, 0.24, gloss(0xe63946, { roughness: 0.4 }), 0.5, 1.0, -0.18, 0.02);
    rbox(g, 0.52, 0.03, 0.26, gloss(0xc1121f), 0.5, 1.115, -0.18, 0.01);
    rod(g, 0.012, 0.3, st, 0.5, 1.16, -0.18, 'x', 6);
    // Engrenagem em montagem
    cyl(g, 0.14, 0.14, 0.05, metal(0xd9a441), 0, 0.93, 0.1, 12);
    cyl(g, 0.05, 0.05, 0.07, iron, 0, 0.94, 0.1, 10);
    // Martelo
    rod(g, 0.014, 0.3, wd, -0.3, 0.92, 0.26, 'x', 6);
    rbox(g, 0.05, 0.05, 0.12, iron, -0.15, 0.93, 0.26, 0.01);
    // Painel de ferramentas
    rbox(g, 1.8, 0.7, 0.04, w, 0, 1.45, -0.4, 0.01);
    for (let i = 0; i < 5; i++) {
      const x = -0.64 + i * 0.32;
      rod(g, 0.012, 0.24, st, x, 1.5, -0.36, 'z', 6);
      rbox(g, 0.07, 0.07, 0.05, iron, x, 1.62, -0.36, 0.012);
      rbox(g, 0.03, 0.2, 0.03, mat([0xe63946, 0xffd166, 0x06d6a0, 0x118ab2, 0xf78c6b][i]), x + 0.1, 1.42, -0.37, 0.008);
    }
    // Caixa de parafusos na prateleira
    rbox(g, 0.4, 0.2, 0.3, mat(0x457b9d), -0.4, 0.38, 0, 0.02);
    rbox(g, 0.4, 0.16, 0.3, mat(0xe9c46a), 0.3, 0.36, 0.02, 0.02);
  },

  hospitalBed(g) {
    const st = metal(0x9aa5ad), white = fabric(0xfdfdfb), blue = fabric(0x8ecae6), dk = dark();
    for (const [lx, lz] of [[-0.36, -0.82], [0.36, -0.82], [-0.36, 0.82], [0.36, 0.82]]) {
      cyl(g, 0.025, 0.025, 0.28, st, lx, 0.17, lz, 8);
      sph(g, 0.04, dk, lx, 0.04, lz);
    }
    rbox(g, 0.86, 0.08, 1.9, st, 0, 0.34, 0, 0.02);
    rbox(g, 0.82, 0.16, 1.84, white, 0, 0.46, 0, 0.05);
    rbox(g, 0.84, 0.07, 1.2, blue, 0, 0.565, 0.3, 0.03);
    rbox(g, 0.84, 0.05, 0.22, white, 0, 0.585, -0.2, 0.02);
    rbox(g, 0.6, 0.1, 0.34, white, 0, 0.59, -0.68, 0.05);
    // Cabeceira e peseira
    rbox(g, 0.9, 0.62, 0.05, st, 0, 0.7, -0.94, 0.02);
    rbox(g, 0.78, 0.42, 0.03, mat(0xe8ecef), 0, 0.7, -0.94, 0.01);
    rbox(g, 0.9, 0.4, 0.05, st, 0, 0.56, 0.94, 0.02);
    // Grades laterais
    for (const sx of [-1, 1]) {
      rod(g, 0.014, 0.9, st, sx * 0.43, 0.72, 0, 'z', 6);
      for (let i = 0; i < 4; i++) cyl(g, 0.01, 0.01, 0.2, st, sx * 0.43, 0.62, -0.36 + i * 0.24, 6);
    }
    // Monitor multiparamétrico
    rbox(g, 0.22, 0.16, 0.05, black(), 0.26, 1.1, -0.93, 0.012);
    box(g, 0.18, 0.11, 0.01, glowMat(0x34d399, 0.6, 1.0), 0.26, 1.1, -0.9).castShadow = false;
    cyl(g, 0.012, 0.012, 0.1, st, 0.26, 1.0, -0.93, 6);
  },

  blackboard(g) {
    const w = wood(WOOD), wd = wood(WOOD_D);
    if (!_boardMat) {
    const tex = canvasTexture(256, 128, (c) => {
      c.fillStyle = '#2f5d50'; c.fillRect(0, 0, 256, 128);
      for (let i = 0; i < 40; i++) { c.fillStyle = 'rgba(255,255,255,0.03)'; c.fillRect(Math.random() * 256, Math.random() * 128, 30 + Math.random() * 40, 2); }
      c.fillStyle = 'rgba(255,255,255,0.92)';
      c.font = 'bold 28px sans-serif'; c.fillText('2 + 3 = 5', 16, 40);
      c.font = 'bold 21px sans-serif'; c.fillText('a² + b² = c²', 16, 76);
      c.font = 'bold 15px sans-serif'; c.fillText('×  ÷  +  −', 16, 108);
      c.strokeStyle = 'rgba(255,255,255,0.92)'; c.lineWidth = 3;
      c.beginPath(); c.moveTo(168, 104); c.lineTo(234, 104); c.lineTo(234, 46); c.closePath(); c.stroke();
      c.fillStyle = '#ffd166'; c.fillRect(168, 112, 66, 4);
    });
    _boardMat = std({ map: tex, roughness: 0.9 });
    _boardMat.userData.keepUV = true;
    }
    const bm = _boardMat;
    for (const sx of [-1, 1]) {
      rbox(g, 0.08, 1.9, 0.08, wd, sx * 0.92, 0.95, -0.2, 0.02);
      rbox(g, 0.1, 0.06, 0.5, wd, sx * 0.92, 0.03, -0.1, 0.02);
    }
    rbox(g, 1.92, 1.2, 0.06, w, 0, 1.3, -0.2, 0.02);
    add(g, planeGeo(1.76, 1.04), bm, 0, 1.3, -0.168, false);
    rbox(g, 1.8, 0.04, 0.12, wd, 0, 0.74, -0.12, 0.01);
    for (let i = 0; i < 3; i++) rod(g, 0.012, 0.08, mat([0xffffff, 0xffd166, 0x8ecae6][i]), -0.4 + i * 0.2, 0.775, -0.1, 'x', 6);
    rbox(g, 0.14, 0.05, 0.08, mat(0x4a5568), 0.5, 0.785, -0.1, 0.01);
  },

  schoolDesk(g, v) {
    const w = wood(WOOD_L), wd = wood(WOOD_D), st = metal(0x718096);
    for (const [lx, lz] of [[-0.16, -0.4], [0.16, -0.4], [-0.16, -0.12], [0.16, -0.12]]) cyl(g, 0.016, 0.016, 0.42, st, lx, 0.21, lz, 6);
    rbox(g, 0.38, 0.04, 0.34, w, 0, 0.43, -0.26, 0.015);
    rbox(g, 0.36, 0.2, 0.03, w, 0, 0.7, -0.43, 0.012);
    for (const sx of [-0.16, 0.16]) cyl(g, 0.014, 0.014, 0.26, st, sx, 0.56, -0.43, 6);
    rbox(g, 0.74, 0.04, 0.4, w, 0, 0.64, 0.28, 0.015);
    for (const [lx, lz] of [[-0.33, 0.12], [0.33, 0.12], [-0.33, 0.44], [0.33, 0.44]]) cyl(g, 0.018, 0.018, 0.62, st, lx, 0.31, lz, 6);
    rbox(g, 0.66, 0.03, 0.32, wd, 0, 0.5, 0.28, 0.01);
    rbox(g, 0.22, 0.015, 0.28, mat(0xfef3c7), -0.08, 0.668, 0.26, 0.004);
    rod(g, 0.008, 0.16, mat(0xef476f), 0.14, 0.668, 0.26, 'z', 6);
    rbox(g, 0.2, 0.05, 0.14, mat(BOOKS[v % BOOKS.length]), 0.2, 0.54, 0.3, 0.008);
  },

  theaterSeat(g) {
    const red = fabric(0xb5172c), redD = fabric(0x8e1222), arm = mat(0x2d3748, { roughness: 0.5 });
    rbox(g, 0.4, 0.24, 0.08, arm, 0, 0.12, -0.2, 0.02);
    rbox(g, 0.5, 0.12, 0.5, redD, 0, 0.3, 0, 0.03);
    rbox(g, 0.48, 0.12, 0.46, red, 0, 0.42, 0.02, 0.05);
    const back = rbox(g, 0.5, 0.62, 0.12, red, 0, 0.74, -0.24, 0.05);
    back.rotation.x = -0.1;
    for (const sx of [-1, 1]) {
      rbox(g, 0.08, 0.3, 0.46, arm, sx * 0.28, 0.46, 0, 0.03);
      rbox(g, 0.1, 0.04, 0.4, redD, sx * 0.28, 0.63, 0.02, 0.015);
    }
    cyl(g, 0.035, 0.035, 0.02, dark(), 0.28, 0.655, 0.14, 10);
  },

  cinemaScreen(g) {
    const fr = mat(0x1a1a2e, { roughness: 0.6 });
    rbox(g, 3.9, 0.3, 0.3, fr, 0, 0.15, -0.3, 0.03);
    for (const sx of [-1, 1]) rbox(g, 0.14, 2.5, 0.2, fr, sx * 1.9, 1.4, -0.3, 0.03);
    rbox(g, 3.94, 0.14, 0.22, fr, 0, 2.62, -0.3, 0.03);
    const t = movieTexture();
    const m = std({ color: 0xffffff, map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.85, roughness: 0.5 });
    m.userData.keepUV = true;
    m.userData.noClass = true;
    add(g, planeGeo(3.6, 2.0), m, 0, 1.5, -0.2, false);
    for (const sx of [-1, 1]) rbox(g, 0.3, 2.4, 0.1, fabric(0x8e1222), sx * 1.72, 1.45, -0.14, 0.03);
    for (const sx of [-1, 1]) rbox(g, 0.3, 0.5, 0.25, black(), sx * 1.5, 0.3, 0.15, 0.03);
    for (let i = 0; i < 6; i++) sph(g, 0.04, glowMat(0xffe2a8, 0.4, 1.2), -1.5 + i * 0.6, 0.05, 0.3).castShadow = false;
  },

  barberChair(g) {
    const red = gloss(0xc1121f, { roughness: 0.35 }), ch = chrome();
    cyl(g, 0.3, 0.34, 0.05, ch, 0, 0.025, 0, 18);
    cyl(g, 0.05, 0.05, 0.36, ch, 0, 0.22, 0, 12);
    rbox(g, 0.52, 0.12, 0.5, red, 0, 0.46, 0.02, 0.05);
    const back = rbox(g, 0.5, 0.6, 0.1, red, 0, 0.82, -0.22, 0.05);
    back.rotation.x = -0.12;
    rbox(g, 0.3, 0.14, 0.08, red, 0, 1.19, -0.28, 0.04);
    for (const sx of [-1, 1]) {
      rbox(g, 0.07, 0.06, 0.42, ch, sx * 0.3, 0.66, 0.02, 0.02);
      cyl(g, 0.02, 0.02, 0.2, ch, sx * 0.3, 0.56, -0.14, 8);
      rbox(g, 0.09, 0.05, 0.36, red, sx * 0.3, 0.705, 0.02, 0.02);
      const l = cyl(g, 0.015, 0.015, 0.36, ch, sx * 0.18, 0.3, 0.3, 6);
      l.rotation.x = 0.9;
    }
    rbox(g, 0.4, 0.03, 0.16, ch, 0, 0.16, 0.42, 0.01);
    // Pente e tesoura no apoio
    rbox(g, 0.14, 0.012, 0.04, mat(0x2d3748), -0.3, 0.74, 0.12, 0.004);
    rod(g, 0.006, 0.12, ch, 0.3, 0.74, 0.1, 'z', 6);
    rod(g, 0.006, 0.12, ch, 0.31, 0.74, 0.12, 'z', 6);
  },

  chimney(g) {
    const brick = mat(0xa45a3d, { roughness: 0.95 }), brickD = mat(0x8a4a32, { roughness: 0.95 }), cap = mat(0x6b7280, { roughness: 0.8 });
    rbox(g, 0.9, 0.5, 0.9, brickD, 0, 0.25, 0, 0.03);
    rbox(g, 0.74, 3.2, 0.74, brick, 0, 2.1, 0, 0.03);
    for (let i = 0; i < 6; i++) rbox(g, 0.76, 0.04, 0.76, brickD, 0, 0.9 + i * 0.5, 0, 0.01);
    rbox(g, 0.86, 0.12, 0.86, cap, 0, 3.76, 0, 0.03);
    cyl(g, 0.2, 0.24, 0.3, cap, 0, 3.95, 0, 12);
    const sm = mat(0xe5e7eb, { transparent: true, opacity: 0.5, roughness: 1 });
    for (const [x, y, z, r] of [[0.1, 4.45, 0, 0.28], [0.32, 4.95, 0.1, 0.36], [0.6, 5.55, 0.2, 0.44]]) ico(g, r, sm, x, y, z, 1, 0.8, 1, 1).castShadow = false;
  },

  // ───────── Praia, rua e lazer
  palmTree(g, v) { buildPalm(g, v); },
  sunLounger(g, v) {
    const fr = wood(0xf3ead8), acc = ACCENTS[v % 8];
    for (const [lx, lz] of [[-0.3, -0.8], [0.3, -0.8], [-0.3, 0.8], [0.3, 0.8]]) rbox(g, 0.07, 0.26, 0.07, fr, lx, 0.13, lz, 0.015);
    rbox(g, 0.72, 0.07, 1.86, fr, 0, 0.29, 0, 0.02);
    rbox(g, 0.66, 0.07, 1.2, fabric(0xfdfdfb), 0, 0.36, 0.3, 0.03);
    const back = rbox(g, 0.66, 0.07, 0.72, fabric(0xfdfdfb), 0, 0.52, -0.62, 0.03);
    back.rotation.x = 0.62;
    rbox(g, 0.5, 0.02, 0.9, fabric(acc), 0, 0.405, 0.35, 0.01);
    rbox(g, 0.4, 0.1, 0.22, fabric(tint(acc, 0.25)), 0, 0.6, -0.74, 0.04).rotation.x = 0.62;
  },

  parasol(g, v) {
    const pole = mat(0xf3f3f3, { roughness: 0.5 }), c1 = fabric(ACCENTS[v % 8]), c2 = fabric(0xfdfdfb);
    cyl(g, 0.3, 0.34, 0.08, mat(0x6b7280, { roughness: 0.7 }), 0, 0.04, 0, 12);
    cyl(g, 0.025, 0.025, 2.3, pole, 0, 1.15, 0, 8);
    cone(g, 1.3, 0.46, c1, 0, 2.2, 0, 8);
    cone(g, 0.6, 0.26, c2, 0, 2.37, 0, 8);
    cyl(g, 1.3, 1.3, 0.06, c2, 0, 1.97, 0, 8);
    sph(g, 0.05, pole, 0, 2.52, 0, 1, 1, 1, true);
    // Nervuras da lona (sombras entre os panos)
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      rod(g, 0.014, 0.42, pole, Math.cos(a) * 0.16, 2.08, Math.sin(a) * 0.16, 'z', 6);
    }
  },

  tikiTorch(g) {
    const bamboo = mat(0xc9a66b, { roughness: 0.8 });
    cyl(g, 0.035, 0.045, 1.7, bamboo, 0, 0.85, 0, 8);
    for (const y of [0.35, 0.8, 1.25]) ring(g, 0.05, 0.012, mat(0x8d6e63, { roughness: 0.8 }), 0, y, 0);
    cyl(g, 0.12, 0.06, 0.16, mat(0x5a4a3f, { roughness: 0.8 }), 0, 1.76, 0, 10);
    cone(g, 0.085, 0.3, glowMat(0xff9a3c, 1.0, 2.6), 0, 1.99, 0, 8).castShadow = false;
    const h = halo(1.8); h.position.set(0, 2.0, 0); g.add(h);
  },

  campfire(g) {
    const st = mat(0x8d8f94, { roughness: 0.95, flatShading: true });
    for (let i = 0; i < 9; i++) { const a = i * Math.PI * 2 / 9; ico(g, 0.13, st, Math.cos(a) * 0.42, 0.07, Math.sin(a) * 0.42, 1, 0.8, 1); }
    for (let i = 0; i < 4; i++) { const l = cyl(g, 0.05, 0.06, 0.7, wood(0x6b4a2f), 0, 0.14, 0, 7); l.rotation.z = Math.PI / 2 - 0.25; l.rotation.y = i * Math.PI / 4; }
    cyl(g, 0.4, 0.44, 0.04, mat(0x2b2622, { roughness: 1 }), 0, 0.02, 0, 14);
    cone(g, 0.2, 0.6, glowMat(0xff8a2a, 1.1, 2.8), 0, 0.42, 0, 7).castShadow = false;
    cone(g, 0.12, 0.42, glowMat(0xffd166, 1.2, 3.0), 0.05, 0.36, 0.04, 6).castShadow = false;
    const h = halo(2.6); h.position.set(0, 0.6, 0); g.add(h);
    const p = lightPool(1.6); p.position.y = 0.03; g.add(p);
  },

  hammock(g, v) {
    const w = wood(WOOD_D), cl = fabric(ACCENTS[v % 8]), rope = mat(0xe8dcc0, { roughness: 0.9 });
    for (const sx of [-0.94, 0.94]) { cyl(g, 0.05, 0.06, 1.7, w, sx, 0.85, 0, 8); sph(g, 0.07, w, sx, 1.72, 0, 1, 1, 1, true); }
    const n = 7;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, x = -0.74 + t * 1.48;
      const y = 0.62 + 0.62 * (2 * t - 1) ** 2;
      const sgm = rbox(g, 1.48 / n + 0.03, 0.04, 0.62, cl, x, y, 0, 0.015);
      sgm.rotation.z = Math.atan(0.62 * 4 * (2 * t - 1) / 1.48);
    }
    for (const sx of [-1, 1]) for (const sz of [-0.28, 0.28]) {
      const r = cyl(g, 0.008, 0.008, 0.36, rope, sx * 0.82, 1.36, sz * 0.5, 5);
      r.rotation.z = sx * 0.9;
    }
  },

  lifeguardTower(g) {
    const w = wood(0xf3ead8), red = mat(0xe63946, { roughness: 0.6 }), wh = mat(0xfdfdfb, { roughness: 0.6 });
    for (const [lx, lz] of [[-0.75, -0.75], [0.75, -0.75], [-0.75, 0.75], [0.75, 0.75]]) {
      const leg = rbox(g, 0.1, 2.3, 0.1, w, lx, 1.15, lz, 0.02);
      leg.rotation.z = -lx * 0.08; leg.rotation.x = lz * 0.08;
    }
    rbox(g, 1.9, 0.1, 1.9, w, 0, 2.3, 0, 0.02);
    rbox(g, 1.5, 0.9, 1.3, wh, 0, 2.8, -0.15, 0.03);
    rbox(g, 1.56, 0.14, 1.36, red, 0, 3.3, -0.15, 0.03);
    box(g, 1.2, 0.5, 0.04, mat(0x2d3748, { roughness: 0.3, metalness: 0.3 }), 0, 2.95, 0.51);
    const roof = rbox(g, 1.9, 0.08, 1.9, red, 0, 3.58, -0.05, 0.02);
    roof.rotation.x = -0.12;
    for (const sx of [-0.92, 0.92]) {
      rbox(g, 0.05, 0.05, 1.8, w, sx, 3.05, 0, 0.01);
      for (const z of [-0.8, 0, 0.8]) rbox(g, 0.05, 0.7, 0.05, w, sx, 2.7, z, 0.01);
    }
    for (const sx of [-0.25, 0.25]) rbox(g, 0.05, 2.4, 0.05, w, sx, 1.2, 0.98, 0.01);
    for (let i = 0; i < 7; i++) rbox(g, 0.5, 0.04, 0.05, w, 0, 0.3 + i * 0.3, 0.98, 0.01);
    cyl(g, 0.02, 0.02, 1.5, w, 0.8, 4.3, -0.8, 6);
    box(g, 0.5, 0.3, 0.02, red, 0.54, 4.85, -0.8);
    const buoy = tor(g, 0.16, 0.05, mat(0xff7b00, { roughness: 0.5 }), -0.5, 2.85, 0.53);
    buoy.castShadow = false;
  },

  boat(g, v) {
    const hull = gloss([0xfdfdfb, 0x2a9d8f, 0xe76f51, 0x1d6f8a][v % 4], { roughness: 0.45, side: THREE.DoubleSide });
    const hw = wood(0xb07d4f), dk = wood(0xd2a679);
    const h = lathe(g, [[0, -0.38], [0.45, -0.34], [0.78, -0.05], [0.86, 0.3], [0.8, 0.3], [0.72, -0.02], [0.4, -0.26], [0, -0.3]], hull, 0, 0, 0, 14);
    h.scale.set(0.95, 1, 1.7);
    rbox(g, 1.2, 0.05, 2.1, dk, 0, -0.02, 0, 0.02);
    rbox(g, 1.38, 0.06, 0.3, hw, 0, 0.2, -0.5, 0.02);
    rbox(g, 1.2, 0.06, 0.3, hw, 0, 0.2, 0.45, 0.02);
    rbox(g, 0.22, 0.5, 0.3, mat(0x2d3748, { roughness: 0.5 }), 0, 0.42, -1.5, 0.04);
    cyl(g, 0.03, 0.03, 0.5, dark(), 0, 0.05, -1.55, 6);
    for (const sx of [-0.36, 0.36]) rod(g, 0.02, 1.6, hw, sx, 0.28, 0, 'z');
  },

  ferry(g) {
    const white = gloss(0xfdfdfb, { roughness: 0.5, side: THREE.DoubleSide }), navy = gloss(0x1d3557, { roughness: 0.5, side: THREE.DoubleSide });
    const red = gloss(0xe63946, { roughness: 0.5 }), dk = mat(0x2d3748, { roughness: 0.3, metalness: 0.4 });
    const h = lathe(g, [[0, -0.6], [0.9, -0.55], [1.35, -0.1], [1.45, 0.42], [1.38, 0.42], [1.28, -0.05], [0.85, -0.45], [0, -0.5]], white, 0, 0, 0, 18);
    h.scale.set(1, 1, 1.7);
    const band = lathe(g, [[0, -0.62], [0.92, -0.57], [1.37, -0.1], [1.41, 0.02]], navy, 0, 0, 0, 18);
    band.scale.set(1, 1, 1.7);
    const deck = cyl(g, 1.36, 1.36, 0.08, wood(0xd2a679), 0, 0.3, 0, 22);
    deck.scale.set(1, 1, 1.68);
    rbox(g, 1.7, 1.15, 2.0, white, 0, 0.92, -0.3, 0.06);
    rbox(g, 1.74, 0.4, 1.7, dk, 0, 1.12, -0.3, 0.03);
    rbox(g, 1.9, 0.08, 2.2, navy, 0, 1.54, -0.3, 0.03);
    rbox(g, 1.0, 0.7, 0.9, white, 0, 1.93, 0.2, 0.05);
    rbox(g, 1.04, 0.3, 0.7, dk, 0, 2.02, 0.2, 0.03);
    cyl(g, 0.22, 0.26, 0.9, red, 0, 2.03, -0.75, 12);
    cyl(g, 0.23, 0.23, 0.16, black(), 0, 2.55, -0.75, 12);
    cyl(g, 0.025, 0.025, 1.1, metal(0xd9dee3), 0, 2.85, 0.2, 6);
    box(g, 0.42, 0.26, 0.02, red, 0.22, 3.25, 0.2);
    // grades
    const n = 16;
    for (let i = 0; i < n; i++) {
      const a = i * Math.PI * 2 / n, a2 = (i + 1) * Math.PI * 2 / n;
      const x = Math.cos(a) * 1.28, z = Math.sin(a) * 2.15;
      cyl(g, 0.02, 0.02, 0.5, metal(0xd9dee3), x, 0.59, z, 5);
      const x2 = Math.cos(a2) * 1.28, z2 = Math.sin(a2) * 2.15;
      const rail = box(g, Math.hypot(x2 - x, z2 - z) + 0.02, 0.03, 0.03, metal(0xd9dee3), (x + x2) / 2, 0.84, (z + z2) / 2);
      rail.rotation.y = -Math.atan2(z2 - z, x2 - x);
    }
    for (const sx of [-0.88, 0.88]) { const r = tor(g, 0.16, 0.05, mat(0xff7b00, { roughness: 0.5 }), sx, 0.92, -0.3); r.rotation.y = Math.PI / 2; }
  },

  volleyballNet(g) {
    const pole = mat(0xf3f3f3, { roughness: 0.5, metalness: 0.3 }), line = mat(0x1a202c, { roughness: 0.9 });
    for (const sx of [-1.42, 1.42]) { cyl(g, 0.045, 0.05, 2.55, pole, sx, 1.275, 0, 8); cyl(g, 0.14, 0.16, 0.06, mat(0x6b7280, { roughness: 0.7 }), sx, 0.03, 0, 10); }
    box(g, 2.8, 0.06, 0.03, mat(0xfdfdfb, { roughness: 0.7 }), 0, 2.45, 0);
    box(g, 2.8, 0.05, 0.03, mat(0xfdfdfb, { roughness: 0.7 }), 0, 1.55, 0);
    box(g, 2.8, 0.86, 0.015, mat(0x2d3748, { transparent: true, opacity: 0.4, roughness: 0.9 }), 0, 2.0, 0).castShadow = false;
    for (let i = 1; i < 14; i++) box(g, 0.012, 0.86, 0.02, line, -1.4 + i * 0.2, 2.0, 0).castShadow = false;
    for (let i = 1; i < 5; i++) box(g, 2.8, 0.012, 0.02, line, 0, 1.55 + i * 0.18, 0).castShadow = false;
    for (const sx of [-1.4, 1.4]) cyl(g, 0.012, 0.012, 0.8, mat(0xe63946, { roughness: 0.6 }), sx, 2.6, 0, 5);
  },

  picnicTable(g, v) {
    const w = wood(0xb07d4f), wd = wood(0x8d6e63);
    rbox(g, 1.7, 0.07, 0.72, w, 0, 0.74, 0, 0.02);
    for (const sz of [-0.66, 0.66]) rbox(g, 1.7, 0.06, 0.28, w, 0, 0.44, sz, 0.02);
    for (const sx of [-0.62, 0.62]) {
      for (const sz of [-1, 1]) { const leg = rbox(g, 0.08, 0.92, 0.08, wd, sx, 0.37, sz * 0.475, 0.015); leg.rotation.x = -sz * 0.64; }
      rbox(g, 0.08, 0.07, 1.6, wd, sx, 0.4, 0, 0.015);
    }
    // lanche
    cyl(g, 0.15, 0.11, 0.12, wood(0xd2a679), 0.3, 0.835, 0.02, 12);
    rbox(g, 0.3, 0.03, 0.03, wood(0x8d6e63), 0.3, 0.91, 0.02, 0.01);
    sph(g, 0.11, mat(0x4caf50, { roughness: 0.6 }), -0.3, 0.86, -0.05, 1, 0.8, 1);
    cyl(g, 0.1, 0.1, 0.02, ceramic(), -0.05, 0.785, 0.12, 14);
    sph(g, 0.07, mat([0xef476f, 0xffd166, 0xf78c6b][v % 3], { roughness: 0.7 }), -0.05, 0.81, 0.12, 1, 0.6, 1);
    cyl(g, 0.035, 0.04, 0.2, gloss(0x7dd3fc, { transparent: true, opacity: 0.7, roughness: 0.1 }), -0.55, 0.875, 0.1, 10);
  },

  surfRack(g, v) {
    const w = wood(WOOD_D);
    for (const sx of [-0.9, 0.9]) rbox(g, 0.08, 1.5, 0.08, w, sx, 0.75, -0.2, 0.015);
    for (const y of [0.5, 1.3]) rbox(g, 1.9, 0.06, 0.06, w, 0, y, -0.2, 0.015);
    const cols = [0xff6b6b, 0x4cc9f0, 0xffd166, 0x06d6a0, 0xf78fb3];
    for (let i = 0; i < 5; i++) {
      const x = -0.68 + i * 0.34;
      const b = sph(g, 0.5, gloss(cols[(i + v) % 5], { roughness: 0.25 }), x, 1.02, 0.05, 0.26, 1.95, 0.05);
      b.rotation.x = -0.12;
      const st = box(g, 0.03, 1.7, 0.012, mat(0xfdfdfb, { roughness: 0.5 }), x, 1.02, 0.085);
      st.rotation.x = -0.12;
    }
  },

  foodCart(g, v) {
    const body = gloss([0xe63946, 0x2a9d8f, 0xf4a261][v % 3], { roughness: 0.45 }), wh = mat(0xfdfdfb, { roughness: 0.6 }), ch = chrome();
    rbox(g, 1.7, 0.8, 0.8, body, 0, 0.72, 0, 0.04);
    rbox(g, 1.8, 0.06, 0.9, ch, 0, 1.15, 0, 0.02);
    for (const sx of [-0.62, 0.62]) {
      const wheel = cyl(g, 0.3, 0.3, 0.08, mat(0x2d3748, { roughness: 0.8 }), sx, 0.3, 0.42, 16); wheel.rotation.x = Math.PI / 2;
      const hub = cyl(g, 0.1, 0.1, 0.1, ch, sx, 0.3, 0.43, 10); hub.rotation.x = Math.PI / 2;
    }
    rod(g, 0.02, 0.6, ch, 0.95, 0.95, 0, 'z');
    for (const sx of [-0.82, 0.82]) for (const sz of [-0.4, 0.2]) cyl(g, 0.02, 0.02, 1.05, ch, sx, 1.7, sz, 6);
    for (let i = 0; i < 6; i++) {
      const sgm = box(g, 0.3, 0.04, 0.9, i % 2 ? wh : body, -0.75 + i * 0.3, 2.2, -0.05);
      sgm.rotation.x = 0.2;
      box(g, 0.3, 0.14, 0.03, i % 2 ? wh : body, -0.75 + i * 0.3, 2.03, 0.4);
    }
    rbox(g, 0.5, 0.1, 0.3, gloss(0xf4a261, { roughness: 0.6 }), -0.4, 1.23, 0.12, 0.04);
    const dog = cyl(g, 0.05, 0.05, 0.26, gloss(0xd62828, { roughness: 0.5 }), -0.4, 1.31, 0.12, 8); dog.rotation.z = Math.PI / 2;
    cyl(g, 0.16, 0.11, 0.26, gloss(0xfdfdfb, { roughness: 0.6 }), 0.35, 1.31, 0.08, 12);
    sph(g, 0.16, mat(0xfff3b0, { roughness: 1 }), 0.35, 1.47, 0.08, 1, 0.6, 1);
    rbox(g, 1.2, 0.3, 0.05, mat(0xfff3b0, { roughness: 0.6 }), 0, 1.72, 0.42, 0.02);
    rbox(g, 0.5, 0.08, 0.06, gloss(0xd62828, { roughness: 0.5 }), 0, 1.72, 0.45, 0.03);
  },

  car(g, v) {
    const paint = gloss([0xe63946, 0x457b9d, 0xf4f4f4, 0x2a9d8f, 0xffd166, 0x2d3748][v % 6], { roughness: 0.3, metalness: 0.3 });
    const tyre = mat(0x1a1d21, { roughness: 0.9 }), gl = mat(0x1f2937, { roughness: 0.15, metalness: 0.6 }), bump = mat(0x2d3748, { roughness: 0.5 });
    rbox(g, 1.74, 0.5, 3.8, paint, 0, 0.5, 0, 0.12);
    rbox(g, 1.56, 0.5, 2.0, gl, 0, 0.95, -0.2, 0.14);
    rbox(g, 1.5, 0.06, 1.7, paint, 0, 1.21, -0.2, 0.03);
    for (const sx of [-0.82, 0.82]) for (const sz of [-1.2, 1.2]) {
      const w = cyl(g, 0.33, 0.33, 0.22, tyre, sx, 0.33, sz, 14); w.rotation.z = Math.PI / 2;
      const h = cyl(g, 0.17, 0.17, 0.24, chrome(), sx, 0.33, sz, 10); h.rotation.z = Math.PI / 2;
    }
    for (const sx of [-0.6, 0.6]) {
      rbox(g, 0.34, 0.14, 0.06, glowMat(0xfff3c4, 0.3, 1.6), sx, 0.6, 1.9, 0.03);
      rbox(g, 0.3, 0.12, 0.06, mat(0xd62828, { roughness: 0.3 }), sx, 0.62, -1.9, 0.03);
    }
    rbox(g, 1.8, 0.16, 0.14, bump, 0, 0.34, 1.9, 0.04);
    rbox(g, 1.8, 0.16, 0.14, bump, 0, 0.34, -1.9, 0.04);
  },

  statue(g) {
    const br = metal(0x6f8f7a, { roughness: 0.45, metalness: 0.7 }), st = plaster(0xd9d2c5);
    rbox(g, 1.3, 0.3, 1.3, st, 0, 0.15, 0, 0.03);
    rbox(g, 1.0, 0.9, 1.0, st, 0, 0.75, 0, 0.03);
    rbox(g, 1.14, 0.1, 1.14, st, 0, 1.25, 0, 0.03);
    cyl(g, 0.2, 0.32, 1.15, br, 0, 1.88, 0, 10);
    sph(g, 0.17, br, 0, 2.62, 0, 1, 1.1, 1, true);
    const arm = cyl(g, 0.06, 0.07, 0.8, br, 0.32, 2.5, 0, 8); arm.rotation.z = -0.7;
    const arm2 = cyl(g, 0.06, 0.07, 0.7, br, -0.3, 2.08, 0.05, 8); arm2.rotation.z = 0.35;
    rbox(g, 0.5, 0.25, 0.03, metal(0xe9c46a, { roughness: 0.4 }), 0, 0.8, 0.51, 0.01);
  },

  swing(g, v) {
    const pole = mat([0xe63946, 0x2a9d8f, 0x457b9d][v % 3], { roughness: 0.5 }), seat = wood(WOOD_L), chain = metal(0x9aa5ad);
    for (const sx of [-0.95, 0.95]) for (const sz of [-1, 1]) {
      const p = cyl(g, 0.04, 0.045, 2.2, pole, sx, 1.075, sz * 0.21, 8);
      p.rotation.x = -sz * 0.193;
    }
    rod(g, 0.045, 2.0, pole, 0, 2.15, 0, 'x');
    for (const sx of [-0.45, 0.45]) {
      rbox(g, 0.42, 0.05, 0.2, seat, sx, 0.5, 0, 0.02);
      for (const dx of [-0.18, 0.18]) cyl(g, 0.01, 0.01, 1.62, chain, sx + dx, 1.33, 0, 5);
    }
  },

  slide(g) {
    const col = gloss(0xffd166, { roughness: 0.4 }), red = gloss(0xef476f, { roughness: 0.4 }), blue = gloss(0x118ab2, { roughness: 0.4 });
    rbox(g, 0.8, 0.08, 0.7, col, 0.15, 1.5, -0.55, 0.02);
    for (const [lx, lz] of [[-0.22, -0.86], [0.52, -0.86], [-0.22, -0.24], [0.52, -0.24]]) rbox(g, 0.06, 1.5, 0.06, blue, lx, 0.75, lz, 0.01);
    for (const lz of [-0.86, -0.24]) { rbox(g, 0.8, 0.05, 0.05, red, 0.15, 2.15, lz, 0.01); rbox(g, 0.05, 0.65, 0.05, red, 0.52, 1.83, lz, 0.01); }
    for (const lz of [-0.8, -0.3]) { const r = cyl(g, 0.03, 0.03, 1.66, blue, -0.6, 0.75, lz, 6); r.rotation.z = -0.436; }
    for (let i = 1; i <= 5; i++) { const t = i / 6; rbox(g, 0.1, 0.04, 0.5, blue, -0.95 + 0.7 * t, 1.5 * t, -0.55, 0.01); }
    const ramp = rbox(g, 0.62, 0.06, 1.85, red, 0.15, 0.775, 0.375, 0.02); ramp.rotation.x = 0.9;
    for (const sx of [-0.18, 0.48]) { const rail = rbox(g, 0.05, 0.16, 1.85, col, sx, 0.84, 0.375, 0.02); rail.rotation.x = 0.9; }
  },

  sandbox(g) {
    const w = wood(0xc98b5a), sand = mat(0xf0deb0, { roughness: 1 });
    for (const [x, z, sx, sz] of [[0, -0.9, 1.9, 0.14], [0, 0.9, 1.9, 0.14], [-0.9, 0, 0.14, 1.7], [0.9, 0, 0.14, 1.7]]) rbox(g, sx, 0.24, sz, w, x, 0.12, z, 0.03);
    rbox(g, 1.68, 0.12, 1.68, sand, 0, 0.08, 0, 0.02);
    cyl(g, 0.16, 0.2, 0.24, sand, -0.3, 0.26, -0.2, 10); cone(g, 0.18, 0.2, sand, -0.3, 0.48, -0.2, 10);
    cyl(g, 0.1, 0.13, 0.16, sand, -0.05, 0.22, -0.35, 8); cone(g, 0.12, 0.14, sand, -0.05, 0.37, -0.35, 8);
    cyl(g, 0.1, 0.075, 0.16, gloss(0xef476f, { roughness: 0.4 }), 0.4, 0.22, 0.3, 12);
    rod(g, 0.012, 0.3, gloss(0x118ab2, { roughness: 0.4 }), 0.25, 0.16, 0.45, 'x');
    box(g, 0.1, 0.02, 0.08, gloss(0x118ab2, { roughness: 0.4 }), 0.42, 0.16, 0.45);
    sph(g, 0.07, mat(0xffd166, { roughness: 0.5 }), 0.1, 0.18, 0.5, 1, 1, 1, true);
  },

  subwayEntrance(g) {
    const st = plaster(0xd9d2c5), cap = mat(0x2d3748, { roughness: 0.6 }), gr = metal(0x9aa5ad);
    rbox(g, 1.9, 1.0, 0.16, st, 0, 0.5, -0.87, 0.03);
    rbox(g, 2.0, 0.1, 0.24, cap, 0, 1.05, -0.87, 0.02);
    for (const sx of [-0.87, 0.87]) { rbox(g, 0.16, 1.0, 1.6, st, sx, 0.5, 0, 0.03); rbox(g, 0.24, 0.1, 1.7, cap, sx, 1.05, 0, 0.02); }
    box(g, 1.58, 0.02, 1.58, mat(0x11151c, { roughness: 0.9 }), 0, 0.012, 0);
    for (let i = 0; i < 5; i++) rbox(g, 1.5, 0.05, 0.26, mat([0x6b7280, 0x5a6270, 0x4a515e, 0x3a404b, 0x2a2f38][i], { roughness: 0.8 }), 0, 0.07 - i * 0.012, 0.68 - i * 0.3, 0.01);
    cyl(g, 0.04, 0.04, 2.6, gr, 0.8, 1.3, 0.8, 8);
    rbox(g, 0.7, 0.7, 0.08, gloss(0x1d4ed8, { roughness: 0.4 }), 0.8, 2.75, 0.8, 0.04);
    const wm = mat(0xfdfdfb, { roughness: 0.5 });
    for (const sx of [-0.19, 0.19]) box(g, 0.07, 0.42, 0.02, wm, 0.8 + sx, 2.75, 0.85);
    for (const sx of [-1, 1]) { const d = box(g, 0.07, 0.44, 0.02, wm, 0.8 + sx * 0.095, 2.76, 0.85); d.rotation.z = sx * 0.5; }
    for (const sx of [-0.87, 0.87]) sph(g, 0.07, glowMat(0xfff3c4, 0.4, 1.8), sx, 1.16, 0.7, 1, 1, 1, true);
  },

  // ───────── Mais móveis de casa
  beanBag(g, v) {
    const c = ACCENTS[v % 8], cl = fabric(c);
    sph(g, 0.42, cl, 0, 0.26, 0.02, 1, 0.62, 1);
    sph(g, 0.3, cl, 0, 0.5, -0.14, 1, 0.8, 0.8);
    sph(g, 0.1, fabric(tint(c, 0.3)), 0, 0.36, 0.02, 1, 0.3, 1, true);
  },

  piano(g) {
    const bk = gloss(0x1a1a1e, { roughness: 0.25 }), wh = mat(0xfdfdfb, { roughness: 0.4 }), ivory = mat(0xf5f0e1, { roughness: 0.3 });
    rbox(g, 1.5, 1.2, 0.5, bk, 0, 0.6, -0.15, 0.04);
    rbox(g, 1.54, 0.06, 0.56, bk, 0, 1.22, -0.15, 0.02);
    rbox(g, 1.44, 0.07, 0.34, bk, 0, 0.72, 0.22, 0.02);
    rbox(g, 1.36, 0.025, 0.26, ivory, 0, 0.765, 0.24, 0.008);
    for (let i = 0; i < 17; i++) if (i % 7 !== 2 && i % 7 !== 6) box(g, 0.035, 0.02, 0.15, bk, -0.62 + i * 0.0775, 0.785, 0.19);
    for (const sx of [-0.68, 0.68]) rbox(g, 0.08, 0.7, 0.3, bk, sx, 0.35, 0.2, 0.02);
    const sh = rbox(g, 0.6, 0.3, 0.02, wh, 0, 0.98, 0.08, 0.005); sh.rotation.x = -0.25;
    for (const sx of [-0.5, 0.5]) cyl(g, 0.05, 0.05, 0.03, metal(0xe9c46a, { roughness: 0.35 }), sx, 0.72, 0.36, 10);
    for (const sx of [-0.62, 0.62]) { const ped = box(g, 0.05, 0.02, 0.12, metal(0xe9c46a, { roughness: 0.35 }), sx * 0.25, 0.08, 0.16); ped.rotation.x = 0.3; }
  },

  speaker(g) {
    const bk = mat(0x1a1d21, { roughness: 0.7 }), dm = mat(0x3a3f47, { roughness: 0.5 });
    rbox(g, 0.5, 0.95, 0.44, bk, 0, 0.475, 0, 0.04);
    const w1 = cyl(g, 0.17, 0.17, 0.04, dm, 0, 0.32, 0.225, 16); w1.rotation.x = Math.PI / 2;
    const w2 = cyl(g, 0.1, 0.1, 0.04, dm, 0, 0.7, 0.225, 14); w2.rotation.x = Math.PI / 2;
    const c1 = cyl(g, 0.06, 0.06, 0.05, metal(0xd9dee3, { roughness: 0.3 }), 0, 0.32, 0.235, 10); c1.rotation.x = Math.PI / 2;
    sph(g, 0.018, glowMat(0x3ddc84, 1.0, 2.0), 0.17, 0.9, 0.225, 1, 1, 1, true);
  },
};

/** Constrói o modelo 3D de um item do catálogo. variant: inteiro para variar cores. */
export function buildFurniture(type, variant = 0) {
  const g = new THREE.Group();
  const fn = BUILDERS[type];
  if (fn) fn(g, variant);
  g.userData.type = type;
  return mergeStatic(g);
}

/** Caixa-surpresa que aparece no parque. */
export function buildLootBox() {
  const g = new THREE.Group();
  const red = gloss(0xef476f, { roughness: 0.5 }), gold = gloss(0xffd166, { roughness: 0.5 });
  rbox(g, 0.56, 0.42, 0.56, gold, 0, 0.21, 0, 0.03);
  rbox(g, 0.6, 0.14, 0.6, red, 0, 0.47, 0, 0.03);
  rbox(g, 0.1, 0.44, 0.58, red, 0, 0.22, 0, 0.01);
  rbox(g, 0.58, 0.44, 0.1, red, 0, 0.22, 0, 0.01);
  for (const sx of [-1, 1]) {
    const b = tor(g, 0.07, 0.022, red, sx * 0.075, 0.6, 0);
    b.rotation.z = sx * 0.6;
  }
  sph(g, 0.04, red, 0, 0.56, 0, 1, 1, 1, true);
  return mergeStatic(g);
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
