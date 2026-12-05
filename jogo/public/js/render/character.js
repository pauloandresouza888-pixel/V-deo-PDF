// Personagens 3D low-poly: corpo articulado (pernas com joelho e tornozelo, tronco que gira,
// braços com cotovelo, cabeça que olha para as pessoas) e animações procedurais com
// respiração, troca de peso, gestos espontâneos e passadas que acompanham a velocidade.

import * as THREE from 'three';
import { mat, fabric, metal, wood as woodMat, add, rbox, rprism, box, ico, sphGeo, cylGeo, capGeo, torGeo, latheGeo, cached, mergeDeep, mergeStatic, std } from './geo.js';

export const SKIN = ['#fbdcc0', '#f1c27d', '#e0a96d', '#c68642', '#8d5524', '#5a3825'];
export const HAIR_COLORS = ['#2b1b12', '#5a3825', '#8b4513', '#c9972b', '#e8d5a3', '#b03a2e', '#2e86c1', '#d65db1', '#f2f2f2'];
export const SHIRTS = ['#ef476f', '#f78c6b', '#ffd166', '#06d6a0', '#118ab2', '#7b2cbf', '#f2f2f2', '#333533'];
export const PANTS = ['#3d405b', '#264653', '#6b705c', '#1d3557', '#8d99ae', '#22223b'];
export const HAIR_STYLES = ['Curto', 'Longo', 'Careca', 'Moicano', 'Coque', 'Afro'];

const PI = Math.PI;
const SHOE = 0x2b2d42, EYE = 0x1d1d1d;
const IRIS = [0x5a3825, 0x2e86c1, 0x3f9a58, 0x6b4a2f, 0x7b5fc4, 0x8a5a2b];
const WHITE = new THREE.Color(0xffffff), BLACK = new THREE.Color(0x000000), PINK = new THREE.Color(0xff7f8f);

/** Clareia (k > 0) ou escurece (k < 0) uma cor. */
function shade(hex, k) {
  const c = new THREE.Color(hex);
  if (k >= 0) c.lerp(WHITE, k); else c.lerp(BLACK, -k);
  return c.getHex();
}

const _bikeUp = new THREE.Vector3(0, 1, 0), _bikeDir = new THREE.Vector3();
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (x) => x * x * (3 - 2 * x);
/** Janela 0→1→0: sobe em `ramp` s a partir de a, desce até b. */
const win = (x, a, b, ramp = 0.5) => (x <= a || x >= b ? 0 : ease(Math.min((x - a) / ramp, (b - x) / ramp, 1)));

const JOINT_KEYS = ['legL', 'legR', 'kneeL', 'kneeR', 'footL', 'footR', 'armL', 'armR', 'armLz', 'armRz', 'elbL', 'elbR',
  'bodyY', 'bodyRx', 'bodyRz', 'torsoRx', 'torsoRy', 'torsoRz', 'headRx', 'headRy', 'headRz'];
/** Posições em que o personagem não deve virar a cabeça para os outros. */
const NO_LOOK = new Set(['sleep', 'faint', 'sunbathe', 'relax', 'shower', 'bathe', 'toilet', 'movie', 'ride', 'rideStop', 'bike', 'work', 'study', 'read', 'playKeys', 'play', 'craft', 'cook']);
/** Passada: metros percorridos por ciclo completo (duas passadas). */
const STRIDE = { walk: 1.5, run: 2.5 };

/**
 * Ângulos alvo de cada pose. t = tempo da animação, ph = fase da passada, seed = número fixo
 * por personagem (para que ninguém fique em sincronia).
 */
function targets(pose, t, ph, seed, o) {
  const s = Math.sin, c = Math.cos;
  o.legL = 0; o.legR = 0; o.kneeL = 0; o.kneeR = 0; o.footL = 0; o.footR = 0;
  o.armL = 0; o.armR = 0; o.armLz = 0.09; o.armRz = -0.09; o.elbL = NaN; o.elbR = NaN;
  o.bodyY = 0; o.bodyRx = 0; o.bodyRz = 0; o.torsoRx = 0; o.torsoRy = 0; o.torsoRz = 0;
  o.headRx = 0; o.headRy = 0; o.headRz = 0;
  // Respiração e vida constante em todas as poses
  const br = s(t * 1.6 + seed);
  const sway = s(t * 0.43 + seed * 1.7);
  const look = s(t * 0.27 + seed * 3) * 0.14 + s(t * 0.11 + seed) * 0.09;
  switch (pose) {
    case 'walk': {
      // perna esquerda à frente em ph = π/2; o joelho dobra na fase de avanço; o pé rola do calcanhar à ponta
      const sL = s(ph), cL = c(ph);
      o.legL = -0.48 * sL; o.legR = 0.48 * sL;
      o.kneeL = 0.1 + 0.9 * Math.max(0, cL) ** 1.3; o.kneeR = 0.1 + 0.9 * Math.max(0, -cL) ** 1.3;
      o.footL = 0.5 * Math.max(0, -sL) - 0.28 * Math.max(0, sL) - 0.15 * Math.max(0, cL);
      o.footR = 0.5 * Math.max(0, sL) - 0.28 * Math.max(0, -sL) - 0.15 * Math.max(0, -cL);
      o.bodyY = -0.03 + 0.03 * c(ph * 2);
      o.bodyRz = 0.035 * cL; o.torsoRz = -0.03 * cL;
      o.torsoRy = 0.15 * sL; o.headRy = -0.07 * sL; o.torsoRx = 0.05;
      o.armL = 0.55 * sL; o.armR = -0.55 * sL;
      o.elbL = -(0.22 + 0.42 * Math.max(0, -sL)); o.elbR = -(0.22 + 0.42 * Math.max(0, sL));
      o.headRx = -0.02 + 0.015 * c(ph * 2);
      break;
    }
    case 'run': {
      const sL = s(ph), cL = c(ph);
      o.legL = -0.82 * sL + 0.14; o.legR = 0.82 * sL + 0.14;
      o.kneeL = 0.32 + 1.2 * Math.max(0, cL); o.kneeR = 0.32 + 1.2 * Math.max(0, -cL);
      o.footL = 0.55 * Math.max(0, -sL) - 0.22 * Math.max(0, sL) - 0.2 * Math.max(0, cL);
      o.footR = 0.55 * Math.max(0, sL) - 0.22 * Math.max(0, -sL) - 0.2 * Math.max(0, -cL);
      o.bodyY = 0.015 - 0.045 * c(ph * 2);
      o.bodyRz = 0.04 * cL; o.torsoRz = -0.035 * cL;
      o.torsoRy = 0.24 * sL; o.headRy = -0.1 * sL; o.torsoRx = 0.17;
      o.armL = 0.95 * sL - 0.1; o.armR = -0.95 * sL - 0.1;
      o.elbL = -1.3 + 0.28 * sL; o.elbR = -1.3 - 0.28 * sL;
      o.armLz = 0.14; o.armRz = -0.14;
      o.headRx = -0.1;
      break;
    }
    case 'sit': {
      o.legL = o.legR = -PI / 2; o.kneeL = o.kneeR = PI / 2; o.bodyY = -0.33;
      o.torsoRx = 0.06 + br * 0.012; o.torsoRz = sway * 0.02;
      o.armL = o.armR = -0.42; o.elbL = o.elbR = -0.7; o.armLz = 0.1; o.armRz = -0.1;
      o.headRy = look * 1.2; o.headRx = s(t * 0.31 + seed) * 0.04;
      o.footL = o.footR = 0.1 + s(t * 1.3 + seed) * 0.06;
      break;
    }
    case 'toilet': o.legL = o.legR = -PI / 2; o.kneeL = o.kneeR = PI / 2; o.armL = o.armR = -0.3; o.elbL = o.elbR = -0.6; o.bodyY = -0.33; o.headRx = 0.12; o.torsoRx = 0.1; break;
    case 'work': {
      o.legL = o.legR = -PI / 2; o.kneeL = o.kneeR = PI / 2; o.bodyY = -0.33;
      o.armL = -1.0 + s(t * 11) * 0.07; o.armR = -1.0 + c(t * 11) * 0.07; o.elbL = -0.55; o.elbR = -0.55;
      o.armLz = -0.08; o.armRz = 0.08; o.torsoRx = 0.1; o.headRx = 0.14;
      o.headRy = s(t * 0.5 + seed) * 0.16;
      break;
    }
    case 'play': {
      o.legL = o.legR = -PI / 2; o.kneeL = o.kneeR = PI / 2; o.bodyY = -0.35;
      o.armL = -1.0; o.armR = -0.75 + s(t * 7) * 0.14; o.armLz = -0.3; o.elbL = -0.9; o.elbR = -0.9;
      o.torsoRz = s(t * 2.5) * 0.05; o.torsoRx = 0.06; o.headRx = 0.12; o.headRz = s(t * 2.5) * 0.07;
      o.footL = s(t * 5) * 0.18;
      break;
    }
    case 'playKeys': {
      o.legL = o.legR = -PI / 2; o.kneeL = o.kneeR = PI / 2; o.bodyY = -0.3;
      o.armL = -1.02 + s(t * 6.5) * 0.13; o.armR = -1.02 - s(t * 6.5) * 0.13; o.elbL = -0.55 + c(t * 6.5) * 0.15; o.elbR = -0.55 - c(t * 6.5) * 0.15;
      o.armLz = -0.12; o.armRz = 0.12; o.torsoRx = 0.12; o.torsoRz = s(t * 1.6) * 0.04;
      o.headRx = 0.2 + s(t * 3.2) * 0.04; o.headRz = s(t * 1.6) * 0.06;
      break;
    }
    case 'bike': {
      const w = t * 8;
      o.legL = -1.15 + s(w) * 0.45; o.legR = -1.15 - s(w) * 0.45;
      o.kneeL = 1.25 - s(w) * 0.45; o.kneeR = 1.25 + s(w) * 0.45;
      o.armL = o.armR = -1.1; o.bodyY = -0.24; o.bodyRx = 0.14;
      break;
    }
    // Pedalando na bicicleta: as pernas acompanham o círculo dos pedais (quadril a 0,63 m do chão)
    case 'ride': {
      const w = t * 9;
      o.legL = -1.65 + s(w - 0.205) * 0.54; o.kneeL = 1.935 + s(w - 0.705) * 0.44;
      o.legR = -1.65 - s(w - 0.205) * 0.54; o.kneeR = 1.935 - s(w - 0.705) * 0.44;
      o.armL = o.armR = -1.1; o.armLz = 0.1; o.armRz = -0.1; o.bodyY = -0.18; o.bodyRx = 0.16;
      o.headRz = s(w) * 0.03;
      break;
    }
    case 'rideStop': o.legL = -0.9; o.kneeL = 1.7; o.legR = -1.5; o.kneeR = 1.9; o.armL = o.armR = -1.0; o.armLz = 0.1; o.armRz = -0.1; o.bodyY = -0.2; o.bodyRx = 0.08; break;
    case 'sleep': o.bodyRx = -PI / 2; o.bodyY = 0.66 + br * 0.012; o.armLz = 0.14; o.armRz = -0.14; o.torsoRx = br * 0.015; break;
    case 'faint': o.bodyRx = -PI / 2; o.bodyY = 0.15; o.armLz = 0.5; o.armRz = -0.5; break;
    case 'sunbathe': {
      o.bodyRx = -(PI / 2 - 0.16); o.bodyY = 0.45 + br * 0.008;
      o.armL = o.armR = -2.95; o.armLz = 0.5; o.armRz = -0.5; o.elbL = o.elbR = -1.25;
      o.legL = -0.18; o.kneeL = 0.42; o.headRz = s(t * 0.25 + seed) * 0.08;
      break;
    }
    case 'relax': {
      o.bodyRx = -PI / 2; o.bodyY = 0.74 + s(t * 1.05 + seed) * 0.02; o.bodyRz = s(t * 1.05 + seed) * 0.05;
      o.armL = o.armR = -2.9; o.armLz = 0.45; o.armRz = -0.45; o.elbL = o.elbR = -1.2;
      o.legL = -0.3; o.kneeL = 0.6; o.legR = -0.05; o.kneeR = 0.15;
      break;
    }
    case 'talk': {
      o.armR = -0.95 + s(t * 4.2) * 0.32; o.elbR = -1.0 + s(t * 4.2 + 1) * 0.42;
      o.armL = -0.3 + s(t * 3.1 + seed) * 0.22; o.elbL = -0.8 + c(t * 3.1) * 0.3;
      o.armRz = -0.12; o.armLz = 0.12;
      o.headRx = s(t * 3.3) * 0.06; o.headRy = s(t * 1.3 + seed) * 0.15; o.headRz = s(t * 0.9) * 0.05;
      o.bodyRz = sway * 0.03; o.torsoRz = -sway * 0.02; o.bodyY = br * 0.005;
      break;
    }
    case 'use': {
      o.armR = -1.1 + s(t * 2.4) * 0.16; o.elbR = -0.5; o.armL = -0.25 + s(t * 1.1) * 0.08; o.elbL = -0.4;
      o.torsoRx = 0.09; o.headRx = 0.16; o.headRy = s(t * 0.6 + seed) * 0.12;
      o.bodyRz = sway * 0.02;
      break;
    }
    case 'cook': {
      o.armR = -1.0 + s(t * 6) * 0.24; o.elbR = -0.75; o.armL = -0.78 - s(t * 6) * 0.13; o.elbL = -0.9;
      o.torsoRx = 0.11; o.headRx = 0.22; o.torsoRy = s(t * 6) * 0.05;
      break;
    }
    case 'read': {
      o.armL = o.armR = -1.0; o.elbL = o.elbR = -1.35; o.armLz = -0.2; o.armRz = 0.2;
      o.headRx = 0.33; o.headRy = s(t * 0.8) * 0.07;
      const pg = win((t + seed) % 7, 5.2, 6.6, 0.35);
      o.armR += (-1.35 - o.armR) * pg; o.elbR += (-0.9 - o.elbR) * pg; o.armRz += (-0.35 - o.armRz) * pg;
      break;
    }
    case 'wave': {
      o.armR = -2.45; o.armRz = s(t * 9) * 0.3 - 0.1; o.elbR = -0.45 + s(t * 9 + 0.6) * 0.42;
      o.armL = -0.1; o.elbL = -0.3; o.headRz = 0.08; o.headRy = s(t * 2.2) * 0.1;
      o.bodyY = Math.abs(s(t * 4.5)) * 0.015; o.torsoRz = s(t * 2.2) * 0.03;
      break;
    }
    case 'hug': {
      o.armL = o.armR = -1.45; o.elbL = o.elbR = -0.55; o.armLz = -0.28; o.armRz = 0.28;
      o.torsoRx = 0.18; o.headRz = 0.16; o.headRx = 0.08; o.bodyRz = s(t * 1.4) * 0.02;
      break;
    }
    case 'kiss': o.armL = o.armR = -0.95; o.elbL = o.elbR = -0.9; o.armLz = -0.2; o.armRz = 0.2; o.torsoRx = 0.3; o.headRx = -0.22; o.headRz = 0.14; break;
    case 'eat': {
      const k = 0.5 + 0.5 * s(t * 4.4);
      o.armR = -1.3 - k * 0.75; o.elbR = -1.1 - k * 0.75; o.armRz = 0.1; o.armL = -0.3; o.elbL = -0.7;
      o.headRx = 0.1 + k * 0.08 + s(t * 9) * 0.015; o.torsoRx = 0.05;
      break;
    }
    case 'shower': {
      o.armL = -2.5 + s(t * 7) * 0.35; o.armR = -2.5 - s(t * 7) * 0.35; o.armLz = 0.3; o.armRz = -0.3; o.elbL = o.elbR = -0.7;
      o.bodyY = s(t * 3) * 0.01; o.torsoRy = s(t * 0.7 + seed) * 0.35; o.headRx = -0.1;
      break;
    }
    case 'lift': {
      const k = s(t * 4.5);
      o.armL = o.armR = -1.55 + k * 0.75; o.elbL = o.elbR = -0.5 - k * 0.3;
      o.kneeL = o.kneeR = Math.max(0, -k) * 0.3; o.legL = o.legR = -Math.max(0, -k) * 0.15; o.bodyY = -Math.max(0, -k) * 0.04;
      o.torsoRx = 0.04 - k * 0.04; o.headRx = -k * 0.08;
      break;
    }
    case 'paint': {
      o.armR = -1.35 + s(t * 2.5) * 0.3; o.elbR = -0.45; o.armL = -0.55; o.elbL = -1.1; o.armLz = 0.15;
      o.headRy = s(t * 0.8) * 0.12; o.torsoRy = s(t * 0.8 + 1) * 0.1; o.bodyRz = sway * 0.03; o.torsoRx = 0.04;
      break;
    }
    case 'dance': {
      const w = t * 5.2;
      o.armL = -2.3 + s(w) * 0.5; o.armR = -2.3 - s(w) * 0.5; o.armLz = 0.45 + s(w / 2) * 0.15; o.armRz = -0.45 + s(w / 2) * 0.15;
      o.elbL = -0.5 + s(w) * 0.3; o.elbR = -0.5 - s(w) * 0.3;
      o.legL = s(w) * 0.32; o.legR = -s(w) * 0.32; o.kneeL = o.kneeR = Math.abs(s(w)) * 0.5;
      o.footL = -s(w) * 0.15; o.footR = s(w) * 0.15;
      o.bodyRz = s(w / 2) * 0.1; o.torsoRz = -s(w / 2) * 0.08; o.torsoRy = s(w) * 0.26;
      o.bodyY = Math.abs(s(w)) * 0.07 - 0.03; o.headRz = s(w / 2) * 0.1; o.headRx = -0.05;
      break;
    }
    case 'cheer': {
      const j = Math.abs(s(t * 7));
      o.armL = o.armR = -2.9 + s(t * 14) * 0.12; o.armLz = 0.3 + s(t * 7) * 0.12; o.armRz = -0.3 - s(t * 7) * 0.12; o.elbL = o.elbR = -0.3;
      o.bodyY = j * 0.13; o.kneeL = o.kneeR = (1 - j) * 0.35; o.legL = o.legR = -(1 - j) * 0.18; o.footL = o.footR = (1 - j) * 0.3;
      o.headRx = -0.18;
      break;
    }
    case 'sad': o.headRx = 0.45; o.armL = o.armR = -0.06; o.elbL = o.elbR = -0.15; o.torsoRx = 0.15 + br * 0.03; o.headRz = s(t * 0.5) * 0.05; break;
    case 'angry': o.armL = o.armR = -0.6 + s(t * 22) * 0.015; o.armLz = -0.5; o.armRz = 0.5; o.elbL = o.elbR = -1.5; o.headRx = 0.1; o.torsoRx = 0.1; break;
    case 'love': o.armL = o.armR = -1.2; o.armLz = -0.6; o.armRz = 0.6; o.elbL = o.elbR = -1.25; o.bodyRz = s(t * 3) * 0.05; o.headRz = s(t * 3) * 0.1; o.headRx = 0.06; break;
    case 'eatSit': {
      const k = 0.5 + 0.5 * s(t * 4.2);
      o.legL = o.legR = -PI / 2; o.kneeL = o.kneeR = PI / 2; o.bodyY = -0.33;
      o.armL = -0.7; o.elbL = -0.9; o.armR = -1.25 - k * 0.75; o.elbR = -1.1 - k * 0.7; o.armRz = 0.12;
      o.headRx = 0.14 + k * 0.08 + s(t * 9) * 0.012; o.torsoRx = 0.08;
      break;
    }
    case 'bathe': o.legL = o.legR = -1.45; o.kneeL = o.kneeR = 0.12; o.bodyY = -0.56; o.armL = o.armR = -0.5; o.armLz = 0.6; o.armRz = -0.6; o.elbL = o.elbR = -0.6; o.headRx = -0.16; o.bodyRx = -0.1; o.headRz = s(t * 0.4) * 0.08; break;
    case 'movie': o.legL = o.legR = -PI / 2; o.kneeL = o.kneeR = PI / 2; o.bodyY = -0.36; o.armL = o.armR = -0.55; o.armLz = 0.28; o.armRz = -0.28; o.elbL = o.elbR = -0.7; o.headRx = -0.12; o.torsoRx = -0.05; o.headRz = s(t * 0.3 + seed) * 0.04; break;
    case 'barber': o.legL = o.legR = -PI / 2; o.kneeL = o.kneeR = PI / 2; o.bodyY = -0.3; o.armL = o.armR = -0.5; o.armLz = 0.3; o.armRz = -0.3; o.elbL = o.elbR = -0.8; o.headRx = s(t * 0.6) * 0.05; break;
    case 'barberWork': {
      o.armL = -1.15 + s(t * 5) * 0.14; o.armR = -1.3 + c(t * 5) * 0.16; o.armLz = -0.12; o.armRz = 0.12; o.elbL = -0.8; o.elbR = -0.75;
      o.headRx = 0.16; o.headRy = s(t * 0.7) * 0.2; o.torsoRx = 0.1;
      break;
    }
    case 'study': {
      o.legL = o.legR = -PI / 2; o.kneeL = o.kneeR = PI / 2; o.bodyY = -0.33;
      o.armL = -0.95; o.elbL = -0.9; o.armR = -1.02 + s(t * 7) * 0.07; o.elbR = -0.85; o.armRz = 0.1;
      o.headRx = 0.3; o.torsoRx = 0.12; o.headRy = s(t * 0.9) * 0.05;
      break;
    }
    case 'teach': {
      o.armR = -1.7 + s(t * 3) * 0.28; o.armRz = 0.35; o.elbR = -0.3; o.armL = -0.25; o.elbL = -0.5;
      o.headRy = s(t * 0.8 + seed) * 0.4; o.headRx = 0.04; o.torsoRy = s(t * 0.8 + seed) * 0.12;
      break;
    }
    case 'cashier': {
      o.armR = -1.05 + s(t * 3.2) * 0.22; o.armL = -0.95 - s(t * 3.2) * 0.2; o.armLz = -0.15; o.armRz = 0.15; o.elbL = o.elbR = -0.6;
      o.headRx = 0.16; o.torsoRx = 0.08; o.headRy = s(t * 0.7 + seed) * 0.12;
      break;
    }
    case 'craft': {
      o.armR = -1.5 + Math.abs(s(t * 5.5)) * 0.8; o.elbR = -0.6; o.armL = -0.95; o.armLz = -0.2; o.elbL = -0.9;
      o.torsoRx = 0.16; o.headRx = 0.24;
      break;
    }
    case 'stand': {
      // mãos na cintura
      o.armL = o.armR = 0.22; o.armLz = 0.5; o.armRz = -0.5; o.elbL = o.elbR = -1.55;
      o.bodyRz = sway * 0.03; o.torsoRz = -sway * 0.02; o.headRy = look * 1.3; o.bodyY = br * 0.005;
      break;
    }
    case 'warm': {
      o.armL = o.armR = -1.15; o.elbL = o.elbR = -0.4; o.armLz = -0.05 + s(t * 5) * 0.07; o.armRz = 0.05 - s(t * 5) * 0.07;
      o.torsoRx = 0.09; o.headRx = 0.12; o.bodyRz = sway * 0.02;
      break;
    }
    case 'look': {
      // mão sobre a testa, procurando alguém no horizonte
      o.armR = -2.15; o.armRz = 0.5; o.elbR = -1.7; o.armL = 0.2; o.armLz = 0.45; o.elbL = -1.5;
      o.headRy = s(t * 0.45 + seed) * 0.55; o.torsoRy = s(t * 0.45 + seed) * 0.15; o.headRx = -0.04;
      break;
    }
    case 'swing': {
      const k = s(t * 2.3 + seed);
      o.legL = o.legR = -PI / 2 - 0.55 * Math.max(0, k) + 0.15 * Math.max(0, -k);
      o.kneeL = o.kneeR = PI / 2 - 0.75 * Math.max(0, k) + 0.45 * Math.max(0, -k);
      o.bodyY = -0.33 + 0.05 * Math.abs(k); o.torsoRx = -0.28 * k;
      o.armL = o.armR = -0.9 - 0.5 * k; o.elbL = o.elbR = -1.0; o.armLz = -0.15; o.armRz = 0.15;
      o.headRx = -0.1 * k;
      break;
    }
    case 'slide': {
      o.legL = o.legR = -PI / 2 + 0.35; o.kneeL = o.kneeR = 0.6; o.bodyY = -0.3; o.bodyRx = -0.3;
      o.armL = o.armR = -2.6; o.armLz = 0.4; o.armRz = -0.4; o.elbL = o.elbR = -0.2;
      o.headRx = -0.15; o.torsoRz = s(t * 9) * 0.03;
      break;
    }
    case 'playSand': {
      o.legL = o.legR = -1.9; o.kneeL = o.kneeR = 2.3; o.bodyY = -0.5; o.torsoRx = 0.42;
      o.armL = -1.2 + s(t * 3) * 0.4; o.armR = -1.2 - s(t * 3) * 0.4; o.elbL = o.elbR = -0.5;
      o.headRx = 0.3; o.torsoRy = s(t * 0.8) * 0.15;
      break;
    }
    case 'phone': {
      o.armR = -1.0; o.armRz = 0.15; o.elbR = -2.2; o.armL = -0.2 + s(t * 2.1) * 0.12; o.elbL = -0.5;
      o.headRz = -0.12; o.headRx = 0.04; o.bodyRz = sway * 0.035; o.torsoRz = -sway * 0.025;
      o.headRy = s(t * 0.5) * 0.1;
      break;
    }
    case 'fish': {
      o.armL = o.armR = -0.95 + s(t * 0.7) * 0.05; o.elbL = o.elbR = -0.95; o.armLz = -0.15; o.armRz = 0.15;
      o.torsoRx = 0.07; o.headRx = 0.06; o.bodyRz = s(t * 0.6) * 0.03; o.headRy = s(t * 0.35) * 0.15;
      break;
    }
    case 'guard': {
      // mãos atrás das costas, peito aberto
      o.armL = o.armR = 0.3; o.armLz = -0.12; o.armRz = 0.12; o.elbL = o.elbR = -0.35;
      o.torsoRx = -0.04; o.headRy = s(t * 0.33 + seed) * 0.45; o.bodyRz = sway * 0.02;
      break;
    }
    case 'wade': {
      o.armLz = 0.5 + s(t * 1.3) * 0.08; o.armRz = -0.5 - s(t * 1.3 + 1) * 0.08; o.armL = s(t * 1.3) * 0.12; o.armR = -s(t * 1.3) * 0.12;
      o.bodyRz = s(t * 0.9) * 0.04; o.torsoRz = -s(t * 0.9) * 0.03; o.headRy = look * 1.4;
      break;
    }
    default: {
      // Parado: respira, troca o peso de perna, olha em volta e, de vez em quando, faz um gesto.
      o.bodyY = br * 0.005;
      o.torsoRx = 0.02 + br * 0.012;
      o.bodyRz = sway * 0.028; o.torsoRz = -sway * 0.022;
      o.armLz = 0.1 + br * 0.012 + Math.max(0, sway) * 0.03; o.armRz = -0.1 - br * 0.012 + Math.min(0, sway) * 0.03;
      o.armL = s(t * 0.9 + seed) * 0.03; o.armR = -o.armL;
      o.elbL = -0.14; o.elbR = -0.14;
      o.headRy = look; o.headRx = s(t * 0.19 + seed * 2) * 0.04;
      const g = (t + seed * 5) % 23;
      const a = win(g, 3, 6.2);                      // espreguiçar
      if (a > 0) {
        o.armL += (-2.7 - o.armL) * a; o.armR += (-2.7 - o.armR) * a; o.armLz += (0.35 - o.armLz) * a; o.armRz += (-0.35 - o.armRz) * a;
        o.elbL += (-0.5 - o.elbL) * a; o.elbR += (-0.5 - o.elbR) * a;
        o.torsoRx += (-0.12 - o.torsoRx) * a; o.headRx += (-0.2 - o.headRx) * a; o.bodyY += 0.02 * a;
      }
      const b = win(g, 12, 15.4);                    // olhar o celular
      if (b > 0) {
        o.armR += (-0.75 - o.armR) * b; o.elbR += (-1.75 - o.elbR) * b; o.armRz += (0.18 - o.armRz) * b;
        o.headRx += (0.38 - o.headRx) * b; o.headRy *= 1 - b;
      }
      const d = win(g, 18, 20.4);                    // pensar
      if (d > 0) {
        o.armR += (-1.15 - o.armR) * d; o.elbR += (-2.15 - o.elbR) * d; o.armRz += (0.3 - o.armRz) * d;
        o.headRx += (0.1 - o.headRx) * d; o.headRz += 0.12 * d;
      }
    }
  }
  return o;
}

const hairCap = (span) => cached('haircap' + span, () => new THREE.SphereGeometry(0.25, 16, 8, 0, PI * 2, 0, PI * span));

// Ajudantes com contagem de segmentos enxuta (os personagens aparecem em muitos na tela)
const S = (g, r, m, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, seg = 10) => {
  const mesh = add(g, sphGeo(r, seg, Math.max(4, Math.round(seg * 0.7))), m, x, y, z);
  mesh.scale.set(sx, sy, sz);
  return mesh;
};
const T = (g, R, r, m, x, y, z, arc = PI * 2, ts = 5, rs = 12) => add(g, torGeo(R, r, arc, ts, rs), m, x, y, z);
const C = (g, rt, rb, h, m, x, y, z, seg = 10) => add(g, cylGeo(rt, rb, h, seg), m, x, y, z);
const CAP = (g, r, len, m, x, y, z, seg = 10) => add(g, capGeo(r, len, seg, 2), m, x, y, z);
const LAT = (g, pts, m, x, y, z, seg = 14) => add(g, latheGeo(pts, seg), m, x, y, z);

export class Avatar {
  constructor(look, { gem = true } = {}) {
    this.root = new THREE.Group();
    this.body = new THREE.Group();
    this.root.add(this.body);
    this.t = Math.random() * 10;
    this.gait = Math.random() * 6;
    this.seed = Math.random() * 50;
    this.blinkOff = Math.random() * 3;
    this.pose = 'idle';
    this.j = {};
    this._tmp = {};
    this.lookYaw = 0;          // para onde a cabeça deve virar (relativo ao corpo)
    this._look = 0;
    this.look = { ...look };
    this._blanketColor = 0x8ecae6;
    this.blanket = null;
    for (const k of JOINT_KEYS) this.j[k] = 0;
    this.j.armLz = 0.09; this.j.armRz = -0.09; this.j.elbL = -0.14; this.j.elbR = -0.14;
    this._build(look);
    if (gem) {
      const m = std({ color: 0x2ec27e, emissive: 0x2ec27e, emissiveIntensity: 0.55, roughness: 0.25, metalness: 0.2, flatShading: true });
      this.gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 0), m);
      this.gem.scale.set(1, 1.6, 1);
      this.gem.position.y = 2.42;
      this.root.add(this.gem);
    }
  }

  _disposeBody() {
    this.body.traverse((o) => { if (o.isMesh && o.userData.merged) o.geometry.dispose(); });
  }

  _build(look) {
    this._disposeBody();
    this.body.clear();
    const L = (arr, i) => arr[(((i | 0) % arr.length) + arr.length) % arr.length];
    this.look = { ...look };
    // No banho o personagem fica de roupas de baixo e descalço
    const und = !!look.undressed;
    const skinC = L(SKIN, look.skin), hairC = L(HAIR_COLORS, look.hairColor);
    const shirtC = und ? '#f6f6f6' : L(SHIRTS, look.shirt), pantsC = und ? '#f6f6f6' : L(PANTS, look.pants);
    const irisC = L(IRIS, (look.skin | 0) * 2 + (look.hairColor | 0) + 1);
    const skin = mat(skinC, { roughness: 0.6 });
    const skinD = mat(shade(skinC, -0.1), { roughness: 0.6 });
    const blush = mat(new THREE.Color(skinC).lerp(PINK, 0.36).getHex(), { roughness: 0.6 });
    const hair = mat(hairC, { roughness: 0.6 });
    const hairD = mat(shade(hairC, -0.3), { roughness: 0.6 });
    const shirt = fabric(shirtC), shirtD = fabric(shade(shirtC, -0.18)), shirtL = fabric(shade(shirtC, 0.32));
    const pants = fabric(pantsC), pantsD = fabric(shade(pantsC, -0.22));
    const shoe = und ? skinD : mat(SHOE, { roughness: 0.6 }), sole = und ? skin : mat(0xf3f1ea, { roughness: 0.6 });
    const belt = mat(0x3a2a20, { roughness: 0.6 }), buckle = metal(0xd9c27a);
    const style = (((look.hair | 0) % HAIR_STYLES.length) + HAIR_STYLES.length) % HAIR_STYLES.length;
    const shirtStyle = und ? 2 : (((look.shirt | 0) % 3) + 3) % 3;      // 0 camisa, 1 moletom, 2 camiseta
    const shorts = und || (((look.pants | 0) % 2) + 2) % 2 === 1;
    const longSleeve = shirtStyle === 1;
    const b = this.body;

    // ── Pernas (coxa + joelho + tornozelo)
    const leg = (x) => {
      const hip = new THREE.Group();
      hip.position.set(x, 0.82, 0);
      CAP(hip, 0.1, 0.3, pants, 0, -0.2, 0);
      const knee = new THREE.Group();
      knee.position.set(0, -0.4, 0);
      if (shorts) {
        C(knee, 0.102, 0.1, 0.09, pants, 0, -0.02, 0);         // barra do shorts
        C(knee, 0.08, 0.066, 0.26, skin, 0, -0.18, 0);
        C(knee, 0.075, 0.072, 0.07, sole, 0, -0.3, 0);         // meia
      } else {
        CAP(knee, 0.088, 0.24, pants, 0, -0.16, 0);
        C(knee, 0.094, 0.094, 0.05, pantsD, 0, -0.29, 0);       // barra da calça
      }
      const foot = new THREE.Group();
      foot.position.set(0, -0.4, 0);
      S(foot, 0.1, shoe, 0, 0.04, 0.05, 0.84, 0.62, 1.5, 10);              // corpo do sapato
      S(foot, 0.07, shoe, 0, 0.03, 0.155, 1.05, 0.7, 1.0, 8);               // biqueira
      rbox(foot, 0.168, 0.035, 0.3, sole, 0, -0.005, 0.05, 0.014);          // sola
      if (!und) box(foot, 0.07, 0.012, 0.09, sole, 0, 0.098, 0.06);         // cadarço
      knee.add(foot);
      hip.add(knee);
      b.add(hip);
      return [hip, knee, foot];
    };
    [this.legL, this.kneeL, this.footL] = leg(0.115);
    [this.legR, this.kneeR, this.footR] = leg(-0.115);

    // ── Quadril
    S(b, 0.235, pants, 0, 0.87, 0, 1, 0.52, 0.6, 12);

    // ── Tronco (gira e inclina independente das pernas)
    const torso = this.torso = new THREE.Group();
    torso.position.set(0, 0.9, 0);
    const tb = new THREE.Group();
    tb.position.y = -0.9;
    torso.add(tb);
    b.add(torso);
    const chest = LAT(tb, [[0, 0], [0.2, 0], [0.226, 0.05], [0.236, 0.16], [0.24, 0.3], [0.226, 0.42], [0.17, 0.5], [0.1, 0.54], [0, 0.55]], shirt, 0, 0.92, 0, 14);
    chest.scale.set(1, 1, 0.6);
    if (!und) {
      const ring = LAT(tb, [[0.205, 0], [0.238, 0], [0.238, 0.045], [0.205, 0.045]], belt, 0, 0.945, 0, 14);
      ring.scale.set(1, 1, 0.62);
      box(tb, 0.06, 0.045, 0.02, buckle, 0, 0.967, 0.153);
    }
    for (const sx of [-1, 1]) S(tb, 0.11, shirt, sx * 0.2, 1.385, 0, 1, 0.8, 1, 8);
    if (shirtStyle === 0) {
      for (const sx of [-1, 1]) { const c = rbox(tb, 0.12, 0.035, 0.1, shirtL, sx * 0.06, 1.452, 0.07, 0.012); c.rotation.z = -sx * 0.4; }
      for (const y of [1.06, 1.16, 1.26, 1.36]) S(tb, 0.016, shirtL, 0, y, 0.143, 1, 1, 1, 6);
      box(tb, 0.09, 0.09, 0.012, shirtD, 0.105, 1.27, 0.134);
    } else if (shirtStyle === 1) {
      const hood = T(tb, 0.12, 0.055, shirt, 0, 1.47, -0.02, PI);
      hood.rotation.x = -PI / 2;
      for (const sx of [-1, 1]) C(tb, 0.008, 0.008, 0.14, sole, sx * 0.04, 1.36, 0.143, 6);
      rbox(tb, 0.26, 0.11, 0.03, shirtD, 0, 1.05, 0.132, 0.02);
    } else {
      const neck = T(tb, 0.085, 0.02, shirtD, 0, 1.452, 0);
      neck.rotation.x = PI / 2;
    }
    C(tb, 0.07, 0.085, 0.12, skin, 0, 1.48, 0, 10);                           // pescoço

    // ── Braços (ombro + cotovelo)
    const arm = (x, sx) => {
      const sh = new THREE.Group();
      sh.position.set(x, 1.38, 0);
      CAP(sh, 0.084, 0.14, shirt, 0, -0.09, 0);
      C(sh, 0.083, 0.083, 0.03, shirtD, 0, -0.225, 0);
      C(sh, 0.066, 0.062, 0.1, longSleeve ? shirt : skin, 0, -0.27, 0);
      const el = new THREE.Group();
      el.position.set(0, -0.31, 0);
      CAP(el, 0.06, 0.2, longSleeve ? shirt : skin, 0, -0.11, 0, 8);
      if (longSleeve) C(el, 0.056, 0.054, 0.04, shirtD, 0, -0.225, 0);
      S(el, 0.066, skin, 0, -0.285, 0.005, 0.82, 1.12, 1, 8);
      S(el, 0.024, skin, -sx * 0.035, -0.265, 0.045, 1, 1, 1, 6);
      sh.add(el);
      tb.add(sh);
      return [sh, el];
    };
    [this.armL, this.elbowL] = arm(0.3, 1);
    [this.armR, this.elbowR] = arm(-0.3, -1);

    // ── Cabeça
    const h = this.head = new THREE.Group();
    h.position.set(0, 1.5, 0);
    tb.add(h);
    S(h, 0.24, skin, 0, 0.2, 0, 1, 1.04, 0.97, 12);
    for (const sx of [-1, 1]) S(h, 0.05, skin, sx * 0.232, 0.185, -0.005, 0.45, 1, 0.75, 6);
    S(h, 0.03, skinD, 0, 0.165, 0.232, 0.85, 0.8, 1, 6);
    for (const sx of [-1, 1]) S(h, 0.038, blush, sx * 0.15, 0.13, 0.166, 1, 0.62, 0.3, 6);
    const eyes = this.eyes = new THREE.Group();
    eyes.position.set(0, 0.215, 0);
    eyes.userData.keep = true;
    h.add(eyes);
    const eyeW = mat(0xffffff, { roughness: 0.2 }), iris = mat(irisC, { roughness: 0.25 }), pupil = mat(EYE, { roughness: 0.2 });
    const shine = mat(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.6 });
    for (const sx of [-1, 1]) {
      S(eyes, 0.056, eyeW, sx * 0.09, 0, 0.2, 1, 1.14, 0.42, 8);
      S(eyes, 0.04, iris, sx * 0.09, -0.004, 0.214, 1, 1.16, 0.4, 8);
      S(eyes, 0.025, pupil, sx * 0.09, -0.004, 0.224, 1, 1.16, 0.4, 8);
      S(eyes, 0.012, shine, sx * 0.09 + 0.014, 0.016, 0.236, 1, 1, 1, 6);
      S(eyes, 0.006, shine, sx * 0.09 - 0.012, -0.016, 0.236, 1, 1, 1, 6);
      const brow = box(h, 0.09, 0.022, 0.02, hairD, sx * 0.09, 0.305, 0.196);
      brow.rotation.z = sx * 0.1;
    }
    const mouth = T(h, 0.052, 0.0105, mat(0x8a3b3b, { roughness: 0.6 }), 0, 0.112, 0.206, 1.9, 5, 10);
    mouth.rotation.z = PI + (PI - 1.9) / 2;
    mouth.rotation.x = 0.3;

    // ── Cabelo
    const cap = (span, tilt, m = hair, s = 1) => {
      const c = add(h, hairCap(span), m, 0, 0.2, 0);
      c.rotation.x = tilt;
      c.scale.set(1.03 * s, 1.06 * s, 1.04 * s);
      return c;
    };
    const tuft = (x, y, z, rz, w = 0.13) => { const t = rbox(h, w, 0.075, 0.06, hair, x, y, z, 0.028); t.rotation.z = rz; return t; };
    if (style === 0) {
      cap(0.52, -0.5);
      S(h, 0.22, hair, 0, 0.2, -0.07, 1.04, 1.0, 0.86, 10);
      tuft(-0.11, 0.35, 0.175, 0.25); tuft(0.0, 0.37, 0.2, -0.08); tuft(0.11, 0.345, 0.178, -0.3);
      for (const sx of [-1, 1]) box(h, 0.022, 0.1, 0.06, hair, sx * 0.232, 0.215, 0.06);
    } else if (style === 1) {
      cap(0.52, -0.5);
      S(h, 0.25, hair, 0, 0.05, -0.1, 1.0, 1.25, 0.6, 12);
      for (const sx of [-1, 1]) S(h, 0.2, hair, sx * 0.2, 0.03, -0.02, 0.38, 1.3, 0.75, 8);
      tuft(-0.09, 0.355, 0.185, 0.3, 0.16); tuft(0.1, 0.35, 0.18, -0.32, 0.14);
    } else if (style === 3) {
      cap(0.42, -0.5, hairD, 0.985);
      const crest = add(h, torGeo(0.245, 0.055, 2.9, 6, 14), hair, 0, 0.2, 0);
      crest.rotation.z = 0.55; crest.rotation.y = -PI / 2;
      crest.scale.set(1.12, 1.12, 0.55);
    } else if (style === 4) {
      cap(0.52, -0.5);
      S(h, 0.22, hair, 0, 0.2, -0.07, 1.04, 1.0, 0.86, 10);
      S(h, 0.105, hair, 0, 0.5, -0.07, 1, 1, 1, 10);
      const tie = T(h, 0.07, 0.016, mat(0xf2f2f2), 0, 0.435, -0.055);
      tie.rotation.x = PI / 2;
      tuft(-0.08, 0.355, 0.185, 0.35, 0.16); tuft(0.09, 0.36, 0.18, -0.3, 0.14);
      for (const sx of [-1, 1]) box(h, 0.022, 0.09, 0.06, hair, sx * 0.232, 0.22, 0.06);
    } else if (style === 5) {
      const af = mat(hairC, { roughness: 0.95, flatShading: true });
      ico(h, 0.29, af, 0, 0.37, -0.09, 1.06, 0.92, 1.02, 1);
      for (const [x, y, z] of [[0.17, 0.52, -0.05], [-0.16, 0.5, -0.12], [0.02, 0.6, -0.14], [0.2, 0.36, -0.2], [-0.2, 0.38, -0.18], [0, 0.42, -0.3]]) ico(h, 0.12, af, x, y, z, 1, 1, 1, 0);
    }

    if (look.glasses) {
      const gm = metal(0x222222, { roughness: 0.4 });
      for (const sx of [-1, 1]) {
        T(h, 0.066, 0.011, gm, sx * 0.09, 0.215, 0.236, PI * 2, 5, 14);
        const temple = box(h, 0.012, 0.012, 0.22, gm, sx * 0.15, 0.225, 0.13);
        temple.rotation.y = sx * 0.52;
      }
      box(h, 0.06, 0.014, 0.014, gm, 0, 0.228, 0.24);
    }

    // ── Capa de barbeiro (aparece só na pose "barber")
    const cp = this.cape = new THREE.Group();
    rbox(cp, 0.62, 0.72, 0.36, fabric(0xf7f7f7), 0, 1.08, 0.03, 0.12);
    rbox(cp, 0.66, 0.08, 0.38, fabric(0xe5e7eb), 0, 0.74, 0.03, 0.03);
    cp.visible = false;
    tb.add(cp);

    // ── Violão (aparece só na pose "play")
    const gt = this.guitar = new THREE.Group();
    const gw = woodMat(0xc98a4b), gd = woodMat(0x5a3825);
    rbox(gt, 0.3, 0.36, 0.075, gw, 0, 0, 0, 0.06);
    C(gt, 0.055, 0.055, 0.012, mat(0x2b1b12), 0, 0.03, 0.04, 10).rotation.x = PI / 2;
    box(gt, 0.09, 0.03, 0.02, gd, 0, -0.07, 0.04);
    const neck = rbox(gt, 0.05, 0.46, 0.035, gd, 0.3, 0.12, 0, 0.012);
    neck.rotation.z = -1.1;
    const head = rbox(gt, 0.07, 0.1, 0.03, gw, 0.52, 0.245, 0, 0.012);
    head.rotation.z = -1.1;
    gt.position.set(-0.02, 1.0, 0.24);
    gt.visible = false;
    tb.add(gt);

    mergeDeep(b);
    mergeDeep(eyes);
    this._makeBlanket();
    this._makeBike(shirtC);
  }

  /** Bicicleta do personagem (aparece só nas poses "ride" e "rideStop"). */
  _makeBike(color) {
    if (this.bike) {
      this.root.remove(this.bike);
      this.bike.traverse((o) => { if (o.isMesh && o.userData.merged) o.geometry.dispose(); });
      this.bike = null; this.crank = null;
    }
    const g = this.bike = new THREE.Group();
    const frame = metal(shade(color, -0.08)), tire = mat(0x2b2d42, { roughness: 0.9 }), rim = metal(0xc9d1d9), dark = mat(0x22223b, { roughness: 0.6 });
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    const tube = (a, b, r = 0.024) => {
      const mesh = add(g, cylGeo(r, r, a.distanceTo(b), 6), frame, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
      mesh.quaternion.setFromUnitVectors(_bikeUp, _bikeDir.subVectors(b, a).normalize());
    };
    const A = V(0, 0.33, -0.42), F = V(0, 0.33, 0.8), B = V(0, 0.3, 0.42), S = V(0, 0.6, 0.12), Hd = V(0, 0.86, 0.74), Bar = V(0, 0.93, 0.8);
    for (const c of [A, F]) {
      add(g, torGeo(0.3, 0.03, PI * 2, 6, 16), tire, c.x, c.y, c.z).rotation.y = PI / 2;
      add(g, torGeo(0.262, 0.012, PI * 2, 4, 16), rim, c.x, c.y, c.z).rotation.y = PI / 2;
      for (const a of [0, PI / 2]) box(g, 0.012, 0.53, 0.012, rim, c.x, c.y, c.z).rotation.x = a;
      add(g, cylGeo(0.03, 0.03, 0.09, 8), rim, c.x, c.y, c.z).rotation.z = PI / 2;
    }
    tube(A, B, 0.018); tube(A, S, 0.018); tube(B, S, 0.026); tube(B, Hd, 0.028); tube(S, Hd, 0.024); tube(Hd, F, 0.02); tube(Hd, Bar, 0.02);
    rbox(g, 0.15, 0.05, 0.3, dark, 0, 0.62, 0.1, 0.02);                        // selim
    box(g, 0.6, 0.035, 0.035, rim, 0, Bar.y, Bar.z);                           // guidão
    for (const sx of [-1, 1]) rbox(g, 0.1, 0.05, 0.05, dark, sx * 0.27, Bar.y, Bar.z, 0.02);
    mergeStatic(g);
    // Pedivela e pedais giram junto com as pernas
    const ck = this.crank = new THREE.Group();
    ck.position.copy(B);
    box(ck, 0.3, 0.02, 0.02, rim, 0, 0, 0);
    for (const sx of [-1, 1]) {
      box(ck, 0.02, 0.02, 0.15, rim, sx * 0.13, 0, sx * 0.075);
      box(ck, 0.09, 0.02, 0.06, dark, sx * 0.16, 0, sx * 0.15);
    }
    mergeStatic(ck);
    g.add(ck);
    g.visible = this.pose === 'ride' || this.pose === 'rideStop';
    this.root.add(g);
  }

  /** Manta que cobre o corpo quando o personagem dorme. */
  _makeBlanket() {
    if (this.blanket) {
      this.body.remove(this.blanket);
      this.blanket.traverse((o) => { if (o.isMesh && o.userData.merged) o.geometry.dispose(); });
      this.blanket = null;
    }
    const bl = this.blanket = new THREE.Group();
    const c = this._blanketColor;
    rbox(bl, 0.72, 1.26, 0.26, fabric(c), 0, 0.63, 0.1, 0.09);
    rbox(bl, 0.72, 0.22, 0.275, fabric(shade(c, 0.45)), 0, 1.2, 0.1, 0.08);
    mergeDeep(bl);
    bl.visible = this.pose === 'sleep';
    this.body.add(bl);
  }

  setBlanket(color) {
    if (color === this._blanketColor) return;
    this._blanketColor = color;
    this._makeBlanket();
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

  /**
   * Atualiza a animação. `speed` (m/s) ajusta o ritmo da passada para os pés não deslizarem.
   */
  update(dt, pose, speed = 0) {
    this.pose = pose;
    const wantUnd = pose === 'shower' || pose === 'bathe';
    if (wantUnd !== !!this.look.undressed) this._build({ ...this.look, undressed: wantUnd });
    if (this.blanket) this.blanket.visible = pose === 'sleep';
    if (this.cape) this.cape.visible = pose === 'barber';
    const stride = STRIDE[pose];
    if (stride) this.gait += dt * PI * 2 * Math.max(speed || 0, pose === 'run' ? 2.4 : 0.9) / stride;
    this.t += dt;
    const T = targets(pose, this.t, this.gait, this.seed, this._tmp);
    const k = 1 - Math.exp(-dt * (stride ? 20 : 11));
    const j = this.j;
    // Cotovelos: dobra automática quando a pose não especifica
    const bend = (a) => { const f = -a; return -(f <= 0 ? 0 : f < PI / 2 ? f : Math.max(0, PI - f)) * 0.38; };
    if (Number.isNaN(T.elbL)) T.elbL = bend(T.armL);
    if (Number.isNaN(T.elbR)) T.elbR = bend(T.armR);
    for (const key of JOINT_KEYS) j[key] += (T[key] - j[key]) * k;
    this.legL.rotation.x = j.legL; this.legR.rotation.x = j.legR;
    this.kneeL.rotation.x = j.kneeL; this.kneeR.rotation.x = j.kneeR;
    this.footL.rotation.x = j.footL; this.footR.rotation.x = j.footR;
    this.armL.rotation.x = j.armL; this.armR.rotation.x = j.armR;
    this.armL.rotation.z = j.armLz; this.armR.rotation.z = j.armRz;
    this.elbowL.rotation.x = j.elbL; this.elbowR.rotation.x = j.elbR;
    this.body.position.y = j.bodyY;
    this.body.rotation.x = j.bodyRx; this.body.rotation.z = j.bodyRz;
    this.torso.rotation.set(j.torsoRx, j.torsoRy, j.torsoRz);
    // Olhar: a cabeça acompanha quem está por perto (sem torcer o corpo)
    const canLook = !NO_LOOK.has(pose) && !stride;
    const want = canLook && Math.abs(this.lookYaw) < 2.1 ? clamp(this.lookYaw, -1.05, 1.05) : 0;
    this._look += (want - this._look) * (1 - Math.exp(-dt * 6));
    this.head.rotation.set(j.headRx, j.headRy + this._look, j.headRz);
    this.guitar.visible = pose === 'play';
    if (this.bike) {
      const riding = pose === 'ride' || pose === 'rideStop';
      this.bike.visible = riding;
      if (riding) this.crank.rotation.x = -(this.t * 9);
    }
    // Piscada
    const blink = pose === 'sleep' ? 0.1 : ((this.t + this.blinkOff) % 3.6) < 0.12 ? 0.12 : 1;
    this.eyes.scale.y += (blink - this.eyes.scale.y) * Math.min(1, dt * 28);
    if (this.gem) {
      this.gem.rotation.y += dt * 1.6;
      this.gem.position.y = 2.42 + Math.sin(this.t * 2) * 0.04;
    }
  }

  dispose() {
    this._disposeBody();
    if (this.bike) this.bike.traverse((o) => { if (o.isMesh && o.userData.merged) o.geometry.dispose(); });
    if (this.gem) { this.gem.geometry.dispose(); this.gem.material.dispose(); }
  }
}
