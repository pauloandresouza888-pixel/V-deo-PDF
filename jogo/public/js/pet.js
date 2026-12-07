// Pets: um cachorro ou gato que mora na casa do jogador, passeia pelo lote, segue o dono e dorme à noite.
// É local (só o dono vê) — o estado fica salvo em state.pet.

import * as THREE from 'three';
import { mat, metal, add, rbox, box, cyl, sph, cone, tor, mergeStatic } from './render/geo.js';
import { angleLerp } from './util.js';
import { LOT_BY_ID, heightAt, K } from '/shared/world.js';

const DOG_COLORS = [
  { fur: 0xc98a4b, dark: 0x8d5a2b, light: 0xf3d9b1 },
  { fur: 0x4a3b32, dark: 0x2b211c, light: 0xf2efe9 },
  { fur: 0xe9dcc6, dark: 0xb89b72, light: 0xffffff },
  { fur: 0x8d5524, dark: 0x5a3825, light: 0xd9b38c },
];
const CAT_COLORS = [
  { fur: 0xf4a261, dark: 0xd9772b, light: 0xfff1dc },
  { fur: 0x9aa5ad, dark: 0x6b7280, light: 0xf2f4f5 },
  { fur: 0x3a3a3c, dark: 0x1d1d1d, light: 0x6b6b70 },
  { fur: 0xfafafa, dark: 0xd0d0d0, light: 0xffffff },
];

// Alvos de animação por estado: tronco (altura, recuo, inclinação), pernas (frente esq./dir., trás esq./dir.
// e o quanto cada uma desce) e inclinação da cabeça
const POSES = {
  idle: { by: 0, bz: 0, brx: 0, legs: [0, 0, 0, 0], ly: [0, 0, 0, 0], hx: 0 },
  walk: { by: 0, bz: 0, brx: 0, legs: [0, 0, 0, 0], ly: [0, 0, 0, 0], hx: 0.05 },
  sit: { by: -0.05, bz: 0.2, brx: -0.5, legs: [0.5, 0.5, -1.25, -1.25], ly: [0, 0, -0.12, -0.12], hx: 0.42 },
  sleep: { by: -0.2, bz: 0, brx: 0, legs: [-1.45, -1.45, 1.45, 1.45], ly: [-0.21, -0.21, -0.21, -0.21], hx: 0.55 },
  eat: { by: 0, bz: 0, brx: 0.14, legs: [0, 0, 0, 0], ly: [0, 0, 0, 0], hx: 0.95 },
  happy: { by: 0, bz: 0, brx: -0.12, legs: [0, 0, 0, 0], ly: [0, 0, 0, 0], hx: -0.2 },
};

const _box = new THREE.Box3(), _p = new THREE.Vector3();

function part(build) {
  const g = new THREE.Group();
  build(g);
  return mergeStatic(g);
}

/** Modelo low-poly do pet. O focinho aponta para +Z. */
function buildPet(kind, colorIndex) {
  const C = (kind === 'dog' ? DOG_COLORS : CAT_COLORS)[((colorIndex | 0) % 4 + 4) % 4];
  const cat = kind === 'cat';
  const fur = mat(C.fur, { roughness: 0.9 }), dark = mat(C.dark, { roughness: 0.9 }), light = mat(C.light, { roughness: 0.9 });
  const black = mat(0x1d1d1d, { roughness: 0.3 });
  const root = new THREE.Group();
  const body = new THREE.Group();          // tronco + cabeça + rabo (inclina ao sentar)
  root.add(body);

  const torso = part((g) => {
    rbox(g, cat ? 0.24 : 0.3, cat ? 0.22 : 0.27, cat ? 0.52 : 0.58, fur, 0, 0, 0, 0.1);
    sph(g, cat ? 0.14 : 0.17, fur, 0, 0.02, 0.22, 1, 1.05, 1);
    sph(g, cat ? 0.12 : 0.15, light, 0, -0.06, 0.2, 0.9, 0.8, 1.1);
  });
  torso.position.set(0, cat ? 0.33 : 0.4, 0);
  body.add(torso);

  const head = part((g) => {
    rbox(g, cat ? 0.24 : 0.27, cat ? 0.22 : 0.25, cat ? 0.22 : 0.26, fur, 0, 0.08, 0.06, 0.09);
    if (cat) sph(g, 0.075, light, 0, 0.03, 0.16, 1.1, 0.8, 0.9);
    else rbox(g, 0.15, 0.12, 0.18, light, 0, 0.03, 0.24, 0.05);
    sph(g, 0.032, black, 0, cat ? 0.045 : 0.065, cat ? 0.225 : 0.335, 1, 0.8, 0.8);
    for (const sx of [-1, 1]) {
      if (cat) cone(g, 0.06, 0.13, dark, sx * 0.085, 0.235, 0.04, 4).rotation.z = -sx * 0.2;
      else rbox(g, 0.07, 0.17, 0.1, dark, sx * 0.145, 0.13, 0.03, 0.03).rotation.z = sx * 0.35;
    }
  });
  const eyes = new THREE.Group();
  eyes.userData.keep = true;
  for (const sx of [-1, 1]) sph(eyes, 0.027, black, sx * (cat ? 0.062 : 0.072), 0.115, cat ? 0.165 : 0.185, 1, 1.15, 0.6, true);
  mergeStatic(eyes);
  head.add(eyes);
  head.position.set(0, cat ? 0.43 : 0.53, cat ? 0.25 : 0.28);
  body.add(head);

  const collar = part((g) => {
    tor(g, cat ? 0.1 : 0.125, 0.02, mat(0xe63946, { roughness: 0.5 }), 0, 0, 0);
    sph(g, 0.028, metal(0xd9c27a), 0, -0.12, 0.04);
  });
  collar.position.set(0, cat ? 0.4 : 0.5, cat ? 0.22 : 0.25);
  collar.rotation.x = -1.0;
  body.add(collar);

  // Pernas: ficam presas à raiz (não inclinam com o tronco)
  const legs = [];
  const lx = cat ? 0.072 : 0.09, lz = cat ? 0.17 : 0.2, ly = cat ? 0.23 : 0.29, lh = cat ? 0.22 : 0.28;
  for (const [x, z] of [[lx, lz], [-lx, lz], [lx, -lz], [-lx, -lz]]) {
    const leg = part((g) => {
      cyl(g, 0.05, 0.043, lh, fur, 0, -lh / 2, 0, 8);
      sph(g, 0.058, light, 0, -lh - 0.01, 0.02, 1, 0.7, 1.2);
    });
    leg.position.set(x, ly, z);
    root.add(leg);
    legs.push(leg);
  }

  const tail = part((g) => {
    if (cat) { cyl(g, 0.028, 0.022, 0.42, fur, 0, 0.2, 0, 8); sph(g, 0.032, dark, 0, 0.42, 0); }
    else { cyl(g, 0.032, 0.018, 0.26, fur, 0, 0.12, 0, 8); sph(g, 0.03, light, 0, 0.26, 0); }
  });
  tail.position.set(0, cat ? 0.4 : 0.48, cat ? -0.25 : -0.28);
  tail.rotation.order = 'YXZ';           // inclina para trás e balança de um lado para o outro
  tail.rotation.x = -0.9;
  body.add(tail);

  if (cat) root.scale.setScalar(0.85);
  return { root, body, head, eyes, legs, tail };
}

export class Pet {
  constructor(game, data) {
    this.game = game;
    this.data = data;
    this.kind = data.kind;
    this.name = data.name;
    const m = buildPet(data.kind, data.color);
    this.root = m.root; this.body = m.body; this.head = m.head; this.eyes = m.eyes; this.legs = m.legs; this.tail = m.tail;
    this.legY = m.legs.map((l) => l.position.y);
    game.stage.scene.add(this.root);
    this.x = 0; this.z = 0; this.yaw = 0; this.targetYaw = 0;
    this.tagY = data.kind === 'cat' ? 0.82 : 0.95;
    this.gone = false; this.visible = true; this.isNpc = false; this.isPet = true; this.bubble = null;
    this.t = Math.random() * 10;
    this.state = 'idle'; this.mode = 'wander';
    this.path = null; this.pi = 0; this.speed = 1.5 * K;
    this.pauseT = 1.5; this.repathT = 0; this.restT = 0;
    this.busy = 0; this.busyMode = null;
    this.follow = false;
    this.walkSpeed = 1.5 * K;
    this.runSpeed = (data.kind === 'dog' ? 4.2 : 3.6) * K;
    this.a = { by: 0, bz: 0, brx: 0, legs: [0, 0, 0, 0], ly: [0, 0, 0, 0], hx: 0 };
    const lot = this.lot;
    if (lot) this.place(lot.door.x + 1.2, lot.door.z);
  }

  get lot() { return LOT_BY_ID[this.game.lotId]; }

  place(x, z) {
    const free = this.game.world.pf.nearestFree(x, z, 6);
    this.x = free ? free.x + 0.5 : x; this.z = free ? free.z + 0.5 : z;
    this.path = null;
    this.root.position.set(this.x, heightAt(this.x, this.z), this.z);
  }

  _goTo(tx, tz) {
    const pf = this.game.world.pf;
    const r = pf.pathTo(Math.floor(this.x), Math.floor(this.z), tx, tz);
    if (!r) return false;
    const pts = pf.smooth(this.x, this.z, r.points);
    const last = pts[pts.length - 1];
    if (!last || Math.hypot(last.x - tx, last.z - tz) > 0.01) pts.push({ x: tx, z: tz });
    this.path = pts; this.pi = 0;
    return true;
  }

  /** É atingido por um raio? */
  pick(ray) {
    if (this.gone) return null;
    _box.min.set(this.x - 0.36, 0, this.z - 0.36);
    _box.max.set(this.x + 0.36, 0.9, this.z + 0.36);
    const hit = ray.intersectBox(_box, _p);
    return hit ? { pet: this, dist: hit.distanceTo(ray.origin) } : null;
  }

  pet() { this.busy = 1.8; this.busyMode = 'happy'; this.path = null; }
  feed() { this.busy = 3; this.busyMode = 'eat'; this.path = null; }
  play(dur = 7) { this.busy = dur; this.busyMode = 'happy'; this.path = null; }
  call() { this.follow = true; this.busy = 0; this.path = null; this.repathT = 0; }
  stay() { this.follow = false; this.busy = 0; this.path = null; }

  remove() {
    this.gone = true;
    this.game.stage.scene.remove(this.root);
    this.game.overlay.detach(this);
    this.root.traverse((o) => { if (o.isMesh && o.userData.merged) o.geometry.dispose(); });
  }

  update(dt) {
    const g = this.game, p = g.player, lot = this.lot;
    if (!p || !lot) return;
    this.t += dt;
    const hour = g.clock.hour + g.clock.minute / 60;
    const night = hour >= 22 || hour < 6.5;
    const dp = Math.hypot(p.x - this.x, p.z - this.z);
    const inLot = (x, z) => x >= lot.x && x < lot.x + lot.w && z >= lot.z && z < lot.z + lot.h;
    const playerHome = inLot(p.x, p.z);
    const bed = { x: lot.door.x + 1.2 * K, z: lot.door.z };
    const atBed = Math.hypot(bed.x - this.x, bed.z - this.z) < 0.8 * K;

    // ── Decide o que fazer
    if (this.busy > 0) this.busy -= dt;
    else {
      let want;
      if (this.follow && dp < 45 * K) want = 'follow';
      else if (night && dp < 7 * K) want = 'sleep';
      else if (night) want = atBed ? 'sleep' : 'home';
      else if (!inLot(this.x, this.z)) want = 'home';
      else if (playerHome && dp < 18 * K) want = 'follow';
      else want = 'wander';
      if (want !== this.mode) { this.mode = want; this.path = null; this.pauseT = 0.6; }
    }

    if (this.busy > 0) {
      this.path = null;
      this.targetYaw = Math.atan2(p.x - this.x, p.z - this.z);
    } else if (this.mode === 'follow') {
      if (dp > 2.2) {
        this.repathT -= dt;
        if (!this.path || this.repathT <= 0) {
          this.repathT = 0.5;
          const k = 1.3 / Math.max(dp, 0.01);
          if (!this._goTo(p.x + (this.x - p.x) * k, p.z + (this.z - p.z) * k)) this.path = null;
        }
        this.speed = this.runSpeed;
      } else {
        this.path = null;
        this.targetYaw = Math.atan2(p.x - this.x, p.z - this.z);
      }
    } else if (this.mode === 'wander') {
      this.speed = this.walkSpeed;
      if (!this.path) {
        this.pauseT -= dt;
        if (this.pauseT <= 0) {
          const tx = lot.x + 1 + Math.random() * (lot.w - 2), tz = lot.z + 1 + Math.random() * (lot.h - 2);
          this.pauseT = this._goTo(tx, tz) ? 3 + Math.random() * 7 : 1;
        }
      }
    } else if (this.mode === 'home') {
      // Volta para casa (ou vai para a caminha, à noite)
      this.speed = this.walkSpeed * 1.6;
      if (!this.path && !atBed && !this._goTo(bed.x, bed.z)) this.place(bed.x, bed.z);
    }

    // ── Anda pelo caminho
    if (this.path) {
      let rem = this.speed * dt;
      while (rem > 0 && this.path) {
        const tgt = this.path[this.pi];
        const dx = tgt.x - this.x, dz = tgt.z - this.z, d = Math.hypot(dx, dz);
        if (d <= rem) {
          this.x = tgt.x; this.z = tgt.z; rem -= d; this.pi++;
          if (this.pi >= this.path.length) this.path = null;
        } else {
          this.x += (dx / d) * rem; this.z += (dz / d) * rem;
          this.targetYaw = Math.atan2(dx, dz);
          rem = 0;
        }
      }
    }

    // ── Estado de animação
    let state;
    if (this.busy > 0) state = this.busyMode;
    else if (this.path) state = 'walk';
    else if (this.mode === 'sleep') state = 'sleep';
    else {
      this.restT += dt;
      state = this.restT > 2.5 ? 'sit' : 'idle';
    }
    if (state === 'walk' || this.busy > 0) this.restT = 0;
    this.state = state;

    const P = POSES[state] || POSES.idle, a = this.a, k = 1 - Math.exp(-dt * 10);
    a.by += (P.by - a.by) * k; a.bz += (P.bz - a.bz) * k; a.brx += (P.brx - a.brx) * k; a.hx += (P.hx - a.hx) * k;
    const w = this.t * (state === 'walk' ? 11 : 6);
    for (let i = 0; i < 4; i++) {
      const swing = state === 'walk' ? Math.sin(w + (i === 0 || i === 3 ? 0 : Math.PI)) * 0.6 : 0;
      a.legs[i] += (P.legs[i] + swing - a.legs[i]) * k;
      a.ly[i] += (P.ly[i] - a.ly[i]) * k;
      this.legs[i].rotation.x = a.legs[i];
      this.legs[i].position.y = this.legY[i] + a.ly[i];
    }
    const hop = state === 'happy' ? Math.abs(Math.sin(this.t * 9)) * 0.16 : 0;
    this.body.position.set(0, a.by + (state === 'walk' ? Math.abs(Math.sin(w)) * 0.015 : 0), a.bz);
    this.body.rotation.x = a.brx;
    this.head.rotation.x = a.hx;
    this.head.rotation.z = state === 'idle' ? Math.sin(this.t * 0.7) * 0.14 : 0;
    const wag = state === 'happy' ? 18 : state === 'sleep' ? 0 : this.kind === 'dog' ? 7 : 2.2;
    this.tail.rotation.y = Math.sin(this.t * wag) * (wag ? 0.55 : 0);
    this.eyes.scale.y += ((state === 'sleep' ? 0.12 : 1) - this.eyes.scale.y) * k;
    this.yaw = angleLerp(this.yaw, this.targetYaw, k);
    this.root.position.set(this.x, hop + heightAt(this.x, this.z), this.z);
    this.root.rotation.y = this.yaw;
  }
}
