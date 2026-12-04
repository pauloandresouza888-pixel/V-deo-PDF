// Personagens 3D low-poly: corpo articulado, poses e animações procedurais.

import * as THREE from 'three';

export const SKIN = ['#fbdcc0', '#f1c27d', '#e0a96d', '#c68642', '#8d5524', '#5a3825'];
export const HAIR_COLORS = ['#2b1b12', '#5a3825', '#8b4513', '#c9972b', '#e8d5a3', '#b03a2e', '#2e86c1', '#d65db1', '#f2f2f2'];
export const SHIRTS = ['#ef476f', '#f78c6b', '#ffd166', '#06d6a0', '#118ab2', '#7b2cbf', '#f2f2f2', '#333533'];
export const PANTS = ['#3d405b', '#264653', '#6b705c', '#1d3557', '#8d99ae', '#22223b'];
export const HAIR_STYLES = ['Curto', 'Longo', 'Careca', 'Moicano', 'Coque', 'Afro'];

const PI = Math.PI;
const SHOE = 0x2b2d42, EYE = 0x1d1d1d;

function mesh(parent, geo, material, x, y, z) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  parent.add(m);
  return m;
}
const B = (p, w, h, d, m, x, y, z) => mesh(p, new THREE.BoxGeometry(w, h, d), m, x, y, z);

const JOINT_KEYS = ['legL', 'legR', 'kneeL', 'kneeR', 'armL', 'armR', 'armLz', 'armRz', 'bodyY', 'bodyRx', 'bodyRz', 'headRx', 'headRy'];

/** Ângulos alvo de cada pose. t = tempo da animação. */
function targets(pose, t, o) {
  const s = Math.sin, c = Math.cos;
  o.legL = 0; o.legR = 0; o.kneeL = 0; o.kneeR = 0;
  o.armL = 0; o.armR = 0; o.armLz = 0.07; o.armRz = -0.07;
  o.bodyY = 0; o.bodyRx = 0; o.bodyRz = 0; o.headRx = 0; o.headRy = 0;
  switch (pose) {
    case 'walk': {
      const w = t * 9.5;
      o.legL = s(w) * 0.62; o.legR = -o.legL;
      o.kneeL = Math.max(0, -c(w)) * 0.7; o.kneeR = Math.max(0, c(w)) * 0.7;
      o.armL = -s(w) * 0.5; o.armR = s(w) * 0.5;
      o.bodyY = Math.abs(c(w)) * 0.035;
      break;
    }
    case 'run': {
      const w = t * 13;
      o.legL = s(w) * 0.95; o.legR = -o.legL;
      o.kneeL = 0.5 + Math.max(0, -c(w)) * 0.9; o.kneeR = 0.5 + Math.max(0, c(w)) * 0.9;
      o.armL = -s(w) * 0.9; o.armR = s(w) * 0.9;
      o.bodyRx = 0.12; o.bodyY = Math.abs(c(w)) * 0.06;
      break;
    }
    case 'sit': o.legL = o.legR = -PI / 2; o.kneeL = o.kneeR = PI / 2; o.armL = o.armR = -0.35; o.bodyY = -0.33; break;
    case 'toilet': o.legL = o.legR = -PI / 2; o.kneeL = o.kneeR = PI / 2; o.armL = o.armR = -0.15; o.bodyY = -0.33; o.headRx = 0.1; break;
    case 'work': o.legL = o.legR = -PI / 2; o.kneeL = o.kneeR = PI / 2; o.armL = -1.05 + s(t * 11) * 0.07; o.armR = -1.05 + c(t * 11) * 0.07; o.bodyY = -0.33; o.headRx = 0.1; break;
    case 'play': o.legL = o.legR = -PI / 2; o.kneeL = o.kneeR = PI / 2; o.armL = -1.0; o.armR = -0.75 + s(t * 7) * 0.14; o.armLz = -0.3; o.bodyY = -0.35; o.bodyRz = s(t * 2.5) * 0.05; o.headRx = 0.12; break;
    case 'bike': {
      const w = t * 8;
      o.legL = -1.15 + s(w) * 0.45; o.legR = -1.15 - s(w) * 0.45;
      o.kneeL = 1.25 - s(w) * 0.45; o.kneeR = 1.25 + s(w) * 0.45;
      o.armL = o.armR = -1.1; o.bodyY = -0.24; o.bodyRx = 0.14;
      break;
    }
    case 'sleep': o.bodyRx = -PI / 2; o.bodyY = 0.66; o.armLz = 0.12; o.armRz = -0.12; break;
    case 'faint': o.bodyRx = -PI / 2; o.bodyY = 0.15; o.armLz = 0.5; o.armRz = -0.5; break;
    case 'talk': o.armR = -0.95 + s(t * 5) * 0.3; o.armL = -0.15; o.headRx = s(t * 4) * 0.05; o.headRy = s(t * 1.7) * 0.12; break;
    case 'use': o.armR = -0.9 + s(t * 3) * 0.2; break;
    case 'cook': o.armR = -1.0 + s(t * 6) * 0.25; o.armL = -0.8 - s(t * 6) * 0.2; break;
    case 'read': o.armL = o.armR = -1.1; o.armLz = -0.25; o.armRz = 0.25; o.headRx = 0.3; break;
    case 'wave': o.armR = -2.75; o.armRz = s(t * 10) * 0.35; o.headRy = s(t * 3) * 0.1; break;
    case 'hug': o.armL = o.armR = -1.45; o.armLz = -0.25; o.armRz = 0.25; o.bodyRx = 0.18; break;
    case 'kiss': o.armL = o.armR = -0.9; o.bodyRx = 0.3; o.headRx = -0.25; break;
    case 'eat': o.armR = -2.1 + s(t * 5) * 0.25; o.headRx = 0.1; break;
    case 'shower': o.armL = -2.5 + s(t * 7) * 0.35; o.armR = -2.5 - s(t * 7) * 0.35; o.armLz = 0.3; o.armRz = -0.3; o.bodyY = s(t * 3) * 0.01; break;
    case 'lift': o.armL = o.armR = -1.55 + s(t * 4.5) * 0.75; break;
    case 'paint': o.armR = -1.35 + s(t * 2.5) * 0.3; o.armL = -0.3; o.headRy = s(t * 0.8) * 0.1; break;
    case 'dance': {
      const w = t * 6;
      o.armL = -2.4 + s(w) * 0.4; o.armR = -2.4 - s(w) * 0.4; o.armLz = 0.4; o.armRz = -0.4;
      o.legL = s(w) * 0.3; o.legR = -s(w) * 0.3; o.kneeL = o.kneeR = Math.abs(s(w)) * 0.4;
      o.bodyRz = s(w / 2) * 0.12; o.bodyY = Math.abs(s(w)) * 0.08;
      break;
    }
    case 'cheer': o.armL = o.armR = -2.9; o.armLz = 0.3; o.armRz = -0.3; o.bodyY = Math.abs(s(t * 8)) * 0.12; break;
    case 'sad': o.headRx = 0.45; o.armL = o.armR = -0.2; o.bodyRx = 0.1; break;
    case 'angry': o.armL = o.armR = -0.6; o.armLz = -0.5; o.armRz = 0.5; o.headRx = 0.1; o.bodyRx = 0.08; break;
    case 'love': o.armL = o.armR = -1.2; o.armLz = -0.6; o.armRz = 0.6; o.bodyRz = s(t * 3) * 0.06; break;
    case 'stand': break;
    default: o.armL = s(t * 1.4) * 0.04; o.armR = -o.armL; o.bodyY = s(t * 1.8) * 0.006; break;
  }
  return o;
}

export class Avatar {
  constructor(look, { gem = true } = {}) {
    this.root = new THREE.Group();
    this.body = new THREE.Group();
    this.root.add(this.body);
    this.t = Math.random() * 10;
    this.pose = 'idle';
    this.j = {};
    this._tmp = {};
    for (const k of JOINT_KEYS) this.j[k] = 0;
    this.j.armLz = 0.07; this.j.armRz = -0.07;
    this._build(look);
    if (gem) {
      const m = new THREE.MeshLambertMaterial({ color: 0x2ec27e, emissive: 0x2ec27e, emissiveIntensity: 0.5, flatShading: true });
      this.gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 0), m);
      this.gem.scale.set(1, 1.6, 1);
      this.gem.position.y = 2.3;
      this.root.add(this.gem);
    }
  }

  _build(look) {
    this.body.clear();
    const M = (color, opts) => new THREE.MeshLambertMaterial({ color, ...opts });
    const skin = M(SKIN[(look.skin | 0) % SKIN.length]);
    const hair = M(HAIR_COLORS[(look.hairColor | 0) % HAIR_COLORS.length]);
    const shirt = M(SHIRTS[(look.shirt | 0) % SHIRTS.length]);
    const pants = M(PANTS[(look.pants | 0) % PANTS.length]);
    const shoe = M(SHOE);
    const b = this.body;

    // Pernas (coxa + joelho)
    const leg = (x) => {
      const hip = new THREE.Group();
      hip.position.set(x, 0.82, 0);
      B(hip, 0.17, 0.42, 0.19, pants, 0, -0.2, 0);
      const knee = new THREE.Group();
      knee.position.set(0, -0.4, 0);
      B(knee, 0.16, 0.36, 0.18, pants, 0, -0.17, 0);
      B(knee, 0.19, 0.1, 0.28, shoe, 0, -0.37, 0.04);
      hip.add(knee);
      b.add(hip);
      return [hip, knee];
    };
    [this.legL, this.kneeL] = leg(0.12);
    [this.legR, this.kneeR] = leg(-0.12);

    // Tronco
    B(b, 0.46, 0.16, 0.26, pants, 0, 0.84, 0);
    B(b, 0.5, 0.56, 0.28, shirt, 0, 1.14, 0);

    // Braços
    const arm = (x) => {
      const sh = new THREE.Group();
      sh.position.set(x, 1.38, 0);
      B(sh, 0.13, 0.32, 0.14, shirt, 0, -0.14, 0);
      B(sh, 0.11, 0.28, 0.12, skin, 0, -0.42, 0);
      B(sh, 0.12, 0.1, 0.13, skin, 0, -0.6, 0);
      b.add(sh);
      return sh;
    };
    this.armL = arm(0.32);
    this.armR = arm(-0.32);

    // Cabeça
    this.head = new THREE.Group();
    this.head.position.set(0, 1.5, 0);
    b.add(this.head);
    const h = this.head;
    mesh(h, new THREE.CylinderGeometry(0.07, 0.07, 0.1, 8), skin, 0, -0.04, 0);
    const skull = mesh(h, new THREE.SphereGeometry(0.24, 16, 12), skin, 0, 0.2, 0);
    skull.scale.set(1, 1.05, 0.96);
    B(h, 0.05, 0.06, 0.02, M(EYE), 0.085, 0.22, 0.222);
    B(h, 0.05, 0.06, 0.02, M(EYE), -0.085, 0.22, 0.222);
    B(h, 0.09, 0.022, 0.02, M(0x9c4a4a), 0, 0.1, 0.226);

    const style = (look.hair | 0) % HAIR_STYLES.length;
    const capGeo = new THREE.SphereGeometry(0.256, 14, 8, 0, PI * 2, 0, PI / 2);
    const cap = (scale = 1) => { const m = mesh(h, capGeo, hair, 0, 0.21, -0.012); m.scale.set(1.0, 1.06 * scale, 1.02); return m; };
    if (style === 0) { cap(); B(h, 0.4, 0.22, 0.1, hair, 0, 0.17, -0.2); }
    else if (style === 1) { cap(); B(h, 0.46, 0.56, 0.12, hair, 0, 0.02, -0.2); B(h, 0.06, 0.36, 0.2, hair, 0.225, 0.08, -0.02); B(h, 0.06, 0.36, 0.2, hair, -0.225, 0.08, -0.02); }
    else if (style === 3) { B(h, 0.09, 0.2, 0.46, hair, 0, 0.47, -0.02); B(h, 0.36, 0.06, 0.4, hair, 0, 0.39, -0.02); }
    else if (style === 4) { cap(); mesh(h, new THREE.SphereGeometry(0.11, 10, 8), hair, 0, 0.5, -0.08); }
    else if (style === 5) { mesh(h, new THREE.IcosahedronGeometry(0.36, 1), M(HAIR_COLORS[(look.hairColor | 0) % HAIR_COLORS.length], { flatShading: true }), 0, 0.3, -0.03); }

    if (look.glasses) {
      const gm = M(0x222222);
      const ring = new THREE.TorusGeometry(0.062, 0.012, 6, 14);
      mesh(h, ring, gm, 0.085, 0.22, 0.235);
      mesh(h, ring, gm, -0.085, 0.22, 0.235);
      B(h, 0.06, 0.015, 0.015, gm, 0, 0.23, 0.24);
    }

    // Violão (aparece só na pose "play")
    this.guitar = new THREE.Group();
    const wood = M(0xc98a4b), dark = M(0x5a3825);
    B(this.guitar, 0.32, 0.36, 0.08, wood, 0, 0, 0);
    const neck = B(this.guitar, 0.06, 0.46, 0.04, dark, 0.3, 0.12, 0);
    neck.rotation.z = -1.1;
    B(this.guitar, 0.08, 0.08, 0.03, dark, 0, 0.02, 0.045);
    this.guitar.position.set(-0.02, 1.0, 0.24);
    this.guitar.visible = false;
    b.add(this.guitar);
  }

  setLook(look) {
    this._build(look);
  }

  /** Cor do cristal conforme o humor (0 = vermelho, 1 = verde). */
  setMood(m) {
    if (!this.gem) return;
    const c = this.gem.material.color;
    if (m > 0.5) { const k = (m - 0.5) * 2; c.setRGB(1 + (0.18 - 1) * k, 0.82 + (0.76 - 0.82) * k, 0.2 + (0.49 - 0.2) * k); }
    else { const k = m * 2; c.setRGB(1, 0.25 + (0.82 - 0.25) * k, 0.3 + (0.2 - 0.3) * k); }
    this.gem.material.emissive.copy(c);
  }

  update(dt, pose) {
    this.pose = pose;
    this.t += dt * (pose === 'run' ? 1.2 : 1);
    const T = targets(pose, this.t, this._tmp);
    const k = 1 - Math.exp(-dt * 14);
    const j = this.j;
    for (const key of JOINT_KEYS) j[key] += (T[key] - j[key]) * k;
    this.legL.rotation.x = j.legL; this.legR.rotation.x = j.legR;
    this.kneeL.rotation.x = j.kneeL; this.kneeR.rotation.x = j.kneeR;
    this.armL.rotation.x = j.armL; this.armR.rotation.x = j.armR;
    this.armL.rotation.z = j.armLz; this.armR.rotation.z = j.armRz;
    this.body.position.y = j.bodyY;
    this.body.rotation.x = j.bodyRx; this.body.rotation.z = j.bodyRz;
    this.head.rotation.x = j.headRx; this.head.rotation.y = j.headRy;
    this.guitar.visible = pose === 'play';
    if (this.gem) {
      this.gem.rotation.y += dt * 1.6;
      this.gem.position.y = 2.3 + Math.sin(this.t * 2) * 0.04;
    }
  }

  dispose() {
    this.root.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
  }
}
