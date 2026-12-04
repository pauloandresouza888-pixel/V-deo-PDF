// Prédios do bairro: pisos, paredes com recorte dinâmico (corte estilo "casa de boneca"),
// portas, janelas, placas e o prédio residencial.

import * as THREE from 'three';
import { LOTS, HOUSE_STYLES, wallRuns, doorEdges, findLotAt } from '/shared/world.js';
import { mat, night, glowMat } from './furniture.js';

const TALL = 2.7, LOW = 0.35, INNER = 1.0;
const NX = [0, 1, 0, -1], NZ = [-1, 0, 1, 0];
const styleOf = (lot) => (lot.type === 'house' ? HOUSE_STYLES[lot.style] || HOUSE_STYLES[0] : lot.colors);
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function floorTexture(kind) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const c = cv.getContext('2d');
  const joint = 'rgba(60,40,20,0.22)';
  const noise = (base, n, cols) => {
    c.fillStyle = base; c.fillRect(0, 0, 64, 64);
    for (let i = 0; i < n; i++) { c.fillStyle = cols[i % cols.length]; c.fillRect((i * 37) % 64, (i * 53) % 64, 2, 2); }
  };
  if (kind === 'wood' || kind === 'wood2') {
    c.fillStyle = kind === 'wood' ? '#d9b48a' : '#c0935f'; c.fillRect(0, 0, 64, 64);
    c.fillStyle = kind === 'wood' ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.07)';
    c.fillRect(0, 0, 64, 16); c.fillRect(0, 32, 64, 16);
    c.fillStyle = joint;
    for (let y = 0; y < 64; y += 16) { c.fillRect(0, y, 64, 1); c.fillRect(((y / 16) % 2) * 32 + 16, y, 1, 16); }
  } else if (kind === 'tile') {
    c.fillStyle = '#ece8df'; c.fillRect(0, 0, 64, 64);
    c.fillStyle = 'rgba(0,0,0,0.07)';
    for (let i = 0; i < 64; i += 32) { c.fillRect(i, 0, 1, 64); c.fillRect(0, i, 64, 1); }
  } else if (kind === 'checker') {
    c.fillStyle = '#f6efe2'; c.fillRect(0, 0, 64, 64);
    c.fillStyle = '#cdbfa8'; c.fillRect(0, 0, 32, 32); c.fillRect(32, 32, 32, 32);
  } else if (kind === 'carpet') {
    noise('#6f93ba', 220, ['rgba(255,255,255,0.07)', 'rgba(0,0,0,0.06)']);
  } else if (kind === 'rubber') {
    noise('#5a6680', 260, ['rgba(255,255,255,0.08)', 'rgba(0,0,0,0.10)', 'rgba(120,200,255,0.12)']);
  } else if (kind === 'bath') {
    c.fillStyle = '#d3edf4'; c.fillRect(0, 0, 64, 64);
    c.fillStyle = 'rgba(40,110,140,0.18)';
    for (let i = 0; i < 64; i += 16) { c.fillRect(i, 0, 1, 64); c.fillRect(0, i, 64, 1); }
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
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
    this.windowMat = new THREE.MeshLambertMaterial({ color: 0xa9dcf5, emissive: 0xffd98a, emissiveIntensity: 0 });
    night.mats.push({ m: this.windowMat, day: 0.05, night: 0.95 });
    this.frameMat = mat(0xffffff);
    this._floors();
    this._walls(grid);
    this._doors(grid);
    this._signs();
    this._apartment();
  }

  _floor(x0, z0, x1, z1, kind, y = 0.02) {
    const w = x1 - x0 + 1, h = z1 - z0 + 1;
    const geo = new THREE.PlaneGeometry(w, h);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * h);
    const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: floorTexture(kind) }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x0 + w / 2, y, z0 + h / 2);
    m.receiveShadow = true;
    this.group.add(m);
  }

  _floors() {
    for (const lot of LOTS) {
      const s = lot.shell;
      if (!s || s.closed) continue;
      const kind = styleOf(lot).floor;
      this._floor(s.x0, s.z0, s.x1, s.z1, kind);
      if (s.bath) {
        this._floor(s.bath.x0, s.bath.z0, s.bath.x1, s.bath.z1, 'bath', 0.03);
      }
      // Soleira da porta
      for (const d of s.doors) {
        const c = d.cells[0], n = d.cells.length;
        const horizontal = d.side === 'N' || d.side === 'S';
        const z = d.side === 'N' ? s.z0 : d.side === 'S' ? s.z1 + 1 : c + 0.5;
        const x = d.side === 'W' ? s.x0 : d.side === 'E' ? s.x1 + 1 : c + n / 2;
        const mat2 = new THREE.Mesh(new THREE.BoxGeometry(horizontal ? n : 0.9, 0.03, horizontal ? 0.9 : n), mat(styleOf(lot).accent));
        mat2.position.set(x, 0.025, z);
        mat2.receiveShadow = true;
        this.group.add(mat2);
      }
    }
  }

  _walls(grid) {
    const runs = wallRuns(grid);
    const wallGeo = new THREE.BoxGeometry(1, 1, 0.16);
    wallGeo.translate(0, 0.5, 0);
    const capGeo = new THREE.BoxGeometry(1, 0.014, 0.22);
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
      const trim = lot.type === 'house' ? 0xffffff : 0xf4f6f8;
      const m = new THREE.Mesh(wallGeo, mat(color));
      m.position.set(px, 0, pz);
      m.rotation.y = r.o === 'H' ? 0 : Math.PI / 2;
      m.scale.set(len + 0.16, TALL, 1);
      m.castShadow = true; m.receiveShadow = true;
      const cap = new THREE.Mesh(capGeo, mat(trim));
      cap.position.y = 1.0;
      cap.scale.set((len + 0.2) / (len + 0.16), 1, 1);
      m.add(cap);
      this.group.add(m);

      const extras = new THREE.Group();
      extras.position.copy(m.position);
      extras.rotation.copy(m.rotation);
      if (r.n !== 4 && len >= 2) {
        for (let i = 0; i < len; i++) {
          if (i % 2 !== 1) continue;
          const off = i + 0.5 - len / 2;
          const win = new THREE.Mesh(new THREE.BoxGeometry(0.72, 1.0, 0.2), this.windowMat);
          win.position.set(off, 1.55, 0);
          extras.add(win);
          const frame = new THREE.Mesh(new THREE.BoxGeometry(0.82, 1.1, 0.17), this.frameMat);
          frame.position.set(off, 1.55, 0);
          extras.add(frame);
          const bar = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.0, 0.22), this.frameMat);
          bar.position.set(off, 1.55, 0);
          extras.add(bar);
        }
      }
      this.group.add(extras);
      this.walls.push({ mesh: m, extras, n: r.n, h: TALL });
    }
  }

  _doors(grid) {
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
      const post = new THREE.BoxGeometry(0.1, TALL, 0.2);
      const p1 = new THREE.Mesh(post, mat(color)); p1.position.set(-0.5, TALL / 2, 0); p1.castShadow = true;
      const p2 = new THREE.Mesh(post, mat(color)); p2.position.set(0.5, TALL / 2, 0); p2.castShadow = true;
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.14, 0.2), mat(color)); lintel.position.set(0, TALL - 0.07, 0);
      g.add(p1, p2, lintel);
      this.group.add(g);
      this.walls.push({ mesh: null, extras: g, n: d.n, h: TALL, isDoor: true });
    }
  }

  _signs() {
    for (const lot of LOTS) {
      if (!lot.sign) continue;
      const faceS = lot.z < 30 && lot.type !== 'house';
      const g = new THREE.Group();
      const x = lot.door.x + 2.6;
      const z = faceS ? lot.z + lot.h - 0.5 : lot.z + 0.5;
      g.position.set(x, 0, z);
      g.rotation.y = faceS ? 0 : Math.PI;
      const post = new THREE.BoxGeometry(0.09, 2.3, 0.09);
      const pm = mat(0x5a4a3f);
      const p1 = new THREE.Mesh(post, pm); p1.position.set(-1.15, 1.15, 0); p1.castShadow = true;
      const p2 = new THREE.Mesh(post, pm); p2.position.set(1.15, 1.15, 0); p2.castShadow = true;
      const tex = signTexture(lot.sign, lot.colors ? lot.colors.accent : 0x2a9d8f);
      const board = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.7, 0.1), [
        mat(0x5a4a3f), mat(0x5a4a3f), mat(0x5a4a3f), mat(0x5a4a3f),
        new THREE.MeshLambertMaterial({ map: tex }), new THREE.MeshLambertMaterial({ map: tex }),
      ]);
      board.position.set(0, 2.35, 0);
      board.castShadow = true;
      g.add(p1, p2, board);
      this.group.add(g);
    }
  }

  _apartment() {
    const lot = LOTS.find((l) => l.type === 'apartment');
    if (!lot) return;
    const s = lot.shell;
    const w = s.x1 - s.x0 + 1, d = s.z1 - s.z0 + 1, h = 3.3;
    const g = new THREE.Group();
    g.position.set(s.x0 + w / 2, 0, s.z0 + d / 2);
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(lot.colors.wall));
    body.position.y = h / 2; body.castShadow = true; body.receiveShadow = true;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.25, d + 0.4), mat(lot.colors.accent));
    roof.position.y = h + 0.125; roof.castShadow = true;
    g.add(body, roof);
    const winGeo = new THREE.BoxGeometry(0.8, 1.0, 0.1);
    const frGeo = new THREE.BoxGeometry(0.92, 1.12, 0.07);
    for (let floor = 0; floor < 2; floor++) {
      for (let i = 0; i < 3; i++) {
        const off = -w / 2 + 1.5 + i * ((w - 3) / 2);
        for (const side of [1, -1]) {
          const y = 0.95 + floor * 1.45;
          const fr = new THREE.Mesh(frGeo, this.frameMat); fr.position.set(off, y, side * (d / 2 + 0.01));
          const win = new THREE.Mesh(winGeo, this.windowMat); win.position.set(off, y, side * (d / 2 + 0.03));
          g.add(fr, win);
        }
        const offz = -d / 2 + 1.5 + i * ((d - 3) / 2);
        for (const side of [1, -1]) {
          const y = 0.95 + floor * 1.45;
          const fr = new THREE.Mesh(frGeo, this.frameMat); fr.position.set(side * (w / 2 + 0.01), y, offz); fr.rotation.y = Math.PI / 2;
          const win = new THREE.Mesh(winGeo, this.windowMat); win.position.set(side * (w / 2 + 0.03), y, offz); win.rotation.y = Math.PI / 2;
          g.add(fr, win);
        }
      }
    }
    // Porta de entrada (lado norte)
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.9, 2.2, 0.12), mat(lot.colors.accent));
    door.position.set(0, 1.1, -d / 2 - 0.03);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.1, 0.14), this.windowMat);
    glass.position.set(0, 1.4, -d / 2 - 0.04);
    const awning = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.12, 0.9), mat(lot.colors.accent));
    awning.position.set(0, 2.45, -d / 2 - 0.45); awning.castShadow = true;
    g.add(door, glass, awning);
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
        target = TALL + (LOW - TALL) * smooth(-0.15, 0.35, dot);
      }
      w.h += (target - w.h) * k;
      if (w.mesh) w.mesh.scale.y = w.h;
      w.extras.visible = w.h > 2.2;
    }
  }
}
