// Renderizador, luzes, céu (dia/noite) e câmera orbital.

import * as THREE from 'three';
import { RoomEnvironment } from '/vendor/three/examples/jsm/environments/RoomEnvironment.js';
import { clamp, angleDiff } from '../util.js';
import { W, H, PREVIEW_SPOT, LOTS } from '/shared/world.js';
import { icoGeo, mergeStatic } from './geo.js';

// Tons do céu e da luz ao longo do dia (sky = horizonte, top = zênite, env = luz ambiente por reflexo)
const KEYS = [
  { h: 0, sky: 0x16244a, top: 0x050a1c, sun: 0x8fa8e8, si: 0.55, hs: 0x7f95d6, hg: 0x39415c, hi: 0.8, env: 0.07, el: 55, az: 200 },
  { h: 5, sky: 0x22305c, top: 0x0a1230, sun: 0x8fa8e8, si: 0.55, hs: 0x8499d6, hg: 0x3b435c, hi: 0.8, env: 0.07, el: 50, az: 200 },
  { h: 6.5, sky: 0xffc08f, top: 0x6f9fe0, sun: 0xffc08a, si: 1.5, hs: 0xffe2c8, hg: 0x8a8478, hi: 0.9, env: 0.2, el: 20, az: 100 },
  { h: 8, sky: 0xcfe6ff, top: 0x4a9be8, sun: 0xfff0d0, si: 2.5, hs: 0xeef6ff, hg: 0x9a9688, hi: 1.0, env: 0.32, el: 36, az: 120 },
  { h: 12, sky: 0xd6ecff, top: 0x3f8fe0, sun: 0xffffff, si: 2.8, hs: 0xf2f8ff, hg: 0xa09c8c, hi: 1.05, env: 0.36, el: 62, az: 180 },
  { h: 16.5, sky: 0xd2e8ff, top: 0x4a9be8, sun: 0xfff0d0, si: 2.5, hs: 0xeef6ff, hg: 0x9a9688, hi: 1.0, env: 0.32, el: 38, az: 240 },
  { h: 18.5, sky: 0xffa878, top: 0x6a78c0, sun: 0xffb070, si: 1.6, hs: 0xffd8bc, hg: 0x8a8078, hi: 0.9, env: 0.2, el: 18, az: 265 },
  { h: 20, sky: 0x34406e, top: 0x0d1433, sun: 0x8fa8e8, si: 0.6, hs: 0x8499d6, hg: 0x3b435c, hi: 0.8, env: 0.09, el: 40, az: 270 },
  { h: 22, sky: 0x16244a, top: 0x050a1c, sun: 0x8fa8e8, si: 0.55, hs: 0x7f95d6, hg: 0x39415c, hi: 0.8, env: 0.07, el: 55, az: 280 },
  { h: 24, sky: 0x16244a, top: 0x050a1c, sun: 0x8fa8e8, si: 0.55, hs: 0x7f95d6, hg: 0x39415c, hi: 0.8, env: 0.07, el: 55, az: 290 },
];

function lcg(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

/** Cúpula do céu com gradiente, disco do sol/lua e estrelas. */
function buildSky() {
  const g = new THREE.Group();
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      top: { value: new THREE.Color(0x3f8fe0) }, horizon: { value: new THREE.Color(0xd6ecff) },
      sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color(0xffffff) }, glow: { value: 1 },
    },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform vec3 top; uniform vec3 horizon; uniform vec3 sunDir; uniform vec3 sunCol; uniform float glow;
      varying vec3 vDir;
      void main(){
        vec3 d = normalize(vDir);
        float h = clamp(d.y * 1.5 + 0.06, 0.0, 1.0);
        vec3 col = mix(horizon, top, pow(h, 0.62));
        float s = max(dot(d, sunDir), 0.0);
        col += sunCol * (smoothstep(0.9993, 0.9996, s) * 1.6 + pow(s, 28.0) * 0.2) * glow;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(560, 24, 14), mat);
  dome.renderOrder = -10;
  dome.frustumCulled = false;
  g.add(dome);
  const rnd = lcg(31337);
  const pos = new Float32Array(520 * 3);
  for (let i = 0; i < 520; i++) {
    const a = rnd() * Math.PI * 2, y = 0.06 + rnd() * 0.94, r = Math.sqrt(1 - y * y);
    pos[i * 3] = Math.cos(a) * r * 540; pos[i * 3 + 1] = y * 540; pos[i * 3 + 2] = Math.sin(a) * r * 540;
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 1.7, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false }));
  stars.renderOrder = -9;
  stars.frustumCulled = false;
  g.add(stars);
  return { group: g, mat, stars };
}

/** Nuvens low-poly espalhadas ao redor do bairro. */
function buildClouds() {
  const rnd = lcg(99);
  const group = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true, fog: false });
  m.userData.noClass = true;
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + rnd() * 0.4, r = 150 + rnd() * 150;
    const c = new THREE.Group();
    const n = 4 + Math.floor(rnd() * 3);
    for (let k = 0; k < n; k++) {
      const b = new THREE.Mesh(icoGeo(1, 1), m);
      const s = 5 + rnd() * 5;
      b.position.set((k - n / 2) * 6 + rnd() * 3, rnd() * 2.5, rnd() * 5 - 2.5);
      b.scale.set(s, s * 0.55, s * 0.8);
      c.add(b);
    }
    c.position.set(Math.cos(a) * r, 46 + rnd() * 30, Math.sin(a) * r);
    c.rotation.y = -a + Math.PI / 2;
    group.add(c);
  }
  group.position.set(W / 2, 0, H / 2);
  return mergeStatic(group);
}
/** Chuva: riscos que caem ao redor da câmera (não chove dentro dos prédios). */
function buildRain(roof) {
  const N = 1500;
  const pos = new Float32Array(N * 6);
  const d = new Float32Array(N * 4);       // x, y, z (x e z em [-1, 1], relativos ao alvo da câmera), velocidade
  const rnd = lcg(4242);
  for (let i = 0; i < N; i++) {
    d[i * 4] = rnd() * 2 - 1; d[i * 4 + 1] = rnd() * 26; d[i * 4 + 2] = rnd() * 2 - 1; d[i * 4 + 3] = 20 + rnd() * 9;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const m = new THREE.LineBasicMaterial({ color: 0xd7e6f5, transparent: true, opacity: 0, depthWrite: false, fog: false });
  const lines = new THREE.LineSegments(geo, m);
  lines.frustumCulled = false; lines.visible = false; lines.renderOrder = 6;
  return { lines, pos, d, N, roof, h: 26 };
}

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
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.0;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xd6ecff);
    this.scene.fog = new THREE.Fog(0xd6ecff, 150, 430);

    // Reflexos e luz ambiente suave (ambiente interno neutro)
    const pmrem = new THREE.PMREMGenerator(renderer);
    this.envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTex;
    this.scene.environmentIntensity = 0.36;
    this.envBoost = 1;        // compensa a luz ambiente quando os reflexos são desligados
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(38, 1, 0.5, 700);

    this.hemi = new THREE.HemisphereLight(0xffffff, 0xa09c8c, 1.05);
    this.scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xfff1d6, 2.6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -46; sc.right = 46; sc.top = 46; sc.bottom = -46; sc.near = 1; sc.far = 260;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.04;
    this._shadowExt = 46;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    const sky = buildSky();
    this.skyMat = sky.mat; this.stars = sky.stars;
    this.sky = sky.group;
    this.scene.add(this.sky);
    this.clouds = buildClouds();
    this.scene.add(this.clouds);
    this.cloudMat = null;
    this.clouds.traverse((o) => { if (o.isMesh) this.cloudMat = o.material; });

    // Clima: 'sun' | 'cloud' | 'rain' (os valores de nebulosidade e chuva são misturados aos poucos)
    this.weather = 'sun'; this.overcast = 0; this.wet = 0;
    const roof = new Uint8Array(W * H);
    for (const lot of LOTS) {
      if (!lot.shell) continue;
      for (let z = lot.shell.z0; z <= lot.shell.z1; z++) for (let x = lot.shell.x0; x <= lot.shell.x1; x++) roof[x + z * W] = 1;
    }
    this.rain = buildRain(roof);
    this.scene.add(this.rain.lines);

    this.sunDir = new THREE.Vector3(0.4, 0.8, 0.3).normalize();
    this.hour = 12;
    this.night = 0;           // 0 = dia, 1 = noite
    this.skyColor = new THREE.Color(0xd6ecff);
    this.setHour(12);

    this.rig = new CameraRig(this);
    // Qualidade adaptativa: se os quadros ficarem lentos, reduz reflexos, sombras e resolução.
    // "?q=N" força um nível fixo (0 = completo … 5 = mínimo); "?adaptive=1" liga mesmo em testes.
    const params = new URLSearchParams(location.search);
    const forced = params.has('q') ? Math.max(0, Math.min(5, Number(params.get('q')) || 0)) : -1;
    this.adaptive = forced < 0 && (params.has('adaptive') || !navigator.webdriver);
    this.q = 0; this._last = 0; this._acc = 0; this._cnt = 0; this._warm = 12; this._long = 0;
    for (let n = 1; this.q < forced && n <= 5; n++) this._setQuality(n);
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  /** Aplica um nível de qualidade. Devolve false se o nível não muda nada. */
  _setQuality(n) {
    if (n === 1) {
      if (this.renderer.getPixelRatio() <= 1) return false;
      this.renderer.setPixelRatio(1); this.resize();
    } else if (n === 2) {
      this.scene.environment = null; this.envBoost = 1.28; this.setHour(this.hour);
    } else if (n === 3) {
      this.sun.shadow.mapSize.set(1024, 1024);
      if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
    } else if (n === 4) {
      this.sun.castShadow = false;
    } else if (n === 5) {
      this.renderer.setPixelRatio(0.75); this.resize();
    } else return false;
    this.q = n;
    return true;
  }

  _adapt() {
    const now = performance.now();
    const dt = now - this._last;
    this._last = now;
    if (dt <= 0) return;
    if (this._warm > 0) { this._warm--; return; }                 // primeiros quadros: compilação de shaders
    if (dt > 1000) {
      // Pausa longa (troca de aba) ou máquina muito lenta: só conta se persistir
      if (++this._long < 3) { this._acc = 0; this._cnt = 0; return; }
    } else this._long = 0;
    this._acc += dt; this._cnt++;
    if (this._cnt < 3 || (this._cnt < 45 && this._acc < 1600)) return;
    const avg = this._acc / this._cnt;
    this._acc = 0; this._cnt = 0;
    if (avg < 30) return;                                         // ~33 fps ou mais: mantém
    let steps = avg > 90 ? 2 : 1;                                 // muito lento: desce dois níveis
    for (let n = this.q + 1; steps > 0 && n <= 5; n++) {
      if (this._setQuality(n)) { steps--; this._warm = 6; }
    }
    if (this.q >= 5) this.adaptive = false;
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

  setWeather(kind) { this.weather = kind; }

  _updateRain(dt) {
    const r = this.rain;
    if (this.wet < 0.02) { r.lines.visible = false; return; }
    r.lines.visible = true;
    const t = this.rig.target, R = clamp(this.rig.dist * 0.85, 30, 120);
    const len = 0.55 + this.rig.dist * 0.012, sl = len * 0.12;
    const d = r.d, pos = r.pos, roof = r.roof;
    for (let i = 0, j = 0; i < r.N; i++, j += 4) {
      let y = d[j + 1] - d[j + 3] * dt;
      if (y < 0) { y = r.h * (0.55 + Math.random() * 0.45); d[j] = Math.random() * 2 - 1; d[j + 2] = Math.random() * 2 - 1; }
      d[j + 1] = y;
      const x = t.x + d[j] * R, z = t.z + d[j + 2] * R;
      const cx = Math.floor(x), cz = Math.floor(z), k = i * 6;
      if (cx < 0 || cz < 0 || cx >= W || cz >= H || roof[cx + cz * W]) {
        pos[k] = pos[k + 3] = x; pos[k + 2] = pos[k + 5] = z;
        pos[k + 1] = pos[k + 4] = -60;        // dentro de um prédio: o risco some
      } else {
        pos[k] = x; pos[k + 1] = y; pos[k + 2] = z;
        pos[k + 3] = x + sl; pos[k + 4] = y + len; pos[k + 5] = z;
      }
    }
    r.lines.geometry.attributes.position.needsUpdate = true;
    r.lines.material.opacity = this.wet * 0.5;
    const day = 1 - this.night;
    r.lines.material.color.setRGB(0.12 + 0.72 * day, 0.16 + 0.74 * day, 0.23 + 0.72 * day);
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
    const u = this.skyMat.uniforms;
    lerpColor(u.horizon.value, a.sky, b.sky, t);
    lerpColor(u.top.value, a.top, b.top, t);
    lerpColor(u.sunCol.value, a.sun, b.sun, t);
    this.scene.environmentIntensity = a.env + (b.env - a.env) * t;
    lerpColor(this.sun.color, a.sun, b.sun, t);
    this.sun.intensity = a.si + (b.si - a.si) * t;
    lerpColor(this.hemi.color, a.hs, b.hs, t);
    lerpColor(this.hemi.groundColor, a.hg, b.hg, t);
    this.hemi.intensity = (a.hi + (b.hi - a.hi) * t) * this.envBoost;
    const el = THREE.MathUtils.degToRad(a.el + (b.el - a.el) * t);
    const az = THREE.MathUtils.degToRad(a.az + (b.az - a.az) * t);
    this.sunDir.set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)).normalize();
    this.night = this.hour < 5.5 || this.hour > 20.5 ? 1 : this.hour < 7 ? (7 - this.hour) / 1.5 : this.hour > 18.5 ? (this.hour - 18.5) / 2 : 0;
    u.sunDir.value.copy(this.sunDir);
    u.glow.value = 1 - this.night * 0.35;
    this.stars.material.opacity = this.night * 0.9;
    this.stars.visible = this.night > 0.02;
    this.clouds.visible = this.night < 0.9;
    // Clima: céu acinzentado, menos sol, neblina mais próxima e nuvens escuras
    const oc = this.overcast, wet = this.wet;
    if (this.cloudMat) this.cloudMat.color.setRGB(1 - 0.42 * oc, 1 - 0.4 * oc, 1 - 0.36 * oc);
    this.scene.fog.near = 150 - 70 * wet;
    this.scene.fog.far = 430 - 210 * wet;
    if (oc > 0.002 || wet > 0.002) {
      _c1.setHex(0xb4c0cc).lerp(_c2.setHex(0x161c2a), this.night);
      const k = Math.min(0.88, oc * 0.55 + wet * 0.3);
      this.skyColor.lerp(_c1, k);
      this.scene.background.copy(this.skyColor);
      this.scene.fog.color.copy(this.skyColor);
      u.horizon.value.lerp(_c1, k);
      u.top.value.lerp(_c1, k * 0.92);
      this.sun.color.lerp(_c2.setHex(0xdfe6ee), 0.5 * oc);
      this.sun.intensity *= 1 - 0.5 * oc - 0.2 * wet;
      this.hemi.intensity *= 1 - 0.14 * oc - 0.12 * wet;
      this.scene.environmentIntensity *= 1 - 0.3 * oc;
      u.glow.value *= 1 - 0.85 * oc;
      this.stars.material.opacity *= 1 - oc;
      this.stars.visible = this.stars.material.opacity > 0.02;
    }
  }

  update(dt) {
    const to = this.weather === 'rain' ? 1 : this.weather === 'cloud' ? 0.6 : 0;
    const tr = this.weather === 'rain' ? 1 : 0;
    if (Math.abs(to - this.overcast) > 0.0005 || Math.abs(tr - this.wet) > 0.0005) {
      const k = 1 - Math.exp(-dt * 0.8);
      this.overcast += (to - this.overcast) * k;
      this.wet += (tr - this.wet) * k;
      this.setHour(this.hour);
    }
    this._updateRain(dt);
    this.rig.update(dt);
    const t = this.rig.target;
    // Sombra: o volume acompanha a câmera e cresce com o zoom; o alvo é encaixado na grade de
    // texels da luz para a sombra não tremer quando a câmera se move.
    const ext = clamp(this.rig.dist * 0.8, 46, 150);
    const sc = this.sun.shadow.camera;
    if (Math.abs(ext - this._shadowExt) > 0.5) {
      this._shadowExt = ext;
      sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext;
      sc.far = 120 + ext * 1.6;
      sc.updateProjectionMatrix();
    }
    const texel = (2 * ext) / this.sun.shadow.mapSize.x;
    _lz.copy(this.sunDir);
    _lx.crossVectors(_up, _lz).normalize();
    _ly.crossVectors(_lz, _lx);
    const a = t.dot(_lx), b = t.dot(_ly);
    const da = Math.round(a / texel) * texel - a, db = Math.round(b / texel) * texel - b;
    const tx = t.x + _lx.x * da + _ly.x * db, ty = _lx.y * da + _ly.y * db, tz = t.z + _lx.z * da + _ly.z * db;
    this.sun.target.position.set(tx, ty, tz);
    this.sun.position.set(tx + this.sunDir.x * 110, ty + this.sunDir.y * 110, tz + this.sunDir.z * 110);
    this.sky.position.copy(this.camera.position);
    this.clouds.rotation.y += dt * 0.0035;
  }

  render() {
    this.renderer.render(this.scene, this.camera);
    if (this.adaptive) this._adapt();
  }
}

const _v = new THREE.Vector3();
const _lx = new THREE.Vector3(), _ly = new THREE.Vector3(), _lz = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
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
    this.orbitCenter = new THREE.Vector3(PREVIEW_SPOT.x, 0, PREVIEW_SPOT.z);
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
    this.goalDist = clamp(this.goalDist * factor, 7, 150);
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
