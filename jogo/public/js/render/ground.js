// Chão do bairro: textura pintada em canvas (grama, ruas, calçadas, caminhos) + cenário ao redor.

import * as THREE from 'three';
import { W, H, LOTS, HOUSE_STYLES, STREETS_V, STREETS_H, STREET_W, streetKind } from '/shared/world.js';
import { mat, rbox, box, mergeStatic, icoGeo } from './geo.js';

const S = 24; // pixels por célula
const GRASS = ['#86cf74', '#73bd63', '#8ad47a', '#6fb85f', '#7cc66b'];
const FLOWERS = [0xff6b9d, 0xffd23f, 0xff4d4d, 0xffffff, 0xb388ff, 0xff9f1c];

function lcg(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function paintGround() {
  const cv = document.createElement('canvas');
  cv.width = W * S; cv.height = H * S;
  const c = cv.getContext('2d', { willReadFrequently: true });
  const rnd = lcg(20240607);
  const R = (a, b) => a + rnd() * (b - a);

  // Grama
  c.fillStyle = '#7cc66b';
  c.fillRect(0, 0, cv.width, cv.height);
  for (let i = 0; i < 30000; i++) {
    c.fillStyle = GRASS[Math.floor(rnd() * GRASS.length)];
    const s = 1 + Math.floor(rnd() * 3);
    c.fillRect(R(0, cv.width), R(0, cv.height), s, s);
  }
  // Manchas suaves
  for (let i = 0; i < 240; i++) {
    c.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(0,60,0,0.045)';
    c.beginPath(); c.ellipse(R(0, cv.width), R(0, cv.height), R(24, 90), R(14, 50), R(0, 3), 0, 7); c.fill();
  }

  const cell = (x, z, w, h, color) => { c.fillStyle = color; c.fillRect(x * S, z * S, w * S, h * S); };
  const tiles = (x, z, w, h, base, line, step = 1) => {
    cell(x, z, w, h, base);
    c.strokeStyle = line; c.lineWidth = 1;
    const st = step * S;
    for (let px = x * S; px <= (x + w) * S + 0.5; px += st) { c.beginPath(); c.moveTo(px + 0.5, z * S); c.lineTo(px + 0.5, (z + h) * S); c.stroke(); }
    for (let pz = z * S; pz <= (z + h) * S + 0.5; pz += st) { c.beginPath(); c.moveTo(x * S, pz + 0.5); c.lineTo((x + w) * S, pz + 0.5); c.stroke(); }
  };
  const speckle = (x, z, w, h, n, colors, size = 2) => {
    for (let i = 0; i < n; i++) {
      c.fillStyle = colors[Math.floor(rnd() * colors.length)];
      c.fillRect(R(x * S, (x + w) * S), R(z * S, (z + h) * S), size, size);
    }
  };

  // Lotes
  for (const lot of LOTS) {
    const { x, z, w, h } = lot;
    if (lot.type === 'house') {
      cell(x, z, w, h, '#86cf76');
      // Faixas de corte
      for (let j = 0; j < h; j++) if (j % 2) { c.fillStyle = 'rgba(255,255,255,0.05)'; c.fillRect(x * S, (z + j) * S, w * S, S); }
      speckle(x, z, w, h, 900, ['#92d982', '#7cc46c', '#9add8a']);
      // Caminho de pedras da porta até a calçada
      const s = lot.shell;
      const dx = s.doors[0].cells[0];
      const pz0 = lot.face === 'S' ? s.z1 + 1 : z;
      const ph = lot.face === 'S' ? (z + h) - (s.z1 + 1) : s.z0 - z;
      cell(dx, pz0, 1, ph, '#cdbf9f');
      for (let j = 0; j < ph * 2; j++) {
        c.fillStyle = j % 2 ? '#e3d7bd' : '#d8caa9';
        c.fillRect(dx * S + 2, pz0 * S + j * 12 + 1, S - 4, 10);
      }
      // Canteiro na frente da casa
      const bz = lot.face === 'S' ? (s.z1 + 1) * S : s.z0 * S - 9;
      c.fillStyle = '#6b4a34';
      c.fillRect(s.x0 * S, bz, (s.x1 - s.x0 + 1) * S, 9);
      for (let i = 0; i < 60; i++) {
        c.fillStyle = ['#ff6b9d', '#ffd23f', '#ffffff', '#b388ff', '#ff9f1c'][Math.floor(rnd() * 5)];
        c.fillRect(R(s.x0 * S, (s.x1 + 1) * S), bz + R(1, 6), 3, 3);
      }
      for (let i = 0; i < 40; i++) { c.fillStyle = '#4fae5a'; c.fillRect(R(s.x0 * S, (s.x1 + 1) * S), bz + R(1, 6), 3, 3); }
    } else if (lot.type === 'park') {
      cell(x, z, w, h, '#76c466');
      speckle(x, z, w, h, 1500, ['#82cf72', '#6cb85c', '#8ed67e']);
      // Caminhos de areia
      c.strokeStyle = '#d9c48f'; c.lineCap = 'round'; c.lineWidth = 2 * S + 2;
      const path = () => {
        c.beginPath(); c.moveTo(12 * S, (z + h) * S + 6); c.lineTo(12 * S, (z + 6) * S); c.stroke();
        c.beginPath(); c.moveTo(12 * S, (z - 1) * S); c.lineTo(12 * S, (z + 4.5) * S); c.stroke();
        c.beginPath(); c.moveTo(x * S - 6, (z + 5.5) * S); c.lineTo((x + w) * S + 6, (z + 5.5) * S); c.stroke();
      };
      path();
      c.strokeStyle = '#e9d7a8'; c.lineWidth = 2 * S - 6;
      path();
      c.fillStyle = '#e9d7a8';
      c.beginPath(); c.arc(12 * S, (z + 5.5) * S, 3.1 * S, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#d9c48f'; c.lineWidth = 2; c.beginPath(); c.arc(12 * S, (z + 5.5) * S, 3.1 * S + 1, 0, Math.PI * 2); c.stroke();
      speckle(x, z, w, h, 500, ['rgba(255,255,255,0.14)', 'rgba(120,90,40,0.12)']);
    } else if (lot.type === 'cafe') {
      tiles(x, z, w, h, '#d8a47f', 'rgba(110,60,30,0.28)', 0.5);
      speckle(x, z, w, h, 900, ['rgba(255,255,255,0.12)', 'rgba(90,50,20,0.10)']);
    } else if (lot.type === 'office') {
      tiles(x, z, w, h, '#cfd3d6', 'rgba(70,80,90,0.25)', 1);
      speckle(x, z, w, h, 900, ['rgba(255,255,255,0.16)', 'rgba(60,70,80,0.08)']);
    } else if (lot.type === 'gym') {
      cell(x, z, w, h, '#8d99ae');
      speckle(x, z, w, h, 2600, ['rgba(255,255,255,0.12)', 'rgba(0,0,0,0.10)', 'rgba(120,200,255,0.16)']);
      c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = 3;
      c.strokeRect((x + 0.6) * S, (z + 0.6) * S, (w - 1.2) * S, (h - 1.2) * S);
    } else if (lot.type === 'shop') {
      tiles(x, z, w, h, '#e6dcc8', 'rgba(120,100,70,0.22)', 0.5);
      speckle(x, z, w, h, 500, ['rgba(255,255,255,0.16)', 'rgba(90,80,60,0.08)']);
    } else if (lot.type === 'apartment') {
      cell(x, z, w, h, '#5b6068');
      speckle(x, z, w, h, 1400, ['rgba(255,255,255,0.06)', 'rgba(0,0,0,0.09)']);
      c.strokeStyle = 'rgba(244,241,230,0.85)'; c.lineWidth = 3;
      for (let i = 0; i <= 5; i++) { c.beginPath(); c.moveTo((x + 0.4 + i * 1.85) * S, (z + 0.3) * S); c.lineTo((x + 0.4 + i * 1.85) * S, (z + 2.6) * S); c.stroke(); }
    } else {
      tiles(x, z, w, h, '#e0d9cb', 'rgba(120,105,80,0.16)');
      speckle(x, z, w, h, 600, ['rgba(255,255,255,0.18)', 'rgba(90,80,60,0.10)']);
    }
  }

  // Ruas
  const sidewalk = '#d6d0c4', asphalt = '#565b64';
  for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
    const k = streetKind(x, z);
    if (!k) continue;
    c.fillStyle = k === 1 ? sidewalk : asphalt;
    c.fillRect(x * S, z * S, S, S);
  }
  // Juntas da calçada, granulado do asfalto e meio-fio
  for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
    const k = streetKind(x, z);
    if (k === 1) {
      c.strokeStyle = 'rgba(90,80,60,0.2)'; c.lineWidth = 1;
      c.strokeRect(x * S + 0.5, z * S + 0.5, S - 1, S - 1);
      for (let i = 0; i < 4; i++) { c.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.05)'; c.fillRect(x * S + R(0, S - 2), z * S + R(0, S - 2), 2, 2); }
    } else if (k === 2) {
      for (let i = 0; i < 7; i++) {
        c.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.09)';
        c.fillRect(x * S + R(0, S - 2), z * S + R(0, S - 2), 2, 2);
      }
      c.fillStyle = '#3d4148';
      if (streetKind(x - 1, z) === 1) c.fillRect(x * S, z * S, 3, S);
      if (streetKind(x + 1, z) === 1) c.fillRect((x + 1) * S - 3, z * S, 3, S);
      if (streetKind(x, z - 1) === 1) c.fillRect(x * S, z * S, S, 3);
      if (streetKind(x, z + 1) === 1) c.fillRect(x * S, (z + 1) * S - 3, S, 3);
    }
  }
  // Faixas centrais
  c.strokeStyle = '#f3e6b3'; c.lineWidth = 3; c.setLineDash([14, 12]);
  for (const sx of STREETS_V) {
    for (let z = 0; z < H; z++) {
      if (STREETS_H.some((sz) => z >= sz && z < sz + STREET_W)) continue;
      c.beginPath(); c.moveTo((sx + 2.5) * S, z * S); c.lineTo((sx + 2.5) * S, (z + 1) * S); c.stroke();
    }
  }
  for (const sz of STREETS_H) {
    for (let x = 0; x < W; x++) {
      if (STREETS_V.some((sx) => x >= sx && x < sx + STREET_W)) continue;
      c.beginPath(); c.moveTo(x * S, (sz + 2.5) * S); c.lineTo((x + 1) * S, (sz + 2.5) * S); c.stroke();
    }
  }
  c.setLineDash([]);
  // Faixas de pedestres nos cruzamentos
  c.fillStyle = '#f4f1e6';
  for (const sx of STREETS_V) for (const sz of STREETS_H) {
    for (let i = 0; i < 6; i++) {
      const o = i * 12 + 2;
      c.fillRect(sx * S + 2, (sz + 1) * S + o, S - 4, 8);             // atravessa a rua horizontal
      c.fillRect((sx + 4) * S + 2, (sz + 1) * S + o, S - 4, 8);
      c.fillRect((sx + 1) * S + o, sz * S + 2, 8, S - 4);             // atravessa a rua vertical
      c.fillRect((sx + 1) * S + o, (sz + 4) * S + 2, 8, S - 4);
    }
  }

  return { cv, c };
}

export function buildGround(stage) {
  const group = new THREE.Group();
  const { cv, c } = paintGround();
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = stage.renderer.capabilities.getMaxAnisotropy();
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(W, H),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(W / 2, 0, H / 2);
  mesh.receiveShadow = true;
  group.add(mesh);

  // Gramado externo (some na neblina)
  const outer = new THREE.Mesh(
    new THREE.PlaneGeometry(900, 900),
    new THREE.MeshStandardMaterial({ color: 0x6fb860, roughness: 1 }),
  );
  outer.rotation.x = -Math.PI / 2;
  outer.position.set(W / 2, -0.06, H / 2);
  group.add(outer);

  const rnd = lcg(777);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), sc = new THREE.Vector3();
  const greens = [0x4fae5a, 0x5cbd66, 0x46a053, 0x6cc872, 0x3f9a58];
  const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true });
  const isGrass = (x, z) => {
    const px = Math.floor(x * S), pz = Math.floor(z * S);
    if (px < 0 || pz < 0 || px >= cv.width || pz >= cv.height) return true;
    const d = c.getImageData(px, pz, 1, 1).data;
    return d[1] > d[0] + 12 && d[1] > d[2] + 12;
  };

  // Árvores ao redor do mapa (instanciadas)
  const spots = [];
  const add = (x, z) => { if (Math.hypot(x - W / 2, z - H / 2) > 0) spots.push([x, z]); };
  for (let i = 0; i < 150; i++) {
    const side = Math.floor(rnd() * 4);
    const d = 1.5 + rnd() * 22;
    const along = rnd();
    if (side === 0) add(along * W, -d);
    else if (side === 1) add(along * W, H + d);
    else if (side === 2) add(-d, along * H);
    else add(W + d, along * H);
  }
  // Evita árvores no meio das ruas que continuam para fora
  const filtered = spots.filter(([x, z]) => {
    const inV = STREETS_V.some((sx) => x > sx - 0.5 && x < sx + STREET_W + 0.5);
    const inH = STREETS_H.some((sz) => z > sz - 0.5 && z < sz + STREET_W + 0.5);
    return !(inV || inH);
  });
  const n = filtered.length;
  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.24, 1.4, 6);
  trunkGeo.translate(0, 0.7, 0);
  const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: 0x8a5a3c, roughness: 0.95, flatShading: true }), n);
  const leaves = new THREE.InstancedMesh(icoGeo(1, 1), leafMat, n * 3);
  filtered.forEach(([x, z], i) => {
    const s = 0.85 + rnd() * 0.7;
    q.setFromAxisAngle(up, rnd() * 6.28);
    m.compose(v.set(x, 0, z), q, sc.set(s, s, s));
    trunks.setMatrixAt(i, m);
    m.compose(v.set(x, 2.0 * s, z), q, sc.set(s, s * 1.05, s));
    leaves.setMatrixAt(i, m);
    m.compose(v.set(x + 0.45 * s, 2.7 * s, z - 0.25 * s), q, sc.set(s * 0.62, s * 0.62, s * 0.62));
    leaves.setMatrixAt(i + n, m);
    m.compose(v.set(x - 0.4 * s, 2.55 * s, z + 0.3 * s), q, sc.set(s * 0.55, s * 0.55, s * 0.55));
    leaves.setMatrixAt(i + n * 2, m);
    col.setHex(greens[Math.floor(rnd() * greens.length)]);
    leaves.setColorAt(i, col);
    leaves.setColorAt(i + n, col.clone().offsetHSL(0, 0, 0.04));
    leaves.setColorAt(i + n * 2, col.clone().offsetHSL(0, 0, -0.03));
  });
  leaves.castShadow = true;
  trunks.castShadow = true;
  leaves.instanceMatrix.needsUpdate = true;
  group.add(trunks, leaves);

  // Arbustos nos cantos dos jardins e do parque
  const bushes = [];
  for (const lot of LOTS) {
    if (lot.type === 'house') {
      const fz = lot.face === 'S' ? lot.z + lot.h - 0.5 : lot.z + 0.5;
      const bz = lot.face === 'S' ? lot.z + 0.5 : lot.z + lot.h - 0.5;
      bushes.push([lot.x + 0.5, fz, 0.5], [lot.x + lot.w - 0.5, fz, 0.5], [lot.x + 0.45, bz, 0.42], [lot.x + lot.w - 0.45, bz, 0.42]);
    } else if (lot.type === 'park') {
      for (const bx of [3, 5.6, 8.2, 15.8, 18.4, 21]) bushes.push([bx, lot.z + 0.5, 0.55]);
      for (const bx of [3, 6, 9, 15, 18, 21]) bushes.push([bx, lot.z + lot.h - 0.5, 0.55]);
    }
  }
  const bushMesh = new THREE.InstancedMesh(icoGeo(1, 1), leafMat, bushes.length * 2);
  bushes.forEach(([x, z, s], i) => {
    const s1 = s * (0.9 + rnd() * 0.3);
    q.setFromAxisAngle(up, rnd() * 6.28);
    m.compose(v.set(x, s1 * 0.6, z), q, sc.set(s1, s1 * 0.8, s1));
    bushMesh.setMatrixAt(i * 2, m);
    m.compose(v.set(x + 0.35 * s, s1 * 0.45, z + 0.2 * s), q, sc.set(s1 * 0.65, s1 * 0.55, s1 * 0.65));
    bushMesh.setMatrixAt(i * 2 + 1, m);
    col.setHex(greens[Math.floor(rnd() * greens.length)]);
    bushMesh.setColorAt(i * 2, col);
    bushMesh.setColorAt(i * 2 + 1, col.clone().offsetHSL(0.02, 0, 0.05));
  });
  bushMesh.castShadow = true;
  bushMesh.receiveShadow = true;
  bushMesh.instanceMatrix.needsUpdate = true;
  group.add(bushMesh);

  // Flores espalhadas na grama do parque
  const park = LOTS.find((l) => l.type === 'park');
  if (park) {
    const fl = [];
    for (let i = 0; i < 900 && fl.length < 160; i++) {
      const x = park.x + 0.3 + rnd() * (park.w - 0.6), z = park.z + 0.3 + rnd() * (park.h - 0.6);
      if (isGrass(x, z)) fl.push([x, z]);
    }
    const fm = new THREE.InstancedMesh(icoGeo(1, 0), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, flatShading: true }), fl.length);
    fl.forEach(([x, z], i) => {
      const s = 0.07 + rnd() * 0.06;
      q.setFromAxisAngle(up, rnd() * 6.28);
      m.compose(v.set(x, s * 0.9, z), q, sc.set(s, s * 0.8, s));
      fm.setMatrixAt(i, m);
      fm.setColorAt(i, col.setHex(FLOWERS[Math.floor(rnd() * FLOWERS.length)]));
    });
    fm.instanceMatrix.needsUpdate = true;
    group.add(fm);
  }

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
