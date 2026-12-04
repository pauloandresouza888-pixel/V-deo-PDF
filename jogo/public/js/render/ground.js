// Chão do bairro: textura pintada em canvas (grama, ruas, calçadas, caminhos) + cenário ao redor.

import * as THREE from 'three';
import { W, H, LOTS, STREETS_V, STREETS_H, STREET_W, streetKind } from '/shared/world.js';

const S = 16; // pixels por célula

function lcg(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function paintGround() {
  const cv = document.createElement('canvas');
  cv.width = W * S; cv.height = H * S;
  const c = cv.getContext('2d');
  const rnd = lcg(20240607);
  const R = (a, b) => a + rnd() * (b - a);

  // Grama
  c.fillStyle = '#7cc66b';
  c.fillRect(0, 0, cv.width, cv.height);
  for (let i = 0; i < 14000; i++) {
    c.fillStyle = ['#86cf74', '#73bd63', '#8ad47a', '#6fb85f'][Math.floor(rnd() * 4)];
    const s = 1 + Math.floor(rnd() * 2);
    c.fillRect(R(0, cv.width), R(0, cv.height), s, s);
  }
  // Manchas suaves
  for (let i = 0; i < 160; i++) {
    c.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,60,0,0.04)';
    c.beginPath(); c.ellipse(R(0, cv.width), R(0, cv.height), R(20, 70), R(12, 40), R(0, 3), 0, 7); c.fill();
  }

  const cell = (x, z, w, h, color) => { c.fillStyle = color; c.fillRect(x * S, z * S, w * S, h * S); };
  const tiles = (x, z, w, h, base, line) => {
    cell(x, z, w, h, base);
    c.strokeStyle = line; c.lineWidth = 1;
    for (let i = 0; i <= w; i++) { c.beginPath(); c.moveTo(x * S + i * S + 0.5, z * S); c.lineTo(x * S + i * S + 0.5, (z + h) * S); c.stroke(); }
    for (let j = 0; j <= h; j++) { c.beginPath(); c.moveTo(x * S, z * S + j * S + 0.5); c.lineTo((x + w) * S, z * S + j * S + 0.5); c.stroke(); }
  };
  const speckle = (x, z, w, h, n, colors) => {
    for (let i = 0; i < n; i++) {
      c.fillStyle = colors[Math.floor(rnd() * colors.length)];
      c.fillRect(R(x * S, (x + w) * S), R(z * S, (z + h) * S), 2, 2);
    }
  };

  // Lotes
  for (const lot of LOTS) {
    const { x, z, w, h } = lot;
    if (lot.type === 'house') {
      cell(x, z, w, h, '#86cf76');
      speckle(x, z, w, h, 500, ['#92d982', '#7cc46c', '#9add8a']);
      // Caminho de pedras da porta até a calçada
      const s = lot.shell;
      const dx = s.doors[0].cells[0];
      const pz0 = lot.face === 'S' ? s.z1 + 1 : z;
      const ph = lot.face === 'S' ? (z + h) - (s.z1 + 1) : s.z0 - z;
      cell(dx, pz0, 1, ph, '#dccfb6');
      c.strokeStyle = 'rgba(120,100,70,0.25)'; c.lineWidth = 1;
      for (let j = 0; j < ph * 2; j++) {
        c.strokeRect(dx * S + 2, pz0 * S + j * 8 + 1, S - 4, 6);
      }
      // Canteiro na frente da casa
      c.fillStyle = 'rgba(60,120,60,0.25)';
      if (lot.face === 'S') c.fillRect((s.x0) * S, (s.z1 + 1) * S, (s.x1 - s.x0 + 1) * S, 3);
      else c.fillRect((s.x0) * S, (s.z0) * S - 3, (s.x1 - s.x0 + 1) * S, 3);
    } else if (lot.type === 'park') {
      cell(x, z, w, h, '#76c466');
      speckle(x, z, w, h, 900, ['#82cf72', '#6cb85c', '#8ed67e']);
      // Caminhos de areia
      c.strokeStyle = '#e9d7a8'; c.lineCap = 'round'; c.lineWidth = 2 * S - 4;
      c.beginPath(); c.moveTo(12 * S, (z + h) * S + 6); c.lineTo(12 * S, (z + 6) * S); c.stroke();
      c.beginPath(); c.moveTo(12 * S, (z - 1) * S); c.lineTo(12 * S, (z + 4.5) * S); c.stroke();
      c.beginPath(); c.moveTo(x * S - 6, (z + 5.5) * S); c.lineTo((x + w) * S + 6, (z + 5.5) * S); c.stroke();
      c.fillStyle = '#e9d7a8';
      c.beginPath(); c.arc(12 * S, (z + 5.5) * S, 3.1 * S, 0, Math.PI * 2); c.fill();
      speckle(x, z, w, h, 300, ['rgba(255,255,255,0.12)', 'rgba(120,90,40,0.10)']);
    } else {
      tiles(x, z, w, h, '#e0d9cb', 'rgba(120,105,80,0.16)');
      speckle(x, z, w, h, 400, ['rgba(255,255,255,0.18)', 'rgba(90,80,60,0.10)']);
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
  // Juntas da calçada e granulado do asfalto
  c.strokeStyle = 'rgba(90,80,60,0.16)'; c.lineWidth = 1;
  for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
    const k = streetKind(x, z);
    if (k === 1) c.strokeRect(x * S + 0.5, z * S + 0.5, S - 1, S - 1);
    else if (k === 2) {
      for (let i = 0; i < 3; i++) {
        c.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.07)';
        c.fillRect(x * S + R(0, S - 2), z * S + R(0, S - 2), 2, 2);
      }
    }
  }
  // Faixas centrais
  c.strokeStyle = '#f3e6b3'; c.lineWidth = 2; c.setLineDash([10, 10]);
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
      const o = i * 8 + 2;
      c.fillRect(sx * S + 1, (sz + 1) * S + o, S - 2, 4);             // atravessa a rua horizontal
      c.fillRect((sx + 4) * S + 1, (sz + 1) * S + o, S - 2, 4);
      c.fillRect((sx + 1) * S + o, sz * S + 1, 4, S - 2);             // atravessa a rua vertical
      c.fillRect((sx + 1) * S + o, (sz + 4) * S + 1, 4, S - 2);
    }
  }

  return cv;
}

export function buildGround(stage) {
  const group = new THREE.Group();
  const tex = new THREE.CanvasTexture(paintGround());
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = stage.renderer.capabilities.getMaxAnisotropy();
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(W, H),
    new THREE.MeshLambertMaterial({ map: tex }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(W / 2, 0, H / 2);
  mesh.receiveShadow = true;
  group.add(mesh);

  // Gramado externo (some na neblina)
  const outer = new THREE.Mesh(
    new THREE.PlaneGeometry(900, 900),
    new THREE.MeshLambertMaterial({ color: 0x6fb860 }),
  );
  outer.rotation.x = -Math.PI / 2;
  outer.position.set(W / 2, -0.06, H / 2);
  group.add(outer);

  // Árvores ao redor do mapa (instanciadas)
  const rnd = lcg(777);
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
  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.22, 1.3, 6);
  trunkGeo.translate(0, 0.65, 0);
  const leafGeo = new THREE.IcosahedronGeometry(1.15, 0);
  const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshLambertMaterial({ color: 0x8a5a3c }), n);
  const leaves = new THREE.InstancedMesh(leafGeo, new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), n * 2);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color();
  const greens = [0x4fae5a, 0x5cbd66, 0x46a053, 0x6cc872, 0x3f9a58];
  filtered.forEach(([x, z], i) => {
    const sc = 0.85 + rnd() * 0.7;
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6.28);
    m.compose(new THREE.Vector3(x, 0, z), q, new THREE.Vector3(sc, sc, sc));
    trunks.setMatrixAt(i, m);
    m.compose(new THREE.Vector3(x, 1.9 * sc, z), q, new THREE.Vector3(sc, sc * 1.05, sc));
    leaves.setMatrixAt(i, m);
    m.compose(new THREE.Vector3(x + 0.35, 2.75 * sc, z - 0.2), q, new THREE.Vector3(sc * 0.62, sc * 0.62, sc * 0.62));
    leaves.setMatrixAt(i + n, m);
    col.setHex(greens[Math.floor(rnd() * greens.length)]);
    leaves.setColorAt(i, col);
    leaves.setColorAt(i + n, col.clone().offsetHSL(0, 0, 0.04));
  });
  leaves.castShadow = true;
  trunks.castShadow = true;
  leaves.instanceMatrix.needsUpdate = true;
  group.add(trunks, leaves);

  return group;
}
