// Prédios do bairro: pisos, paredes com recorte dinâmico (corte estilo "casa de boneca"),
// portas, janelas, placas e o prédio residencial.

import * as THREE from 'three';
import { LOTS, HOUSE_STYLES, wallRuns, doorEdges, findLotAt } from '/shared/world.js';
import { mat, plaster, plasterTex, rbox, box, cyl, sph, mergeStatic, colorBox, mergeGeos, mergeWorld } from './geo.js';
import { night, glowMat } from './furniture.js';

const TALL = 2.7, LOW = 0.35, INNER = 1.0;
const NX = [0, 1, 0, -1], NZ = [-1, 0, 1, 0];
const styleOf = (lot) => (lot.type === 'house' ? HOUSE_STYLES[lot.style] || HOUSE_STYLES[0] : lot.colors);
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
  return (_floorMats[kind] = new THREE.MeshStandardMaterial({ map: t, roughness: FLOOR_ROUGH[kind] || 0.6 }));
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
  constructor(grid) {
    this.group = new THREE.Group();
    this.walls = [];
    this.windowMat = new THREE.MeshStandardMaterial({ color: 0xa9dcf5, roughness: 0.08, metalness: 0.35, emissive: 0xffd98a, emissiveIntensity: 0 });
    night.mats.push({ m: this.windowMat, day: 0.05, night: 0.95 });
    this.frameMat = mat(0xffffff, { roughness: 0.55 });
    // Paredes: reboco texturizado; a cor do reboco e do acabamento vai nos vértices
    this.wallMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, map: plasterTex(), roughness: 0.95 });
    this._floors();
    this._walls(grid);
    this._doors(grid);
    this._signs();
    this._apartment();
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
    const winGeo = new THREE.BoxGeometry(0.72, 1.0, 0.2);
    const frameGeo = new THREE.BoxGeometry(0.86, 1.14, 0.19);
    const barV = new THREE.BoxGeometry(0.04, 1.0, 0.215);
    const barH = new THREE.BoxGeometry(0.72, 0.04, 0.215);
    const sillGeo = new THREE.BoxGeometry(0.94, 0.05, 0.3);
    const byN = new Map();
    const bucket = (n) => { let b = byN.get(n); if (!b) { b = { walls: [], extras: [] }; byN.set(n, b); } return b; };
    const at = (geo, material, x, y, z) => {
      const m = new THREE.Mesh(geo, material);
      m.matrixAutoUpdate = false;
      m.matrixWorld.makeTranslation(x, y, z);
      return m;
    };
    for (const r of runs) {
      const len = r.b - r.a + 1;
      const mid = (r.a + r.b + 1) / 2;
      const px = r.o === 'H' ? mid : r.line, pz = r.o === 'H' ? r.line : mid;
      // Descobre o lote pelo lado interno da parede
      let lot = null;
      if (r.n === 4) lot = findLotAt(px + 0.5, pz + 0.5) || findLotAt(px - 0.5, pz - 0.5);
      else lot = findLotAt(px - NX[r.n] * 0.5, pz - NZ[r.n] * 0.5);
      if (!lot || !lot.shell || lot.shell.closed) continue;
      const color = styleOf(lot).wall;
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
          b.extras.push(at(winGeo, this.windowMat, wx, 1.55, wz));
          b.extras.push(at(frameGeo, this.frameMat, wx, 1.55, wz));
          b.extras.push(at(barV, this.frameMat, wx, 1.55, wz));
          b.extras.push(at(barH, this.frameMat, wx, 1.6, wz));
          b.extras.push(at(sillGeo, this.frameMat, wx, 0.955, wz));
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
      const g = new THREE.Group();
      g.position.set(px, 0, pz);
      g.rotation.y = d.o === 'H' ? 0 : Math.PI / 2;
      const color = styleOf(lot).accent;
      const am = mat(color, { roughness: 0.6 });
      rbox(g, 0.12, TALL, 0.22, am, -0.5, TALL / 2, 0, 0.02);
      rbox(g, 0.12, TALL, 0.22, am, 0.5, TALL / 2, 0, 0.02);
      rbox(g, 1.14, 0.16, 0.22, am, 0, TALL - 0.08, 0, 0.02);
      // Lanterna do lado de fora
      const out = d.o === 'H' ? NZ[d.n] : NX[d.n];
      rbox(g, 0.16, 0.12, 0.1, lantern, 0, TALL - 0.08, out * 0.14, 0.02).castShadow = false;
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
      const faceS = lot.face === 'S' || (!lot.face && lot.z < 45);
      const g = new THREE.Group();
      const x = lot.door.x + 2.6;
      const z = faceS ? lot.z + lot.h - 0.5 : lot.z + 0.5;
      g.position.set(x, 0, z);
      g.rotation.y = faceS ? 0 : Math.PI;
      const pm = mat(0x5a4a3f, { roughness: 0.7 });
      for (const sx of [-1.15, 1.15]) {
        rbox(g, 0.1, 2.3, 0.1, pm, sx, 1.15, 0, 0.02);
        sph(g, 0.07, pm, sx, 2.32, 0);
      }
      const tex = signTexture(lot.sign, lot.colors ? lot.colors.accent : 0x2a9d8f);
      const face = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 });
      face.userData.keepUV = true;
      const board = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.7, 0.1), [pm, pm, pm, pm, face, face]);
      board.position.set(0, 2.35, 0);
      board.castShadow = true;
      g.add(board);
      this.group.add(g);
    }
  }

  _apartment() {
    const lot = LOTS.find((l) => l.type === 'apartment');
    if (!lot) return;
    const s = lot.shell;
    const w = s.x1 - s.x0 + 1, d = s.z1 - s.z0 + 1, h = 5.2;
    const sd = lot.face === 'S' ? 1 : -1;   // lado da porta
    const g = new THREE.Group();
    g.position.set(s.x0 + w / 2, 0, s.z0 + d / 2);
    const wallM = plaster(lot.colors.wall), acc = mat(lot.colors.accent, { roughness: 0.6 });
    rbox(g, w, h, d, wallM, 0, h / 2, 0, 0.06);
    rbox(g, w + 0.06, 0.5, d + 0.06, mat(0x8a8f98, { roughness: 0.8 }), 0, 0.25, 0, 0.03);     // embasamento
    rbox(g, w + 0.4, 0.22, d + 0.4, acc, 0, h + 0.11, 0, 0.05);                               // cobertura
    rbox(g, w + 0.2, 0.14, d + 0.2, mat(0xf4f6f8, { roughness: 0.6 }), 0, h + 0.27, 0, 0.04);
    // Caixa d'água e aparelhos de ar-condicionado
    cyl(g, 0.55, 0.55, 0.7, mat(0x9aa5ad, { roughness: 0.5, metalness: 0.3 }), w / 2 - 1.4, h + 0.69, d / 2 - 1.3, 14);
    cyl(g, 0.6, 0.6, 0.06, mat(0x718096, { roughness: 0.5 }), w / 2 - 1.4, h + 1.07, d / 2 - 1.3, 14);
    for (const ax of [-1.6, 0.2]) {
      rbox(g, 0.7, 0.4, 0.3, mat(0xe8ecef, { roughness: 0.5 }), ax, h + 0.54, -d / 2 + 1.0, 0.04);
      cyl(g, 0.14, 0.14, 0.02, mat(0x4a5568), ax, h + 0.54, -d / 2 + 1.16, 12).rotation.x = Math.PI / 2;
    }
    for (let floor = 0; floor < 3; floor++) {
      for (let i = 0; i < 3; i++) {
        const off = -w / 2 + 1.5 + i * ((w - 3) / 2);
        const y = 0.95 + floor * 1.45;
        for (const side of [1, -1]) {
          rbox(g, 0.92, 1.12, 0.08, this.frameMat, off, y, side * (d / 2 + 0.01), 0.02);
          box(g, 0.8, 1.0, 0.1, this.windowMat, off, y, side * (d / 2 + 0.02));
          box(g, 0.04, 1.0, 0.12, this.frameMat, off, y, side * (d / 2 + 0.02));
          rbox(g, 0.98, 0.05, 0.2, this.frameMat, off, y - 0.585, side * (d / 2 + 0.07), 0.015);
          // Sacada
          rbox(g, 1.2, 0.07, 0.42, mat(0xdfe3e6, { roughness: 0.7 }), off, y - 0.62, side * (d / 2 + 0.22), 0.02);
          rbox(g, 1.2, 0.04, 0.04, acc, off, y - 0.2, side * (d / 2 + 0.41), 0.012);
          for (let k = 0; k < 7; k++) box(g, 0.03, 0.4, 0.03, acc, off - 0.57 + k * 0.19, y - 0.41, side * (d / 2 + 0.41));
        }
        const offz = -d / 2 + 1.5 + i * ((d - 3) / 2);
        for (const side of [1, -1]) {
          rbox(g, 0.08, 1.12, 0.92, this.frameMat, side * (w / 2 + 0.01), y, offz, 0.02);
          box(g, 0.1, 1.0, 0.8, this.windowMat, side * (w / 2 + 0.02), y, offz);
          box(g, 0.12, 1.0, 0.04, this.frameMat, side * (w / 2 + 0.02), y, offz);
          rbox(g, 0.2, 0.05, 0.98, this.frameMat, side * (w / 2 + 0.07), y - 0.585, offz, 0.015);
        }
      }
    }
    // Porta de entrada
    rbox(g, 2.6, 2.2, 0.12, acc, 0, 1.1, sd * (d / 2 + 0.03), 0.03);
    box(g, 1.8, 1.1, 0.14, this.windowMat, 0, 1.4, sd * (d / 2 + 0.04));
    box(g, 0.05, 1.1, 0.16, this.frameMat, 0, 1.4, sd * (d / 2 + 0.04));
    rbox(g, 3.2, 0.12, 0.9, acc, 0, 2.45, sd * (d / 2 + 0.45), 0.04);
    rbox(g, 2.8, 0.08, 0.7, mat(0xd6d9dc, { roughness: 0.8 }), 0, 0.04, sd * (d / 2 + 0.4), 0.02);
    mergeStatic(g);
    this.group.add(g);
  }

  /** Ajusta a altura das paredes conforme a direção da câmera. */
  update(camYaw, dt) {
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
      w.extras.visible = w.h > 2.2;
    }
  }
}
