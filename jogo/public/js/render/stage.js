// Renderizador, luzes, céu (dia/noite) e câmera orbital.

import * as THREE from 'three';
import { clamp, angleDiff } from '../util.js';
import { W, H } from '/shared/world.js';

// Tons do céu e da luz ao longo do dia
const KEYS = [
  { h: 0, sky: 0x0d1b3a, sun: 0x6f8fd8, si: 0.4, hs: 0x6a80c8, hg: 0x2a3550, hi: 0.85, el: 55, az: 200 },
  { h: 5, sky: 0x1b2a52, sun: 0x7f9be0, si: 0.4, hs: 0x7088c8, hg: 0x2c3850, hi: 0.85, el: 50, az: 200 },
  { h: 6.5, sky: 0xffb37a, sun: 0xffc08a, si: 1.2, hs: 0xffd9b8, hg: 0x6a7a5a, hi: 1.0, el: 20, az: 100 },
  { h: 8, sky: 0x8fd3ff, sun: 0xfff0d0, si: 2.0, hs: 0xffffff, hg: 0x7fae6a, hi: 1.35, el: 36, az: 120 },
  { h: 12, sky: 0x7cc8ff, sun: 0xffffff, si: 2.3, hs: 0xffffff, hg: 0x86b86f, hi: 1.45, el: 62, az: 180 },
  { h: 16.5, sky: 0x8fd0ff, sun: 0xfff0d0, si: 2.0, hs: 0xffffff, hg: 0x7fae6a, hi: 1.35, el: 38, az: 240 },
  { h: 18.5, sky: 0xff9e6b, sun: 0xffb070, si: 1.3, hs: 0xffd0b0, hg: 0x6a6a5a, hi: 1.0, el: 18, az: 265 },
  { h: 20, sky: 0x2b3566, sun: 0x8090d8, si: 0.5, hs: 0x7088c8, hg: 0x2c3850, hi: 0.9, el: 40, az: 270 },
  { h: 22, sky: 0x101d3f, sun: 0x6f8fd8, si: 0.4, hs: 0x6a80c8, hg: 0x2a3550, hi: 0.85, el: 55, az: 280 },
  { h: 24, sky: 0x0d1b3a, sun: 0x6f8fd8, si: 0.4, hs: 0x6a80c8, hg: 0x2a3550, hi: 0.85, el: 55, az: 290 },
];

const _c1 = new THREE.Color(), _c2 = new THREE.Color();
function lerpColor(out, a, b, t) {
  _c1.setHex(a); _c2.setHex(b);
  return out.copy(_c1).lerp(_c2, t);
}

export class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    const renderer = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x8fd3ff);
    this.scene.fog = new THREE.Fog(0x8fd3ff, 70, 170);

    this.camera = new THREE.PerspectiveCamera(38, 1, 0.5, 500);

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x7fae6a, 1.4);
    this.scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xfff1d6, 2.2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -46; sc.right = 46; sc.top = 46; sc.bottom = -46; sc.near = 1; sc.far = 260;
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.05;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    this.sunDir = new THREE.Vector3(0.4, 0.8, 0.3).normalize();
    this.hour = 12;
    this.night = 0;           // 0 = dia, 1 = noite
    this.skyColor = new THREE.Color(0x8fd3ff);

    this.rig = new CameraRig(this);
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // Em telas em pé, abre o campo de visão para caber o bairro
    this.camera.fov = w < h ? 52 : 38;
    this.camera.updateProjectionMatrix();
    this.width = w; this.height = h;
  }

  /** Atualiza a iluminação conforme a hora (0–24). */
  setHour(hour) {
    this.hour = ((hour % 24) + 24) % 24;
    let a = KEYS[0], b = KEYS[KEYS.length - 1];
    for (let i = 0; i < KEYS.length - 1; i++) {
      if (this.hour >= KEYS[i].h && this.hour <= KEYS[i + 1].h) { a = KEYS[i]; b = KEYS[i + 1]; break; }
    }
    const t = b.h === a.h ? 0 : (this.hour - a.h) / (b.h - a.h);
    lerpColor(this.skyColor, a.sky, b.sky, t);
    this.scene.background.copy(this.skyColor);
    this.scene.fog.color.copy(this.skyColor);
    lerpColor(this.sun.color, a.sun, b.sun, t);
    this.sun.intensity = a.si + (b.si - a.si) * t;
    lerpColor(this.hemi.color, a.hs, b.hs, t);
    lerpColor(this.hemi.groundColor, a.hg, b.hg, t);
    this.hemi.intensity = a.hi + (b.hi - a.hi) * t;
    const el = THREE.MathUtils.degToRad(a.el + (b.el - a.el) * t);
    const az = THREE.MathUtils.degToRad(a.az + (b.az - a.az) * t);
    this.sunDir.set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)).normalize();
    this.night = this.hour < 5.5 || this.hour > 20.5 ? 1 : this.hour < 7 ? (7 - this.hour) / 1.5 : this.hour > 18.5 ? (this.hour - 18.5) / 2 : 0;
  }

  update(dt) {
    this.rig.update(dt);
    const t = this.rig.target;
    this.sun.target.position.set(t.x, 0, t.z);
    this.sun.position.set(t.x + this.sunDir.x * 110, this.sunDir.y * 110, t.z + this.sunDir.z * 110);
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}

const _v = new THREE.Vector3();
const _ray = new THREE.Raycaster();
const _ndc = new THREE.Vector2();

export class CameraRig {
  constructor(stage) {
    this.stage = stage;
    this.target = new THREE.Vector3(W / 2, 0, H / 2);
    this.yaw = 0; this.pitch = 0.92; this.dist = 24;
    this.goalYaw = 0; this.goalPitch = 0.92; this.goalDist = 24;
    this.follow = null;          // objeto com x,z (o jogador) ou null
    this.mode = 'game';          // 'game' | 'orbit' (tela inicial)
    this.orbitCenter = new THREE.Vector3(12, 0, 27.5);
    this.orbitOffset = { x: 0, z: 0 };
    this.orbitDist = 6.6;
    this.t = 0;
    this.lookHeight = 0.9;
  }

  /** Define a câmera de jogo com uma transição suave. */
  setGame(x, z, { yaw = 0, pitch = 0.92, dist = 24, instant = false } = {}) {
    this.mode = 'game';
    this.goalYaw = yaw; this.goalPitch = pitch; this.goalDist = dist;
    if (instant) { this.yaw = yaw; this.pitch = pitch; this.dist = dist; this.target.set(x, 0, z); }
  }

  setOrbit(x, z, offset = { x: 0, z: 0 }) {
    this.mode = 'orbit';
    this.orbitCenter.set(x, 0, z);
    this.orbitOffset = offset;
  }

  update(dt) {
    this.t += dt;
    const cam = this.stage.camera;
    const k = 1 - Math.exp(-dt * 9);
    if (this.mode === 'orbit') {
      const yaw = Math.sin(this.t * 0.35) * 0.55;
      const pitch = 0.3, dist = this.orbitDist;
      this.yaw += angleDiff(this.yaw, yaw) * (1 - Math.exp(-dt * 3));
      this.pitch += (pitch - this.pitch) * (1 - Math.exp(-dt * 3));
      this.dist += (dist - this.dist) * (1 - Math.exp(-dt * 3));
      this.goalYaw = this.yaw; this.goalPitch = this.pitch; this.goalDist = this.dist;
      const right = this.orbitOffset.x, fwd = this.orbitOffset.z;
      _v.set(this.orbitCenter.x + Math.cos(this.yaw) * right - Math.sin(this.yaw) * fwd, 0, this.orbitCenter.z - Math.sin(this.yaw) * right - Math.cos(this.yaw) * fwd);
      this.target.lerp(_v, 1 - Math.exp(-dt * 5));
      this.lookHeight = 1.05;
    } else {
      this.yaw += angleDiff(this.yaw, this.goalYaw) * k;
      this.pitch += (this.goalPitch - this.pitch) * k;
      this.dist += (this.goalDist - this.dist) * k;
      if (this.follow) {
        _v.set(this.follow.x, 0, this.follow.z);
        this.target.lerp(_v, 1 - Math.exp(-dt * 6));
      }
      this.target.x = clamp(this.target.x, 2, W - 2);
      this.target.z = clamp(this.target.z, 2, H - 2);
      this.lookHeight = 0.9;
    }
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    cam.position.set(
      this.target.x + Math.sin(this.yaw) * cp * this.dist,
      sp * this.dist,
      this.target.z + Math.cos(this.yaw) * cp * this.dist,
    );
    cam.lookAt(this.target.x, this.lookHeight, this.target.z);
  }

  /** Move a câmera no plano do chão (dx = direita, dz = frente). */
  pan(dx, dz) {
    this.follow = null;
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    this.target.x += c * dx - s * dz;
    this.target.z += -s * dx - c * dz;
  }

  rotate(dyaw, dpitch) {
    this.goalYaw += dyaw;
    this.goalPitch = clamp(this.goalPitch + dpitch, 0.38, 1.42);
  }

  zoom(factor) {
    this.goalDist = clamp(this.goalDist * factor, 7, 78);
  }

  /** Raio a partir de um ponto da tela. */
  ray(clientX, clientY) {
    const r = this.stage.canvas.getBoundingClientRect();
    _ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    _ray.setFromCamera(_ndc, this.stage.camera);
    return _ray.ray;
  }

  /** Ponto do chão (y = 0) sob um ponto da tela, ou null. */
  groundPoint(clientX, clientY) {
    const ray = this.ray(clientX, clientY);
    if (ray.direction.y >= -1e-4) return null;
    const t = -ray.origin.y / ray.direction.y;
    return { x: ray.origin.x + ray.direction.x * t, z: ray.origin.z + ray.direction.z * t };
  }

  /** Projeta um ponto do mundo para a tela. */
  project(x, y, z, out = {}) {
    _v.set(x, y, z).project(this.stage.camera);
    out.x = (_v.x * 0.5 + 0.5) * this.stage.width;
    out.y = (-_v.y * 0.5 + 0.5) * this.stage.height;
    out.behind = _v.z > 1 || _v.z < -1;
    return out;
  }
}
