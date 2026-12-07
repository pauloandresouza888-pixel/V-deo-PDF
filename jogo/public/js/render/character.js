// Personagens: modelos humanos realistas (Microsoft Rocketbox, licença MIT) com esqueleto, animados por
// poses procedurais — respiração, troca de peso, gestos espontâneos e passadas que acompanham a
// velocidade. O modelo é carregado de /assets/avatars (ver avatars.js) e clonado por personagem.

import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { avatarModel, avatarIdOf, retainAvatar, releaseAvatar } from './avatars.js';
import { mat, fabric, metal, wood as woodMat, add, rbox, box, cylGeo, torGeo, mergeStatic, std } from './geo.js';
import { K } from '/shared/world.js';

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
const NO_LOOK = new Set(['sleep', 'faint', 'sunbathe', 'relax', 'shower', 'bathe', 'towel', 'toilet', 'movie', 'ride', 'rideStop', 'bike', 'work', 'study', 'read', 'playKeys', 'play', 'craft', 'cook', 'shoot']);
/** Passada: metros percorridos por ciclo completo (duas passadas). */
const STRIDE = { walk: 1.5, jog: 2.0, stride: 1.2, run: 2.5 };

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
      // Passada relaxada: o joelho dobra na reta de trás (backswing) e o pé rola do calcanhar à ponta (toe-off)
      const sL = s(ph), cL = c(ph);
      o.legL = -0.42 * sL; o.legR = 0.42 * sL;
      o.kneeL = 0.08 + 0.72 * Math.max(0, -cL) ** 1.4; o.kneeR = 0.08 + 0.72 * Math.max(0, cL) ** 1.4;
      o.footL = 0.45 * Math.max(0, -sL) - 0.22 * Math.max(0, sL) - 0.12 * Math.max(0, cL);
      o.footR = 0.45 * Math.max(0, sL) - 0.22 * Math.max(0, -sL) - 0.12 * Math.max(0, -cL);
      // Bounce sutil, sway do quadril e rotação do tronco contra o movimento das pernas
      o.bodyY = -0.025 + 0.028 * c(ph * 2);
      o.bodyRz = 0.04 * cL; o.torsoRz = -0.035 * cL;
      o.torsoRy = 0.14 * sL; o.torsoRx = 0.04;
      // Braços: balanceamento oposto com cotovelo levemente dobrado
      o.armL = 0.5 * sL; o.armR = -0.5 * sL;
      o.elbL = -(0.2 + 0.35 * Math.max(0, -sL)); o.elbR = -(0.2 + 0.35 * Math.max(0, sL));
      o.armLz = 0.1; o.armRz = -0.1;
      o.headRy = -0.06 * sL; o.headRx = -0.02 + 0.015 * c(ph * 2);
      break;
    }
    case 'run': {
      // Corrida vigorosa: joelho alto, braços potentes, inclinação à frente e bounce marcado
      const sL = s(ph), cL = c(ph);
      o.legL = -0.85 * sL + 0.16; o.legR = 0.85 * sL + 0.16;
      o.kneeL = 0.35 + 1.3 * Math.max(0, cL); o.kneeR = 0.35 + 1.3 * Math.max(0, -cL);
      o.footL = 0.6 * Math.max(0, -sL) - 0.2 * Math.max(0, sL) - 0.18 * Math.max(0, cL);
      o.footR = 0.6 * Math.max(0, sL) - 0.2 * Math.max(0, -sL) - 0.18 * Math.max(0, -cL);
      o.bodyY = 0.02 - 0.05 * c(ph * 2);
      o.bodyRz = 0.05 * cL; o.torsoRz = -0.04 * cL;
      o.torsoRy = 0.26 * sL; o.torsoRx = 0.2;
      o.armL = 1.0 * sL - 0.12; o.armR = -1.0 * sL - 0.12;
      o.elbL = -1.35 + 0.3 * sL; o.elbR = -1.35 - 0.3 * sL;
      o.armLz = 0.16; o.armRz = -0.16;
      o.headRy = -0.12 * sL; o.headRx = -0.12;
      break;
    }
    case 'jog': {
      // Trote leve (entre andar e correr): passada média, cotovelo mais baixo, inclinação moderada
      const sL = s(ph), cL = c(ph);
      o.legL = -0.62 * sL + 0.1; o.legR = 0.62 * sL + 0.1;
      o.kneeL = 0.2 + 0.95 * Math.max(0, cL); o.kneeR = 0.2 + 0.95 * Math.max(0, -cL);
      o.footL = 0.5 * Math.max(0, -sL) - 0.24 * Math.max(0, sL) - 0.15 * Math.max(0, cL);
      o.footR = 0.5 * Math.max(0, sL) - 0.24 * Math.max(0, -sL) - 0.15 * Math.max(0, -cL);
      o.bodyY = -0.01 + 0.04 * c(ph * 2);
      o.bodyRz = 0.045 * cL; o.torsoRz = -0.035 * cL;
      o.torsoRy = 0.2 * sL; o.torsoRx = 0.12;
      o.armL = 0.75 * sL - 0.08; o.armR = -0.75 * sL - 0.08;
      o.elbL = -0.7 + 0.25 * sL; o.elbR = -0.7 - 0.25 * sL;
      o.armLz = 0.13; o.armRz = -0.13;
      o.headRy = -0.09 * sL; o.headRx = -0.07;
      break;
    }
    case 'stride': {
      // Andar decidido e firme: passada longa, tronco ereto, braços mais soltos
      const sL = s(ph), cL = c(ph);
      o.legL = -0.55 * sL; o.legR = 0.55 * sL;
      o.kneeL = 0.1 + 0.85 * Math.max(0, -cL) ** 1.3; o.kneeR = 0.1 + 0.85 * Math.max(0, cL) ** 1.3;
      o.footL = 0.5 * Math.max(0, -sL) - 0.25 * Math.max(0, sL) - 0.13 * Math.max(0, cL);
      o.footR = 0.5 * Math.max(0, sL) - 0.25 * Math.max(0, -sL) - 0.13 * Math.max(0, -cL);
      o.bodyY = -0.03 + 0.03 * c(ph * 2);
      o.bodyRz = 0.05 * cL; o.torsoRz = -0.04 * cL;
      o.torsoRy = 0.18 * sL; o.torsoRx = 0.06;
      o.armL = 0.65 * sL; o.armR = -0.65 * sL;
      o.elbL = -(0.25 + 0.4 * Math.max(0, -sL)); o.elbR = -(0.25 + 0.4 * Math.max(0, sL));
      o.armLz = 0.12; o.armRz = -0.12;
      o.headRy = -0.08 * sL; o.headRx = -0.03;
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
    case 'sleep': {
      // Dormindo deitado: corpo deitado, braço sob a cabeça, respiração e leve movimento das pernas
      o.bodyRx = -PI / 2; o.bodyY = 0.66 + br * 0.012; o.bodyRz = s(t * 0.3 + seed) * 0.02;
      o.armLz = 0.5; o.armRz = -0.14;
      o.armL = s(t * 0.4 + seed) * 0.04; o.armR = s(t * 0.3 + seed * 2) * 0.03;
      o.elbL = -1.4; o.elbR = -0.15;
      o.torsoRx = br * 0.015; o.torsoRz = s(t * 0.4 + seed) * 0.015;
      o.legL = s(t * 0.35 + seed) * 0.05; o.legR = -s(t * 0.3 + seed) * 0.05;
      o.kneeL = 0.08 + Math.max(0, s(t * 0.3 + seed)) * 0.12; o.kneeR = 0.06 + Math.max(0, -s(t * 0.3 + seed)) * 0.12;
      break;
    }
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
      // Cozinhar no fogão: mexe a panela com uma mão, vira com a outra, inclina-se sobre o fogo
      const stir = s(t * 6);
      o.armR = -1.05 + stir * 0.22; o.elbR = -0.78 + c(t * 6) * 0.1; o.armRz = 0.08;   // mexendo
      o.armL = -0.85 - stir * 0.14; o.elbL = -0.95; o.armLz = -0.08;                    // segurando/virar
      o.torsoRx = 0.13; o.headRx = 0.24 + s(t * 3) * 0.03; o.torsoRy = stir * 0.06;
      o.bodyRz = s(t * 1.5 + seed) * 0.02;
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
      // Lanche em pé: leva ao mouth, mastiga e olha em volta
      const cycle = (t * 4.4) % (PI * 2);
      const k = 0.5 + 0.5 * s(cycle);
      const chew = Math.max(0, s(cycle * 2 + 1)) * 0.55;
      o.armR = -1.25 - k * 0.8; o.elbR = -1.05 - k * 0.7; o.armRz = 0.12;
      o.armL = -0.35 + s(t * 1.2 + seed) * 0.05; o.elbL = -0.75; o.armLz = 0.1;
      o.headRx = 0.12 + k * 0.1 + chew * 0.05 + s(t * 9) * 0.012;
      o.torsoRx = 0.06 + chew * 0.02; o.bodyRz = sway * 0.02;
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
      // Comer sentado: leva a comida à boca, mastiga (queixo move) e repousa a outra mão na mesa
      const cycle = (t * 4.2) % (PI * 2);
      const k = 0.5 + 0.5 * s(cycle);              // fase de levar à boca / repouso
      const chew = Math.max(0, s(cycle * 2 + 1)) * 0.6;  // mastigação quando a boca está cheia
      o.legL = o.legR = -PI / 2; o.kneeL = o.kneeR = PI / 2; o.bodyY = -0.33;
      o.armL = -0.55 + s(t * 1.1 + seed) * 0.04; o.elbL = -1.05; o.armLz = 0.1;   // outra mão na mesa
      o.armR = -1.3 - k * 0.7; o.elbR = -1.15 - k * 0.6; o.armRz = 0.14;          // mão com a comida
      o.headRx = 0.12 + k * 0.1 + chew * 0.05 + s(t * 9) * 0.012;
      o.torsoRx = 0.07 + chew * 0.02;
      o.torsoRz = s(t * 0.6 + seed) * 0.02;
      break;
    }
    case 'bathe': o.legL = o.legR = -1.45; o.kneeL = o.kneeR = 0.12; o.bodyY = -0.56; o.armL = o.armR = -0.5; o.armLz = 0.6; o.armRz = -0.6; o.elbL = o.elbR = -0.6; o.headRx = -0.16; o.bodyRx = -0.1; o.headRz = s(t * 0.4) * 0.08; break;
    case 'towel': {
      // Saída do banho: enrolado numa toalha, braços segurando-a à frente, postura relaxada
      o.armL = -1.0 + s(t * 1.4 + seed) * 0.05; o.armR = -1.0 - s(t * 1.4) * 0.05;
      o.armLz = 0.32; o.armRz = -0.32; o.elbL = -0.95; o.elbR = -0.95;
      o.torsoRx = 0.06 + br * 0.01; o.bodyRz = sway * 0.025; o.bodyY = br * 0.004;
      o.headRx = 0.05 + s(t * 0.5) * 0.03; o.headRy = s(t * 0.3 + seed) * 0.1;
      break;
    }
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
    case 'salute': {
      // Saudação: mão direita na testa, postura ereta
      o.armR = -2.7; o.armRz = 0.25; o.elbR = -0.6;
      o.armL = 0.1; o.elbL = -0.15; o.armLz = 0.08;
      o.torsoRx = -0.02; o.torsoRz = sway * 0.02; o.headRx = s(t * 2) * 0.03; o.headRy = s(t * 0.5 + seed) * 0.08;
      break;
    }
    case 'shoot': {
      // Apontar e disparar: ambas as mãos na arma, inclinação à frente e recuo cíclico
      const rec = Math.max(0, s(t * 7)) ** 2;          // recuo do tiro
      o.armL = -1.55 + rec * 0.25; o.elbL = -0.5 - rec * 0.15; o.armLz = 0.12;
      o.armR = -1.7 + rec * 0.25; o.elbR = -0.45 - rec * 0.15; o.armRz = -0.12;
      o.torsoRx = 0.12 + rec * 0.06; o.torsoRy = 0.04; o.bodyRz = sway * 0.02;
      o.headRx = 0.08 + rec * 0.04; o.headRy = s(t * 0.6 + seed) * 0.05;
      o.kneeL = 0.18 + rec * 0.1; o.kneeR = 0.12; o.legL = -0.05 - rec * 0.1;
      break;
    }
    case 'point': {
      // Apontar para frente com a mão direita
      o.armR = -2.2; o.armRz = 0.18; o.elbR = -0.2;
      o.armL = -0.2; o.elbL = -0.4; o.armLz = 0.1;
      o.torsoRy = s(t * 0.6 + seed) * 0.12; o.torsoRz = -sway * 0.02; o.headRy = s(t * 0.6 + seed) * 0.2;
      break;
    }
    case 'shrug': {
      // Encolher os ombros: braços abertos para cima, perplexidade
      const k = 0.5 + 0.5 * s(t * 3 + seed);
      o.armL = -2.6 - k * 0.3; o.armR = -2.6 - k * 0.3; o.armLz = 0.35; o.armRz = -0.35; o.elbL = o.elbR = -0.4;
      o.torsoRx = 0.04; o.headRy = s(t * 0.8) * 0.18; o.headRx = 0.04;
      break;
    }
    case 'bow': {
      // Inclinar o tronco à frente em reverência
      const k = 0.5 + 0.5 * s(t * 2.2 + seed);
      o.torsoRx = 0.4 * k; o.bodyRx = 0.18 * k; o.bodyY = -0.02 * k;
      o.armL = -0.4 * k; o.armR = -0.4 * k; o.elbL = o.elbR = -0.3; o.armLz = 0.15; o.armRz = -0.15;
      o.headRx = 0.15 * k;
      break;
    }
    case 'stretch': {
      // Espreguiçar de pé: braços para cima, tronco alongado
      o.armL = -2.9; o.armR = -2.9; o.armLz = 0.3; o.armRz = -0.3; o.elbL = o.elbR = -0.2;
      o.torsoRx = -0.12; o.bodyY = 0.02; o.headRx = -0.1; o.headRz = s(t * 1.5) * 0.05;
      break;
    }
    case 'nod': {
      // Acenar com a cabeça (concordar)
      const k = 0.5 + 0.5 * s(t * 3.5 + seed);
      o.headRx = 0.25 * k; o.torsoRx = 0.04 * k; o.armL = -0.1; o.armR = -0.1; o.elbL = o.elbR = -0.15;
      break;
    }
    case 'wade': {
      o.armLz = 0.5 + s(t * 1.3) * 0.08; o.armRz = -0.5 - s(t * 1.3 + 1) * 0.08; o.armL = s(t * 1.3) * 0.12; o.armR = -s(t * 1.3) * 0.12;
      o.bodyRz = s(t * 0.9) * 0.04; o.torsoRz = -s(t * 0.9) * 0.03; o.headRy = look * 1.4;
      break;
    }
    default: {
      // Parado: respira, troca o peso de perna, olha em volta e faz gestos espontâneos variados.
      o.bodyY = br * 0.005;
      o.torsoRx = 0.02 + br * 0.012;
      o.bodyRz = sway * 0.028; o.torsoRz = -sway * 0.022;
      o.armLz = 0.1 + br * 0.012 + Math.max(0, sway) * 0.03; o.armRz = -0.1 - br * 0.012 + Math.min(0, sway) * 0.03;
      o.armL = s(t * 0.9 + seed) * 0.03; o.armR = -o.armL;
      o.elbL = -0.14; o.elbR = -0.14;
      o.headRy = look; o.headRx = s(t * 0.19 + seed * 2) * 0.04;
      const g = (t + seed * 5) % 30;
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
      const sc = win(g, 22.5, 24.5);                 // coçar o braço/olho
      if (sc > 0) {
        o.armR += (-1.0 - o.armR) * sc; o.elbR += (-1.9 - o.elbR) * sc; o.armRz += (0.25 - o.armRz) * sc;
        o.headRx += (0.12 - o.headRx) * sc; o.headRz += (0.08 - o.headRz) * sc;
      }
      const wr = win(g, 26.5, 28.5);                 // ver o relógio
      if (wr > 0) {
        o.armR += (-0.9 - o.armR) * wr; o.elbR += (-1.7 - o.elbR) * wr; o.armRz += (0.2 - o.armRz) * wr;
        o.headRx += (0.2 - o.headRx) * wr; o.headRy += -0.2 * wr;
      }
    }
  }
  return o;
}

// ─────────────────────────────────────────────────────────────────────────────
// Avatar: modelo humano realista (GLB com esqueleto) animado pelas poses procedurais acima.
// As rotações de cada pose são dadas em eixos do modelo (x = direita-esquerda, y = cima, z = frente),
// como no boneco antigo; aqui são convertidas para o referencial de cada osso.

const X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1);
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _qt = new THREE.Quaternion(), _qti = new THREE.Quaternion();
const _e = new THREE.Euler(), _v = new THREE.Vector3();
const BIKE_COLORS = [0xe63946, 0x1d3557, 0x2a9d8f, 0xf4a261, 0x6a4c93, 0x118ab2];
const BONE = {
  spine: 'Bip01_Spine', neck: 'Bip01_Neck', head: 'Bip01_Head',
  jaw: 'Bip01_MJaw', lidTopL: 'Bip01_LEyeBlinkTop', lidTopR: 'Bip01_REyeBlinkTop', lidBotL: 'Bip01_LEyeBlinkBottom', lidBotR: 'Bip01_REyeBlinkBottom',
  mouthL: 'Bip01_LMouthCorner', mouthR: 'Bip01_RMouthCorner', cheekL: 'Bip01_LCheek', cheekR: 'Bip01_RCheek',
  browIL: 'Bip01_LInnerEyebrow', browIR: 'Bip01_RInnerEyebrow',
};
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };

export class Avatar {
  constructor(look, { gem = true, lazy = false } = {}) {
    this.root = new THREE.Group();
    this.body = new THREE.Group();
    this.root.add(this.body);
    // O mundo foi ampliado K× (casas, móveis, grid): o personagem também escala para
    // manter proporção humana em relação ao ambiente (sem isso casas/móveis parecem gigantes).
    this.root.scale.setScalar(K);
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
    this.blanket = null; this.bike = null; this.crank = null; this.cape = null; this.guitar = null; this.towel = null; this.gun = null;
    this.model = null; this.b = null; this.tb = null; this.head = null;
    this.ready = false;
    this.height = 1.9;         // altura aproximada (m), para balões e cristal
    this.k = 1;                // quadril deste modelo ÷ quadril do boneco antigo (0,82 m)
    this.mood = 0.7;
    this._gen = 0; this._blink = 0; this._smile = 0;
    this._loading = false; this._tplId = null;
    for (const k of JOINT_KEYS) this.j[k] = 0;
    this.j.armLz = 0.09; this.j.armRz = -0.09; this.j.elbL = -0.14; this.j.elbR = -0.14;
    if (gem) {
      const m = std({ color: 0x2ec27e, emissive: 0x2ec27e, emissiveIntensity: 0.55, roughness: 0.25, metalness: 0.2, flatShading: true });
      this.gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 0), m);
      this.gem.scale.set(1, 1.6, 1);
      this.gem.position.y = 2.42;
      this.root.add(this.gem);
    }
    if (!lazy) this._build(look);
  }

  /** Carrega o modelo (só é preciso chamar para personagens criados com `lazy`). */
  load() { if (!this.model && !this._loading) this._build(this.look); }
  get loaded() { return !!this.model; }
  get loading() { return this._loading; }
  /** Tira o modelo da cena e libera a memória (personagens que saíram de perto). */
  unload() { this._gen++; this._loading = false; this._clearModel(); }

  _clearModel() {
    if (this.model) {
      this.model.traverse((o) => { if (o.isSkinnedMesh && o.skeleton) o.skeleton.dispose(); });
      this.body.remove(this.model);
    }
    if (this._tplId) { releaseAvatar(this._tplId); this._tplId = null; }
    for (const g of [this.cape, this.guitar, this.blanket, this.bike, this.towel, this.gun]) {
      if (!g) continue;
      if (g.parent) g.parent.remove(g);
      g.traverse((o) => { if (o.isMesh && o.userData.merged) o.geometry.dispose(); });
    }
    this.model = this.b = this.tb = this.head = this.cape = this.guitar = this.blanket = this.bike = this.crank = this.towel = this.gun = null;
    this.ready = false;
  }

  _build(look) {
    this.look = { ...look };
    const id = avatarIdOf(look);
    const gen = ++this._gen;
    this._clearModel();
    this._loading = true;
    avatarModel(id).then((tpl) => { if (gen !== this._gen) return; this._loading = false; this._attach(tpl, this.look, id); })
      .catch((err) => { if (gen === this._gen) this._loading = false; console.error('[avatar] não foi possível carregar', id, err); });
  }

  _attach(tpl, look, id) {
    const inst = cloneSkinned(tpl.scene);
    const hs = clamp(look.height ?? 1, 0.88, 1.15);
    inst.scale.setScalar(hs);
    const b = {};
    inst.traverse((o) => {
      if (o.isSkinnedMesh) { const s = tpl.spheres.get(o.material.name); if (s) o.boundingSphere = s; else o.frustumCulled = false; }
      if (o.isBone && tpl.rest.has(o.name)) b[o.name] = { bone: o, r: tpl.rest.get(o.name) };
    });
    this.model = inst; this.b = b;
    this._tplId = id; retainAvatar(id);
    this.k = tpl.hip / 0.82;
    this.height = tpl.height * hs;
    this.sz = { neckY: tpl.neckY, shoulder: tpl.shoulder, hip: tpl.hip };
    this.body.add(inst);
    this.tb = this._holder(BONE.spine);        // eixos do modelo, preso à coluna (capa, violão)
    this.head = this._holder(BONE.head);
    this._makeCape(); this._makeGuitar(); this._makeBlanket(); this._makeBike(); this._makeTowel(); this._makeGun();
    this.ready = true;
  }

  /** Objeto filho de um osso, na origem do modelo e com os eixos do modelo. */
  _holder(name) {
    const e = this.b[name];
    const h = new THREE.Object3D();
    if (e) { h.quaternion.copy(e.r.wqi); h.position.copy(e.r.wp).negate().applyQuaternion(e.r.wqi).divideScalar(e.r.ws); e.bone.add(h); } else this.body.add(h);
    return h;
  }

  // ── Acessórios
  _makeCape() {
    const cp = this.cape = new THREE.Group();
    const top = this.sz.neckY - 0.04, bot = this.sz.hip - 0.3, w = this.sz.shoulder * 2 + 0.2;
    rbox(cp, w, top - bot, 0.3, fabric(0xf7f7f7), 0, (top + bot) / 2, 0.02, 0.1);
    rbox(cp, w + 0.04, 0.07, 0.32, fabric(0xe5e7eb), 0, bot + 0.02, 0.02, 0.03);
    mergeStatic(cp);
    cp.visible = this.pose === 'barber';
    this.tb.add(cp);
  }

  _makeGuitar() {
    const gt = this.guitar = new THREE.Group();
    const gw = woodMat(0xc98a4b), gd = woodMat(0x5a3825), dark = mat(0x2b1b12, { roughness: 0.6 });
    const bout = (r, y) => { add(gt, cylGeo(r, r, 0.085, 20), gw, 0, y, 0).rotation.x = PI / 2; };
    bout(0.185, -0.1); bout(0.14, 0.13);
    box(gt, 0.21, 0.2, 0.08, gw, 0, 0.03, 0);                                     // cintura
    add(gt, cylGeo(0.052, 0.052, 0.012, 14), dark, 0, 0.03, 0.044).rotation.x = PI / 2;   // boca
    box(gt, 0.11, 0.022, 0.02, gd, 0, -0.11, 0.045);                             // cavalete
    box(gt, 0.05, 0.5, 0.028, gd, 0, 0.5, 0.012);                                // braço
    rbox(gt, 0.075, 0.13, 0.028, gw, 0, 0.8, 0.012, 0.012);                       // mão
    mergeStatic(gt);
    gt.scale.setScalar(this.k * 0.92);
    gt.position.set(-0.13 * this.k, 0.8 * this.k, 0.19 * this.k);
    gt.rotation.z = -1.15;
    gt.visible = this.pose === 'play';
    this.tb.add(gt);
  }

  /** Bicicleta do personagem (aparece só nas poses "ride" e "rideStop"). */
  _makeBike() {
    const id = avatarIdOf(this.look);
    const color = Number.isFinite(this.look.bikeColor) ? this.look.bikeColor : BIKE_COLORS[hash(id) % BIKE_COLORS.length];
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
    g.scale.setScalar(this.k);
    g.visible = this.pose === 'ride' || this.pose === 'rideStop';
    this.root.add(g);
  }

  /** Manta que cobre o corpo quando o personagem dorme. */
  _makeBlanket() {
    const bl = this.blanket = new THREE.Group();
    const c = this._blanketColor;
    rbox(bl, 0.72, 1.26, 0.26, fabric(c), 0, 0.63, 0.1, 0.09);
    rbox(bl, 0.72, 0.22, 0.275, fabric(shade(c, 0.45)), 0, 1.2, 0.1, 0.08);
    mergeStatic(bl);
    bl.scale.setScalar(this.height / 1.95);
    bl.visible = this.pose === 'sleep';
    this.body.add(bl);
  }

  setBlanket(color) {
    if (color === this._blanketColor) return;
    this._blanketColor = color;
    if (this.blanket) { this.body.remove(this.blanket); this.blanket.traverse((o) => { if (o.isMesh && o.userData.merged) o.geometry.dispose(); }); }
    this._makeBlanket();
  }

  /** Toalha enrolada no corpo (aparece na pose "towel", ao sair do banho). */
  _makeTowel() {
    const tw = this.towel = new THREE.Group();
    const c = 0xf1f3f5;
    // toalha enrolada na cintura/tronco inferior
    rbox(tw, 0.66, 0.34, 0.3, fabric(c), 0, 0.92, 0.06, 0.08);
    rbox(tw, 0.66, 0.1, 0.32, fabric(0xe3e7eb), 0, 1.08, 0.06, 0.03);
    // pedaço segurando à frente
    rbox(tw, 0.5, 0.22, 0.06, fabric(c), 0, 1.0, 0.2, 0.015);
    mergeStatic(tw);
    tw.scale.setScalar(this.height / 1.95);
    tw.visible = this.pose === 'towel';
    this.body.add(tw);
  }

  /** Arma de fogo (aparece na pose "shoot"). */
  _makeGun() {
    const g = this.gun = new THREE.Group();
    const metalGun = metal(0x2b2d42, { roughness: 0.35, metalness: 0.8 });
    const grip = mat(0x1a1a1a, { roughness: 0.7 });
    // corpo da arma
    rbox(g, 0.06, 0.12, 0.34, metalGun, 0, 0, 0.05, 0.01);
    rbox(g, 0.05, 0.08, 0.16, metalGun, 0, -0.02, 0.2, 0.008);   // cano
    rbox(g, 0.05, 0.1, 0.1, grip, 0, -0.09, -0.02, 0.01);        // cabo
    rbox(g, 0.04, 0.03, 0.08, metalGun, 0, 0.04, 0.05, 0.008);  // mira
    mergeStatic(g);
    g.scale.setScalar(this.k * 0.95);
    // posição entre as mãos, à frente do tronco
    g.position.set(0.02 * this.k, 1.18 * this.k, 0.34 * this.k);
    g.rotation.z = -0.05;
    g.visible = this.pose === 'shoot';
    this.tb.add(g);
  }

  setLook(look) {
    const same = avatarIdOf(look) === avatarIdOf(this.look) && (look.height ?? 1) === (this.look.height ?? 1) && (look.bikeColor ?? null) === (this.look.bikeColor ?? null);
    if (same) { this.look = { ...look }; return; }
    this._build(look);
  }

  /** Cor do cristal conforme o humor (0 = vermelho, 1 = verde) e a expressão do rosto. */
  setMood(m) {
    this.mood = m;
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
    // Olhar: a cabeça acompanha quem está por perto (sem torcer o corpo)
    const canLook = !NO_LOOK.has(pose) && !stride;
    const want = canLook && Math.abs(this.lookYaw) < 2.1 ? clamp(this.lookYaw, -1.05, 1.05) : 0;
    this._look += (want - this._look) * (1 - Math.exp(-dt * 6));
    if (this.blanket) this.blanket.visible = pose === 'sleep';
    if (this.towel) this.towel.visible = pose === 'towel';
    if (this.gun) this.gun.visible = pose === 'shoot';
    if (this.cape) this.cape.visible = pose === 'barber';
    if (this.guitar) this.guitar.visible = pose === 'play';
    if (this.bike) {
      const riding = pose === 'ride' || pose === 'rideStop';
      this.bike.visible = riding;
      if (riding) this.crank.rotation.x = -(this.t * 9);
    }
    if (this.ready) this._apply(j, pose, dt);
    if (this.gem) {
      this.gem.rotation.y += dt * 1.6;
      this.gem.position.y = this.height + 0.42 + Math.sin(this.t * 2) * 0.04;
    }
  }

  // ── Esqueleto
  _setBone(e, q) { e.bone.quaternion.copy(e.r.q).multiply(e.r.wqi).multiply(q).multiply(e.r.wq); }
  _set(name, q) { const e = this.b[name]; if (e) this._setBone(e, q); }
  _setEuler(name, x, y, z) { this._set(name, _q.setFromEuler(_e.set(x, y, z, 'XYZ'))); }
  /** Desloca um osso (em metros, eixos do modelo) a partir da posição de repouso. */
  _move(name, dx, dy, dz) { const e = this.b[name]; if (e) e.bone.position.copy(e.r.p).add(_v.set(dx, dy, dz).applyQuaternion(e.r.wqi)); }

  _leg(side, hip, knee, foot) {
    const th = this.b[`Bip01_${side}_Thigh`], ca = this.b[`Bip01_${side}_Calf`], ft = this.b[`Bip01_${side}_Foot`];
    if (!th || !ca || !ft) return;
    this._setBone(th, _q.setFromAxisAngle(X, hip).multiply(th.r.down));
    this._setBone(ca, _q.setFromAxisAngle(X, knee));      // no referencial da coxa (o osso já está na vertical)
    this._setBone(ft, _q.setFromAxisAngle(X, foot));
  }

  _arm(side, swing, spread, elbow) {
    const up = this.b[`Bip01_${side}_UpperArm`], fo = this.b[`Bip01_${side}_Forearm`];
    if (!up || !fo) return;
    this._setBone(up, _q.setFromAxisAngle(X, swing).multiply(_q2.setFromAxisAngle(Z, spread)).multiply(up.r.down));
    this._setBone(fo, _q.setFromAxisAngle(X, elbow));     // no referencial do braço (que já foi posto para baixo)
  }

  _apply(j, pose, dt) {
    // Corpo inteiro: deita, agacha e balança em torno dos pés
    this.body.position.y = j.bodyY >= 0.2 ? j.bodyY : j.bodyY * this.k;
    this.body.rotation.x = j.bodyRx; this.body.rotation.z = j.bodyRz;
    // Tronco: gira a coluna; as coxas compensam para as pernas ficarem no lugar
    _qt.setFromEuler(_e.set(j.torsoRx, j.torsoRy, j.torsoRz, 'XYZ'));
    _qti.copy(_qt).invert();
    this._set(BONE.spine, _qt);
    this._leg('L', j.legL, j.kneeL, j.footL); this._leg('R', j.legR, j.kneeR, j.footR);
    this._arm('L', j.armL, j.armLz, j.elbL); this._arm('R', j.armR, j.armRz, j.elbR);
    // Cabeça: parte no pescoço, parte na cabeça
    const hx = j.headRx, hy = j.headRy + this._look, hz = j.headRz;
    this._setEuler(BONE.neck, hx * 0.35, hy * 0.35, hz * 0.35);
    this._setEuler(BONE.head, hx * 0.65, hy * 0.65, hz * 0.65);
    this._face(pose, dt);
  }

  _face(pose, dt) {
    const asleep = pose === 'sleep' || pose === 'faint';
    const blink = asleep ? 1 : ((this.t + this.blinkOff) % 3.6) < 0.12 ? 1 : 0;
    this._blink += (blink - this._blink) * Math.min(1, dt * 28);
    const bl = this._blink;
    this._move(BONE.lidTopL, 0, -0.0095 * bl, 0); this._move(BONE.lidTopR, 0, -0.0095 * bl, 0);
    this._move(BONE.lidBotL, 0, 0.002 * bl, 0); this._move(BONE.lidBotR, 0, 0.002 * bl, 0);
    // Sorriso (ou tristeza) conforme o humor
    const want = asleep ? -0.2 : clamp((this.mood - 0.45) * 2.4, -1, 1);
    this._smile += (want - this._smile) * Math.min(1, dt * 4);
    const s = this._smile;
    this._move(BONE.mouthL, 0.0016 * Math.max(0, s), 0.0028 * s, -0.0006 * s);
    this._move(BONE.mouthR, -0.0016 * Math.max(0, s), 0.0028 * s, -0.0006 * s);
    this._move(BONE.cheekL, 0, 0.0012 * Math.max(0, s), 0); this._move(BONE.cheekR, 0, 0.0012 * Math.max(0, s), 0);
    if (s < 0) { this._move(BONE.browIL, 0.0008 * s, -0.002 * s, 0); this._move(BONE.browIR, -0.0008 * s, -0.002 * s, 0); }
    // Fala: o queixo mexe
    const talking = pose === 'talk' || pose === 'teach' || pose === 'phone';
    const open = talking ? 0.5 + 0.5 * Math.sin(this.t * 11) * Math.sin(this.t * 3.7 + 1) : 0;
    this._setEuler(BONE.jaw, 0.16 * open, 0, 0);
  }

  dispose() {
    this._gen++;
    this._clearModel();
    if (this.gem) { this.gem.geometry.dispose(); this.gem.material.dispose(); }
  }
}
