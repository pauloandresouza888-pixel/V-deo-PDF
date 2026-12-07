// Renderizador, luzes, céu (dia/noite, nuvens procedurais), clima, ambiente dinâmico e câmera orbital.

import * as THREE from 'three';
import { clamp, angleDiff, store, isMobile } from '../util.js';
import { W, H, PREVIEW_SPOT, LOTS, K } from '/shared/world.js';
import { fx, roofTexture, setDetail } from './shading.js';
import { PostFX } from './post.js';

// Tons do céu e da luz ao longo do dia (sky = horizonte, top = zênite, env = luz ambiente por reflexo,
// cl/cd = nuvens iluminadas/escuras)
const KEYS = [
  { h: 0, sky: 0x16244a, top: 0x050a1c, sun: 0x8fa8e8, si: 0.55, hs: 0x7f95d6, hg: 0x39415c, hi: 0.8, env: 0.07, el: 55, az: 200, cl: 0x2c3554, cd: 0x0e1322 },
  { h: 5, sky: 0x22305c, top: 0x0a1230, sun: 0x8fa8e8, si: 0.55, hs: 0x8499d6, hg: 0x3b435c, hi: 0.8, env: 0.07, el: 50, az: 200, cl: 0x2c3554, cd: 0x0e1322 },
  { h: 6.5, sky: 0xffc08f, top: 0x6f9fe0, sun: 0xffc08a, si: 1.5, hs: 0xffe2c8, hg: 0x8a8478, hi: 0.9, env: 0.2, el: 20, az: 100, cl: 0xffc7a0, cd: 0x6b5a72 },
  { h: 8, sky: 0xcfe6ff, top: 0x4a9be8, sun: 0xfff0d0, si: 2.5, hs: 0xeef6ff, hg: 0x9a9688, hi: 1.0, env: 0.32, el: 36, az: 120, cl: 0xffffff, cd: 0xa3b3ca },
  { h: 12, sky: 0xd6ecff, top: 0x3f8fe0, sun: 0xffffff, si: 2.8, hs: 0xf2f8ff, hg: 0xa09c8c, hi: 1.05, env: 0.36, el: 62, az: 180, cl: 0xffffff, cd: 0xa9b8cc },
  { h: 16.5, sky: 0xd2e8ff, top: 0x4a9be8, sun: 0xfff0d0, si: 2.5, hs: 0xeef6ff, hg: 0x9a9688, hi: 1.0, env: 0.32, el: 38, az: 240, cl: 0xfff5e4, cd: 0xa3b0c4 },
  { h: 18.5, sky: 0xffa878, top: 0x6a78c0, sun: 0xffb070, si: 1.6, hs: 0xffd8bc, hg: 0x8a8078, hi: 0.9, env: 0.2, el: 18, az: 265, cl: 0xffb48a, cd: 0x6a5878 },
  { h: 20, sky: 0x34406e, top: 0x0d1433, sun: 0x8fa8e8, si: 0.6, hs: 0x8499d6, hg: 0x3b435c, hi: 0.8, env: 0.09, el: 40, az: 270, cl: 0x4a4a70, cd: 0x1c2038 },
  { h: 22, sky: 0x16244a, top: 0x050a1c, sun: 0x8fa8e8, si: 0.55, hs: 0x7f95d6, hg: 0x39415c, hi: 0.8, env: 0.07, el: 55, az: 280, cl: 0x2c3554, cd: 0x0e1322 },
  { h: 24, sky: 0x16244a, top: 0x050a1c, sun: 0x8fa8e8, si: 0.55, hs: 0x7f95d6, hg: 0x39415c, hi: 0.8, env: 0.07, el: 55, az: 290, cl: 0x2c3554, cd: 0x0e1322 },
];

function lcg(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

/** Cúpula do céu: gradiente atmosférico, sol/lua, estrelas e nuvens procedurais. */
function buildSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      top: { value: new THREE.Color(0x3f8fe0) }, horizon: { value: new THREE.Color(0xd6ecff) },
      ground: { value: new THREE.Color(0x6f8f5a) },
      sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color(0xffffff) }, glow: { value: 1 },
      cloudLit: { value: new THREE.Color(0xffffff) }, cloudDark: { value: new THREE.Color(0xa9b8cc) },
      cover: { value: 0 }, night: { value: 0 }, time: { value: 0 },
    },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */`
      uniform vec3 top; uniform vec3 horizon; uniform vec3 ground; uniform vec3 sunDir; uniform vec3 sunCol;
      uniform vec3 cloudLit; uniform vec3 cloudDark;
      uniform float glow; uniform float cover; uniform float night; uniform float time;
      varying vec3 vDir;
      float hash( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
      float noise( vec2 p ) {
        vec2 i = floor( p ), f = fract( p );
        f = f * f * ( 3.0 - 2.0 * f );
        return mix( mix( hash( i ), hash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( hash( i + vec2( 0.0, 1.0 ) ), hash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
      }
      float fbm( vec2 p ) {
        float a = 0.5, s = 0.0;
        for ( int i = 0; i < 5; i ++ ) { s += a * noise( p ); p = p * 2.03 + vec2( 17.1, 9.2 ); a *= 0.5; }
        return s;
      }
      void main() {
        vec3 d = normalize( vDir );
        float h = clamp( d.y * 1.5 + 0.06, 0.0, 1.0 );
        vec3 col = mix( horizon, top, pow( h, 0.62 ) );
        float s = max( dot( d, sunDir ), 0.0 );
        col += sunCol * ( pow( s, 8.0 ) * 0.10 + pow( s, 64.0 ) * 0.22 ) * glow;
        if ( d.y > -0.02 ) {
          // estrelas
          vec3 sp = d * 170.0;
          float sh = fract( sin( dot( floor( sp ), vec3( 12.9898, 78.233, 37.719 ) ) ) * 43758.5453 );
          float star = step( 0.9975, sh ) * smoothstep( 0.34, 0.04, length( fract( sp ) - 0.5 ) ) * smoothstep( 0.02, 0.3, d.y ) * night;
          // nuvens projetadas num plano alto
          vec2 uv = d.xz / ( max( d.y, 0.0 ) + 0.14 ) * 0.85 + vec2( time * 0.006, time * 0.0025 );
          float c = fbm( uv * 1.25 );
          float thr = mix( 0.56, 0.16, cover );
          float dens = smoothstep( thr, thr + 0.32, c );
          float fade = smoothstep( -0.02, 0.12, d.y );
          float lit = clamp( 0.6 + ( c - fbm( ( uv + normalize( sunDir.xz + 1e-4 ) * 0.11 ) * 1.25 ) ) * 3.0, 0.0, 1.0 );
          vec3 cc = mix( cloudDark, cloudLit, lit );
          cc += sunCol * pow( s, 10.0 ) * 0.3 * glow * ( 1.0 - dens * 0.6 );
          col += vec3( star ) * ( 0.55 + 0.45 * sin( time * 1.7 + sh * 300.0 ) ) * ( 1.0 - dens * fade );
          col = mix( col, cc, dens * fade );
          col += sunCol * smoothstep( 0.9993, 0.9996, s ) * 2.4 * glow * ( 1.0 - dens * fade );
        }
        col = mix( col, ground, smoothstep( 0.0, -0.05, d.y ) );
        gl_FragColor = vec4( col, 1.0 );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(560, 32, 18), mat);
  dome.renderOrder = 900;          // desenhado depois do cenário: só os pixels de céu visíveis são sombreados
  dome.frustumCulled = false;
  return { dome, mat };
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

const LAMPS = 6, LAMP_POWER = 30, LAMP_DIST = 15;
const _c1 = new THREE.Color(), _c2 = new THREE.Color();
function lerpColor(out, a, b, t) {
  _c1.setHex(a); _c2.setHex(b);
  return out.copy(_c1).lerp(_c2, t);
}
const GFX_LEVELS = { high: 0, medium: 2, low: 4 };
const avgOf = (s) => s._acc / Math.max(1, s._cnt);

export class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    // Celular: antialias desligado — consome muita memória de framebuffer e derruba o contexto WebGL em GPUs mobile.
    const mobile = isMobile();
    this.mobile = mobile;
    const renderer = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !mobile, powerPreference: mobile ? 'default' : 'high-performance' });
    renderer.setPixelRatio(mobile ? 1 : Math.min(window.devicePixelRatio || 1, 2));

    // Identificação da GPU: sem aceleração (SwiftShader, llvmpipe…) o jogo começa no nível mínimo,
    // porque um único quadro completo pode levar segundos e derrubar a aba.
    this.gpuName = ''; this.software = false;
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      this.gpuName = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '');
      this.software = /swiftshader|llvmpipe|softpipe|lavapipe|software|basic render/i.test(this.gpuName);
    } catch (e) { /* sem informação da GPU: segue com a heurística de desempenho */ }

    // Perda de contexto (GPU reiniciada, memória gráfica esgotada, aba descartada): pausa e tenta retomar.
    this.lost = false; this.onLost = null; this.onRestored = null;
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; if (this.onLost) this.onLost(); });
    canvas.addEventListener('webglcontextrestored', () => this._restore());
    // Trocar de aba não conta como quadro lento
    document.addEventListener('visibilitychange', () => { this._last = 0; this._acc = 0; this._cnt = 0; });
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xd6ecff);
    this.scene.fog = new THREE.Fog(0xd6ecff, 150, 430);

    // Ambiente dinâmico: o mapa de reflexos é regerado a partir do próprio céu ao longo do dia
    this.pmrem = mobile ? null : new THREE.PMREMGenerator(renderer);   // celular: sem mapa de ambiente (não usado em q>=4)
    this.envScene = new THREE.Scene();
    this._envRT = null; this._envAt = -1e9; this._envKey = '';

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
    this.skyMat = sky.mat;
    // O mar reflete o próprio céu e o sol (as mesmas cores do céu, sem uniforms extras para atualizar)
    fx.uSkyTop.value = sky.mat.uniforms.top.value;
    fx.uSkyHor.value = sky.mat.uniforms.horizon.value;
    fx.uSunCol.value = this.sun.color;
    this.sky = sky.dome;
    this.scene.add(this.sky);
    const envDome = new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), this.skyMat);
    envDome.frustumCulled = false;
    this.envScene.add(envDome);

    // Postes de luz: algumas luzes reais acompanham os postes mais próximos da câmera
    this.lamps = [];
    for (let i = 0; i < LAMPS; i++) {
      const l = new THREE.PointLight(0xffd29a, 0, LAMP_DIST, 2);
      this.scene.add(l);
      this.lamps.push(l);
    }
    this.lampSpots = []; this.lampT = 0; this.lampsOn = true;

    // Clima: 'sun' | 'cloud' | 'rain' (os valores de nebulosidade e chuva são misturados aos poucos)
    this.weather = 'sun'; this.overcast = 0; this.wet = 0;
    const roof = new Uint8Array(W * H);
    for (const lot of LOTS) {
      if (!lot.shell) continue;
      for (let z = lot.shell.z0; z <= lot.shell.z1; z++) for (let x = lot.shell.x0; x <= lot.shell.x1; x++) roof[x + z * W] = 1;
    }
    fx.uRoof.value = roofTexture(W, H, LOTS);
    fx.uWorld.value.set(W, H);
    this.rain = buildRain(roof);
    this.scene.add(this.rain.lines);

    this.sunDir = new THREE.Vector3(0.4, 0.8, 0.3).normalize();
    fx.uSunDir.value = this.sunDir;
    // Opções gráficas granulares (sombras, pós, nuvens, detalhe de sombra) vindas das configurações.
    // Definidas antes da primeira chamada de setHour(), que consulta gfx.clouds.
    this.gfx = { shadows: true, post: true, clouds: true, shadowDetail: true };
    this.hour = 12;
    this.night = 0;           // 0 = dia, 1 = noite
    this.skyColor = new THREE.Color(0xd6ecff);
    this.envBoost = 1;
    this.time = 0;
    this.setHour(12);

    this.post = new PostFX(renderer, this.scene, this.camera);
    // Pós-processamento desligado no celular: os targets de render (sceneRT com depth, bloom)
    // consomem memória de framebuffer que derruba o contexto WebGL em GPUs mobile.
    this.noPost = mobile || !(renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float'));
    this.rig = new CameraRig(this);
    // Qualidade: "auto" começa num nível intermediário, sobe se os quadros forem rápidos e desce se
    // ficarem lentos. "bv_gfx" (localStorage) ou "?q=N" na URL fixam um nível (0 = completo … 5 = mínimo).
    this.q = 0; this._last = 0; this._acc = 0; this._cnt = 0; this._warm = 12; this._best = 0; this._trial = null;
    this.auto = true; this.adaptive = false;
    this.setPref(store.get('bv_gfx', 'auto'));
    window.addEventListener('resize', () => this.resize());
  }

  /** Nível inicial do modo automático: mínimo sem aceleração, médio em aparelhos modestos. */
  _startTier() {
    if (this.software) return 5;
    const cores = navigator.hardwareConcurrency || 4, mem = navigator.deviceMemory || 8;
    const mobile = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 900;
    return cores <= 2 || mem <= 2 || mobile ? 3 : 2;
  }

  /** Define a preferência de gráficos ('auto' | 'high' | 'medium' | 'low') e reinicia a adaptação. */
  setPref(pref) {
    const params = new URLSearchParams(location.search);
    const forced = params.has('q') ? clamp(Math.round(Number(params.get('q')) || 0), 0, 5) : (pref in GFX_LEVELS ? GFX_LEVELS[pref] : -1);
    this.auto = forced < 0;
    this.adaptive = this.auto && (params.has('adaptive') || !navigator.webdriver);
    this._best = 0; this._trial = null;
    this.applyQuality(forced < 0 ? this._startTier() : forced);
  }

  /** Troca a preferência de gráficos a partir da interface (o "?q=" da URL é descartado). */
  setGfx(pref) {
    store.set('bv_gfx', pref);
    const params = new URLSearchParams(location.search);
    if (params.has('q')) {
      params.delete('q');
      history.replaceState(null, '', location.pathname + (params.toString() ? '?' + params.toString() : ''));
    }
    this.setPref(pref);
  }

  /** Aplica um nível de qualidade (0 = completo … 5 = mínimo). */
  applyQuality(n) {
    this.q = clamp(n, 0, 5);
    const r = this.renderer;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    // Celular: pixelRatio baixo economiza memória de framebuffer — o iPhone (DPR 3) estoura
    // a GPU com DPR 1+ em cenas pesadas. Em qualidade >=4 (mobile) usamos 0.75; em 5, 0.5.
    const pr = this.mobile
      ? (this.q >= 5 ? 0.5 : this.q >= 4 ? 0.75 : 1)
      : (this.q >= 5 ? (this.software ? 0.5 : 0.75) : this.q >= 1 ? Math.min(dpr, 1) : dpr);
    r.setPixelRatio(pr);
    this.post.setLevel(this.noPost ? 4 : this.q);
    const size = this.q < 3 ? 2048 : 1024;
    if (this.sun.shadow.mapSize.x !== size) {
      this.sun.shadow.mapSize.set(size, size);
      if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
    }
    this.sun.castShadow = this.q < 4 && !this.mobile && this.gfx.shadows;   // celular/sem sombras: economiza memória e fillrate
    setDetail(this.q < 4);
    this.lampsOn = this.q < 4;
    for (const l of this.lamps) { if (this.lampsOn) this.scene.add(l); else this.scene.remove(l); }   // sem luzes extras na qualidade baixa
    this.envBoost = this.q < 4 ? 1 : 1.28;
    if (this.q < 4) this._updateEnv(true);
    else this.scene.environment = null;
    this._applyGfxOpts();
    this.setHour(this.hour);
    this.resize();
    this._warm = 10; this._acc = 0; this._cnt = 0;
  }

  /** Aplica os toggles ópticos individuais (sombras, pós, nuvens, detalhe de sombra) sobre a qualidade base. */
  _applyGfxOpts() {
    // Sombras: além da qualidade, o usuário pode desligar manualmente.
    this.sun.castShadow = this.q < 4 && !this.mobile && this.gfx.shadows;
    // Detalhe de sombra: mapeamento maior só se a qualidade permitir e o toggle estiver ligado.
    const sd = this.gfx.shadowDetail ? (this.q < 3 ? 2048 : 1024) : 512;
    if (this.sun.shadow.mapSize.x !== sd) {
      this.sun.shadow.mapSize.set(sd, sd);
      if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
    }
    // Pós-processamento: desligado reduz fillrate (ideal para celulares mais leves).
    if (this.post) {
      const want = this.gfx.post && this.q < 4 && !this.noPost;
      if (this.post.enabled && !want) this.post.setLevel(4);
      else if (!this.post.enabled && want) this.post.setLevel(this.q);
    }
    // Nuvens: o valor de cobertura é atualizado por frame no update() (fx.uCloud),
    // respeitando o toggle gfx.clouds.
  }

  /** Atualiza os toggles ópticos vindos das configurações e reapplica a qualidade. */
  setGfxOpts(opts) {
    this.gfx = { ...this.gfx, ...opts };
    this.applyQuality(this.q);
  }

  /**
   * Ajuste automático: mede o tempo médio dos quadros e troca de nível. Sobe um nível de cada vez
   * enquanto os quadros forem rápidos e desce assim que ficarem lentos, sem voltar ao nível que
   * ficou pesado demais. Quadros de mais de 1,5 s derrubam o nível na hora.
   */
  _adapt() {
    const now = performance.now();
    const dt = now - this._last;
    this._last = now;
    if (dt <= 0) return;                                          // primeira medição ou volta de uma pausa
    if (this._warm > 0) { this._warm--; return; }                 // primeiros quadros: compilação de shaders
    const q = this.q;
    if (dt > 1500) {
      // Quadro absurdamente lento: desce dois níveis; se persistir, vai ao mínimo e para de ajustar
      this._slowN = (this._slowN || 0) + 1;
      this._trial = null;
      if (this._slowN >= 2 || q >= 4) { this._best = 5; this.adaptive = false; this.applyQuality(5); }
      else { this._best = Math.max(this._best, q + 1); this.applyQuality(Math.min(5, q + 2)); }
      return;
    }
    this._slowN = 0;
    this._acc += dt; this._cnt++;
    // Janela curta para decidir rápido quando está lento; janela longa para só subir com folga
    if (!((this._cnt >= 6 && this._acc >= 900) || this._cnt >= 40)) return;
    const avg = avgOf(this);
    this._acc = 0; this._cnt = 0;
    if (this._trial) {
      // Acabou de trocar de nível: confere se a troca teve efeito
      const t = this._trial; this._trial = null;
      if (t.dir < 0 && avg > 26) {                                // promoção que não se pagou: desfaz
        this._best = Math.max(this._best, q + 1);
        this.applyQuality(q + 1);
        return;
      }
      if (t.dir > 0 && avg > t.from * 0.9) {
        // Rebaixar não ajudou: o limite não é a carga gráfica (tela de 30 Hz, CPU…). Se o jogo já
        // estava rápido, volta ao nível anterior; se estava lento, fica no nível leve e para de ajustar.
        this.adaptive = false;
        if (avg < 45) this.applyQuality(t.q);
        return;
      }
    }
    if (avg > 30 && q < 5) {                                      // menos de ~33 fps: desce
      this._best = Math.max(this._best, q + 1);
      this._trial = { dir: 1, from: avg, q };
      this.applyQuality(Math.min(5, q + (avg > 70 ? 2 : 1)));
    } else if (avg < 19 && q > this._best) {                      // mais de ~50 fps: sobe um nível
      this._trial = { dir: -1, from: avg, q };
      this.applyQuality(q - 1);
    }
  }

  /** Recria os recursos de vídeo depois que o contexto WebGL é restaurado. */
  _restore() {
    this.lost = false;
    try {
      const m = this.sun.shadow.map;
      if (m) { m.dispose(); this.sun.shadow.map = null; }
      if (this.post.enabled) { this.post._dispose(); this.post._alloc(); }
      this.applyQuality(this.q);
    } catch (e) { console.error(e); }
    if (this.onRestored) this.onRestored();
  }

  /** Regera o mapa de ambiente a partir do céu quando ele muda o bastante. */
  _updateEnv(force) {
    if (!this.pmrem) return;   // celular: sem PMREM
    const now = performance.now();
    if (!force && now - this._envAt < 2500) return;
    // A chave muda a cada décimo de hora no nível completo e a cada meia hora nos níveis mais leves
    const step = this.q === 0 ? 10 : 2;
    const key = Math.round(this.hour * step) / step + '|' + this.overcast.toFixed(1);
    if (!force && key === this._envKey) return;
    this._envAt = now; this._envKey = key;
    const rt = this.pmrem.fromScene(this.envScene, 0.03, 0.1, 100);
    this.scene.environment = rt.texture;
    if (this._envRT) this._envRT.dispose();
    this._envRT = rt;
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // Em telas em pé, abre o campo de visão para caber o bairro
    this.camera.fov = w < h ? 52 : 38;
    this.camera.updateProjectionMatrix();
    this.width = w; this.height = h;
    this.renderer.getDrawingBufferSize(_size);
    this.post.setSize(_size.x, _size.y);
  }

  setWeather(kind) { this.weather = kind; }

  /** Posições (x, y, z) das lâmpadas dos postes para as luzes reais. */
  setLamps(spots) { this.lampSpots = spots; this.lampT = 0; }

  _updateLamps(dt) {
    const spots = this.lampSpots, t = this.rig.target;
    this.lampT -= dt;
    if (this.lampT <= 0 && spots.length) {
      this.lampT = 0.25;
      for (const s of spots) s.d = (s.x - t.x) ** 2 + (s.z - t.z) ** 2;
      spots.sort((a, b) => a.d - b.d);
    }
    const on = this.lampsOn ? this.night : 0;
    for (let i = 0; i < LAMPS; i++) {
      const l = this.lamps[i], s = spots[i];
      if (!s || on <= 0.001) { l.intensity = 0; continue; }
      const d = Math.sqrt((s.x - t.x) ** 2 + (s.z - t.z) ** 2);
      l.position.set(s.x, s.y, s.z);
      l.intensity = LAMP_POWER * on * clamp((46 - d) / 14, 0, 1);
    }
  }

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
    lerpColor(u.cloudLit.value, a.cl, b.cl, t);
    lerpColor(u.cloudDark.value, a.cd, b.cd, t);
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
    u.night.value = this.night;
    u.cover.value = this.overcast;
    u.time.value = this.time;
    u.ground.value.setRGB(0.42, 0.5, 0.36).multiplyScalar(1 - this.night * 0.92);
    // Clima: céu acinzentado, menos sol, neblina mais próxima e nuvens escuras
    const oc = this.overcast, wet = this.wet;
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
      _c2.setHex(0x9aa3ad).lerp(_c1.setHex(0x20242e), this.night);
      u.cloudLit.value.lerp(_c2, oc * 0.75);
      _c2.setHex(0x5c646e).lerp(_c1.setHex(0x101319), this.night);
      u.cloudDark.value.lerp(_c2, oc * 0.75);
      this.sun.color.lerp(_c2.setHex(0xdfe6ee), 0.5 * oc);
      this.sun.intensity *= 1 - 0.5 * oc - 0.2 * wet;
      this.hemi.intensity *= 1 - 0.14 * oc - 0.12 * wet;
      this.scene.environmentIntensity *= 1 - 0.3 * oc;
      u.glow.value *= 1 - 0.85 * oc;
    }
    // Shaders de superfície: chuva, nuvens e luz interna
    fx.uWet.value = wet;
    fx.uCloud.value = this.gfx.clouds ? 0.36 * (1 - this.night) * (1 - 0.85 * oc) : 0;
    fx.uSunShare.value = 1 - this.night;
    fx.uFill.value.setRGB(1.0, 0.78, 0.52).multiplyScalar(0.38 * this.night);
    fx.uSunI.value = this.sun.intensity;
  }

  update(dt) {
    this.time += dt;
    fx.uTime.value = this.time;
    const to = this.weather === 'rain' ? 1 : this.weather === 'cloud' ? 0.6 : 0;
    const tr = this.weather === 'rain' ? 1 : 0;
    if (Math.abs(to - this.overcast) > 0.0005 || Math.abs(tr - this.wet) > 0.0005) {
      const k = 1 - Math.exp(-dt * 0.8);
      this.overcast += (to - this.overcast) * k;
      this.wet += (tr - this.wet) * k;
      this.setHour(this.hour);
    } else this.skyMat.uniforms.time.value = this.time;
    this._updateRain(dt);
    this._updateLamps(dt);
    if (this.q < 4) this._updateEnv(false);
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
    this.post.aoRadius = clamp(this.rig.dist * 0.04, 0.6, 2.6);
  }

  render() {
    if (this.lost) return;
    this.post.render(this.time);
    if (this.adaptive) this._adapt();
  }
}

const _size = new THREE.Vector2();
const _v = new THREE.Vector3();
const _lx = new THREE.Vector3(), _ly = new THREE.Vector3(), _lz = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _ray = new THREE.Raycaster();
const _ndc = new THREE.Vector2();

export class CameraRig {
  constructor(stage) {
    this.stage = stage;
    this.target = new THREE.Vector3(W / 2, 0, H / 2);
    this.yaw = 0; this.pitch = 0.6; this.dist = 11 * K;
    this.goalYaw = 0; this.goalPitch = 0.6; this.goalDist = 11 * K;
    this.follow = null;          // objeto com x,z (o jogador) ou null
    this.offsetYaw = 0;          // rotação manual orbitada pelo usuário (em torno do personagem)
    this.manualYaw = false;      // true quando o usuário orbitou a câmera manualmente
    this.mode = 'game';          // 'game' | 'orbit' (tela inicial)
    this.orbitCenter = new THREE.Vector3(PREVIEW_SPOT.x, 0, PREVIEW_SPOT.z);
    this.orbitOffset = { x: 0, z: 0 };
    this.orbitDist = 6.6 * K;
    this.orbitPitch = 0.3; this.orbitLook = 1.05 * K;   // enquadramento da tela inicial (varia com o tamanho da tela)
    this.orbitSwing = 0.42;                              // balanço lateral da câmera (rad)
    this.t = 0;
    this.lookHeight = 0.9 * K;
  }

  /** Define a câmera de jogo com uma transição suave (3ª pessoa livre). */
  setGame(x, z, { yaw = 0, pitch = 0.86, dist = 22, instant = false } = {}) {
    this.mode = 'game';
    this.goalYaw = yaw; this.goalPitch = pitch; this.goalDist = dist * K;
    this.offsetYaw = 0; this.manualYaw = false;
    if (instant) { this.yaw = yaw; this.pitch = pitch; this.dist = dist * K; this.target.set(x, 0, z); }
  }

  /** Reset da rotação orbitada: a câmera volta para trás do personagem. */
  resetYaw() { this.offsetYaw = 0; this.manualYaw = false; }

  setOrbit(x, z, offset = { x: 0, z: 0 }, instant = false) {
    this.mode = 'orbit';
    this.orbitCenter.set(x, 0, z);
    this.orbitOffset = offset;
    if (instant) {
      // Primeira vez: a câmera já começa enquadrando o personagem (sem viagem desde o centro do mapa)
      this.yaw = 0; this.pitch = this.orbitPitch; this.dist = this.orbitDist;
      this.goalYaw = 0; this.goalPitch = this.orbitPitch; this.goalDist = this.orbitDist;
      this.target.set(x + offset.x, 0, z - offset.z);
      this.lookHeight = this.orbitLook;
    }
  }

  update(dt) {
    this.t += dt;
    const cam = this.stage.camera;
    const k = 1 - Math.exp(-dt * 9);
    if (this.mode === 'orbit') {
      const yaw = Math.sin(this.t * 0.35) * this.orbitSwing;
      const pitch = this.orbitPitch, dist = this.orbitDist;
      this.yaw += angleDiff(this.yaw, yaw) * (1 - Math.exp(-dt * 3));
      this.pitch += (pitch - this.pitch) * (1 - Math.exp(-dt * 3));
      this.dist += (dist - this.dist) * (1 - Math.exp(-dt * 3));
      this.goalYaw = this.yaw; this.goalPitch = this.pitch; this.goalDist = this.dist;
      const right = this.orbitOffset.x, fwd = this.orbitOffset.z;
      _v.set(this.orbitCenter.x + Math.cos(this.yaw) * right - Math.sin(this.yaw) * fwd, 0, this.orbitCenter.z - Math.sin(this.yaw) * right - Math.cos(this.yaw) * fwd);
      this.target.lerp(_v, 1 - Math.exp(-dt * 5));
      this.lookHeight = this.orbitLook;
    } else {
      // Câmera orbital INZOI: o ângulo total da câmera é a direção do personagem
      // (gira junto quando ele vira) + o offset orbitado manualmente pelo usuário.
      if (this.follow && this.follow.yaw != null) {
        if (!this.manualYaw) this.offsetYaw += angleDiff(0, this.offsetYaw) * (1 - Math.exp(-dt * 3));
        this.goalYaw = this.follow.yaw + this.offsetYaw;
        _v.set(this.follow.x, 0, this.follow.z);
        this.target.lerp(_v, 1 - Math.exp(-dt * 6));
      }
      this.yaw += angleDiff(this.yaw, this.goalYaw) * k;
      this.pitch += (this.goalPitch - this.pitch) * k;
      this.dist += (this.goalDist - this.dist) * k;
      if (this.follow) {
        this.target.x = clamp(this.target.x, 2, W - 2);
        this.target.z = clamp(this.target.z, 2, H - 2);
      }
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
    // O giro orbita a câmera ao redor do personagem: o ângulo total é a direção
    // do personagem + o offset manual do usuário (câmera INZOI).
    this.offsetYaw += dyaw;
    this.manualYaw = true;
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
