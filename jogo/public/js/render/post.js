// Pós-processamento da imagem: oclusão de ambiente (calculada a partir da profundidade),
// bloom, tone mapping fílmico (ACES) e gradação de cor (vinheta, granulação, leve aberração
// cromática). Cada etapa pode ser desligada conforme o nível de qualidade.

import * as THREE from 'three';

const VERT = /* glsl */`
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }`;

const fsMat = (fragmentShader, uniforms) => new THREE.ShaderMaterial({
  vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false,
});

// ── Oclusão de ambiente: reconstroi posição e normal a partir da profundidade e amostra
// um disco em espiral ao redor de cada pixel (estimador de Alchemy).
const AO_FRAG = /* glsl */`
uniform sampler2D tDepth;
uniform vec2 uPx;          // 1 / resolução da cena
uniform vec2 uProj;        // 1 / P00, 1 / P11
uniform vec2 uProjScale;   // P00, P11
uniform float uNear;
uniform float uFar;
uniform float uRadius;
uniform float uIntensity;
varying vec2 vUv;
float viewDist( float d ) { return uNear * uFar / ( uFar - d * ( uFar - uNear ) ); }
vec3 vpos( vec2 uv ) {
  float z = viewDist( texture2D( tDepth, uv ).x );
  return vec3( ( uv * 2.0 - 1.0 ) * uProj * z, -z );
}
float ign( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( 0.06711056, 0.00583715 ) ) ) ); }
void main() {
  float d0 = texture2D( tDepth, vUv ).x;
  if ( d0 >= 0.99999 ) { gl_FragColor = vec4( 1.0, uFar, 0.0, 1.0 ); return; }
  vec3 p = vpos( vUv );
  vec3 pr = vpos( vUv + vec2( uPx.x, 0.0 ) ), pl = vpos( vUv - vec2( uPx.x, 0.0 ) );
  vec3 pu = vpos( vUv + vec2( 0.0, uPx.y ) ), pd = vpos( vUv - vec2( 0.0, uPx.y ) );
  vec3 dx = abs( pr.z - p.z ) < abs( p.z - pl.z ) ? pr - p : p - pl;
  vec3 dy = abs( pu.z - p.z ) < abs( p.z - pd.z ) ? pu - p : p - pd;
  vec3 n = normalize( cross( dx, dy ) );
  float dist = max( -p.z, 0.1 );
  float rad = clamp( uRadius * uProjScale.y * 0.5 / dist, 0.003, 0.14 );   // raio em uv (altura)
  float asp = uProjScale.x / uProjScale.y;
  float ang = ign( gl_FragCoord.xy ) * 6.2831853;
  float bias = 0.02 + 0.0015 * dist;
  float sum = 0.0;
  for ( int i = 0; i < 10; i ++ ) {
    float t = ( float( i ) + 0.5 ) / 10.0;
    float a = ang + t * 16.4;
    vec2 o = vec2( cos( a ) * asp, sin( a ) ) * rad * sqrt( t );
    vec3 v = vpos( vUv + o ) - p;
    float d2 = dot( v, v );
    sum += max( dot( v, n ) - bias, 0.0 ) / ( d2 + 0.0015 ) * max( 1.0 - d2 / ( uRadius * uRadius ), 0.0 );
  }
  float ao = clamp( 1.0 - uIntensity * uRadius * sum / 10.0, 0.0, 1.0 );
  gl_FragColor = vec4( ao, dist, 0.0, 1.0 );
}`;

// Desfoque separável que respeita a profundidade (não borra entre objetos diferentes).
const BLUR_FRAG = /* glsl */`
uniform sampler2D tAO;
uniform vec2 uDir;
varying vec2 vUv;
void main() {
  vec4 c = texture2D( tAO, vUv );
  float z = c.g, sum = c.r * 0.25, w = 0.25;
  for ( int i = 1; i <= 3; i ++ ) {
    float g = i == 1 ? 0.2 : ( i == 2 ? 0.12 : 0.05 );
    for ( int s = -1; s <= 1; s += 2 ) {
      vec4 t = texture2D( tAO, vUv + uDir * float( i * s ) );
      float wi = g * max( 0.0, 1.0 - abs( t.g - z ) / ( 0.04 * z + 0.05 ) );
      sum += t.r * wi; w += wi;
    }
  }
  gl_FragColor = vec4( sum / w, z, 0.0, 1.0 );
}`;

// Bloom: pré-filtro com limiar + cadeia de reduções e ampliações (filtro duplo de Kawase).
const DOWN_FRAG = /* glsl */`
uniform sampler2D tSrc;
uniform vec2 uPx;
uniform float uThr;
uniform float uKnee;
uniform float uFirst;
varying vec2 vUv;
vec3 tap( float x, float y ) { return texture2D( tSrc, vUv + vec2( x, y ) * uPx ).rgb; }
void main() {
  vec3 c = ( tap( 0.0, 0.0 ) * 4.0 + tap( -1.0, -1.0 ) + tap( 1.0, -1.0 ) + tap( -1.0, 1.0 ) + tap( 1.0, 1.0 ) ) * 0.125;
  if ( uFirst > 0.5 ) {
    c = min( c, vec3( 24.0 ) );
    float br = max( c.r, max( c.g, c.b ) );
    float soft = clamp( br - uThr + uKnee, 0.0, 2.0 * uKnee );
    soft = soft * soft / ( 4.0 * uKnee + 1e-4 );
    c *= max( soft, br - uThr ) / max( br, 1e-4 );
  }
  gl_FragColor = vec4( c, 1.0 );
}`;

const UP_FRAG = /* glsl */`
uniform sampler2D tSrc;
uniform sampler2D tAdd;
uniform vec2 uPx;
uniform float uSpread;
varying vec2 vUv;
vec3 tap( float x, float y ) { return texture2D( tSrc, vUv + vec2( x, y ) * uPx ).rgb; }
void main() {
  vec3 s = tap( -2.0, 0.0 ) + tap( 2.0, 0.0 ) + tap( 0.0, 2.0 ) + tap( 0.0, -2.0 )
         + ( tap( -1.0, 1.0 ) + tap( 1.0, 1.0 ) + tap( -1.0, -1.0 ) + tap( 1.0, -1.0 ) ) * 2.0;
  gl_FragColor = vec4( texture2D( tAdd, vUv ).rgb + s * ( uSpread / 12.0 ), 1.0 );
}`;

// Passo final: junta tudo, aplica o tone mapping e a gradação.
const FINAL_FRAG = /* glsl */`
uniform sampler2D tScene;
uniform sampler2D tBloom;
uniform sampler2D tAO;
uniform float uAO;
uniform float uBloom;
uniform float uTime;
uniform float uExposure;
uniform float uVignette;
uniform float uGrain;
uniform float uSat;
uniform float uContrast;
uniform float uCA;
varying vec2 vUv;
vec3 rrtOdt( vec3 v ) {
  vec3 a = v * ( v + 0.0245786 ) - 0.000090537;
  vec3 b = v * ( 0.983729 * v + 0.4329510 ) + 0.238081;
  return a / b;
}
vec3 aces( vec3 x ) {
  const mat3 inM = mat3( vec3( 0.59719, 0.07600, 0.02840 ), vec3( 0.35458, 0.90834, 0.13383 ), vec3( 0.04823, 0.01566, 0.83777 ) );
  const mat3 outM = mat3( vec3( 1.60475, -0.10208, -0.00327 ), vec3( -0.53108, 1.10813, -0.07276 ), vec3( -0.07367, -0.00605, 1.07602 ) );
  return clamp( outM * rrtOdt( inM * ( x / 0.6 ) ), 0.0, 1.0 );
}
float hash( vec2 p ) {
  p = fract( p * vec2( 123.34, 456.21 ) );
  p += dot( p, p + 45.32 );
  return fract( p.x * p.y );
}
void main() {
  vec2 d = vUv - 0.5;
  float ca = dot( d, d ) * uCA;
  vec3 c = vec3( texture2D( tScene, vUv + d * ca ).r, texture2D( tScene, vUv ).g, texture2D( tScene, vUv - d * ca ).b );
  // oclusão: mais suave nas áreas muito claras (luz direta/emissiva)
  float ao = texture2D( tAO, vUv ).r;
  ao = mix( ao, 1.0, clamp( dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ) * 0.28, 0.0, 0.45 ) );
  c *= mix( 1.0, ao, uAO );
  c += texture2D( tBloom, vUv ).rgb * uBloom;
  c = aces( c * uExposure );
  c = mix( c * 12.92, 1.055 * pow( max( c, 1e-5 ), vec3( 1.0 / 2.4 ) ) - 0.055, step( 0.0031308, c ) );
  // gradação: saturação, contraste e tons de sombra/luz
  float l = dot( c, vec3( 0.299, 0.587, 0.114 ) );
  c = mix( vec3( l ), c, uSat );
  c = ( c - 0.5 ) * uContrast + 0.5;
  c += vec3( -0.010, 0.002, 0.018 ) * ( 1.0 - smoothstep( 0.0, 0.45, l ) ) + vec3( 0.016, 0.006, -0.014 ) * smoothstep( 0.55, 1.0, l );
  c *= 1.0 - uVignette * smoothstep( 0.38, 0.98, length( d * vec2( 1.1, 1.0 ) ) * 1.25 );
  c += ( hash( gl_FragCoord.xy + fract( uTime ) * 91.7 ) - 0.5 ) * uGrain;
  gl_FragColor = vec4( clamp( c, 0.0, 1.0 ), 1.0 );
}`;

const BLOOM_LEVELS = 5;

export class PostFX {
  constructor(renderer, scene, camera) {
    this.renderer = renderer; this.scene = scene; this.camera = camera;
    this.enabled = true; this.useAO = true; this.useBloom = true; this.samples = 4;
    this.aoRadius = 0.7;
    this.w = 1; this.h = 1; this._w = 0; this._h = 0; this._samples = -1;
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    this.quad = new THREE.Mesh(tri, null);
    this.quad.frustumCulled = false;
    this.qscene = new THREE.Scene();
    this.qscene.add(this.quad);
    this.qcam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    this.aoMat = fsMat(AO_FRAG, {
      tDepth: { value: null }, uPx: { value: new THREE.Vector2() }, uProj: { value: new THREE.Vector2() },
      uProjScale: { value: new THREE.Vector2() }, uNear: { value: 0.5 }, uFar: { value: 700 },
      uRadius: { value: 0.7 }, uIntensity: { value: 1.7 },
    });
    this.blurMat = fsMat(BLUR_FRAG, { tAO: { value: null }, uDir: { value: new THREE.Vector2() } });
    this.downMat = fsMat(DOWN_FRAG, {
      tSrc: { value: null }, uPx: { value: new THREE.Vector2() }, uThr: { value: 1.0 }, uKnee: { value: 0.6 }, uFirst: { value: 0 },
    });
    this.upMat = fsMat(UP_FRAG, { tSrc: { value: null }, tAdd: { value: null }, uPx: { value: new THREE.Vector2() }, uSpread: { value: 0.9 } });
    this.finalMat = fsMat(FINAL_FRAG, {
      tScene: { value: null }, tBloom: { value: null }, tAO: { value: null },
      uAO: { value: 1 }, uBloom: { value: 0.07 }, uTime: { value: 0 }, uExposure: { value: 1 },
      uVignette: { value: 0.22 }, uGrain: { value: 0.028 }, uSat: { value: 1.12 }, uContrast: { value: 1.05 }, uCA: { value: 0.004 },
    });
    this.white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    this.white.needsUpdate = true;
    this.black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    this.black.needsUpdate = true;
    this.sceneRT = null; this.aoA = null; this.aoB = null; this.down = []; this.up = [];
  }

  /** Liga/desliga etapas conforme o nível de qualidade (0 = completo … 4 = sem pós-processamento). */
  setLevel(n) {
    const was = this.enabled;
    this.enabled = n < 4;
    this.useAO = n < 2;
    this.useBloom = n < 4;
    this.samples = n < 2 ? Math.min(4, this.renderer.capabilities.maxSamples || 0) : 0;
    if (!this.enabled) this._dispose();
    else if (!was || this.samples !== this._samples) this._alloc();
  }

  _dispose() {
    const dispose = (t) => { if (t) { if (t.depthTexture) t.depthTexture.dispose(); t.dispose(); } };
    dispose(this.sceneRT); dispose(this.aoA); dispose(this.aoB);
    for (const t of this.down) dispose(t);
    for (const t of this.up) dispose(t);
    this.sceneRT = this.aoA = this.aoB = null;
    this.down = []; this.up = [];
    this._w = 0; this._h = 0;
  }

  _alloc() {
    const w = this.w, h = this.h;
    this._dispose();
    this.sceneRT = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType, samples: this.samples, depthTexture: new THREE.DepthTexture(w, h),
    });
    const aw = Math.max(1, w >> 1), ah = Math.max(1, h >> 1);
    const small = { type: THREE.HalfFloatType, depthBuffer: false };
    this.aoA = new THREE.WebGLRenderTarget(aw, ah, small);
    this.aoB = new THREE.WebGLRenderTarget(aw, ah, small);
    for (let i = 0; i < BLOOM_LEVELS; i++) {
      const mw = Math.max(1, w >> (i + 1)), mh = Math.max(1, h >> (i + 1));
      this.down.push(new THREE.WebGLRenderTarget(mw, mh, small));
      if (i < BLOOM_LEVELS - 1) this.up.push(new THREE.WebGLRenderTarget(mw, mh, small));
    }
    this._w = w; this._h = h; this._samples = this.samples;
  }

  setSize(w, h) {
    this.w = Math.max(1, Math.floor(w)); this.h = Math.max(1, Math.floor(h));
    if (this.enabled && (this.w !== this._w || this.h !== this._h || this.samples !== this._samples)) this._alloc();
  }

  _pass(material, target) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.qscene, this.qcam);
  }

  render(time = 0) {
    const r = this.renderer;
    if (!this.enabled) { r.setRenderTarget(null); r.render(this.scene, this.camera); return; }
    if (!this.sceneRT) this._alloc();
    r.setRenderTarget(this.sceneRT);
    r.render(this.scene, this.camera);

    const cam = this.camera, pe = cam.projectionMatrix.elements;
    if (this.useAO) {
      const u = this.aoMat.uniforms;
      u.tDepth.value = this.sceneRT.depthTexture;
      u.uPx.value.set(1 / this.w, 1 / this.h);
      u.uProj.value.set(1 / pe[0], 1 / pe[5]);
      u.uProjScale.value.set(pe[0], pe[5]);
      u.uNear.value = cam.near; u.uFar.value = cam.far; u.uRadius.value = this.aoRadius;
      this._pass(this.aoMat, this.aoA);
      const b = this.blurMat.uniforms;
      b.tAO.value = this.aoA.texture; b.uDir.value.set(1 / this.aoA.width, 0);
      this._pass(this.blurMat, this.aoB);
      b.tAO.value = this.aoB.texture; b.uDir.value.set(0, 1 / this.aoA.height);
      this._pass(this.blurMat, this.aoA);
    }
    if (this.useBloom) {
      const d = this.downMat.uniforms;
      let src = this.sceneRT;
      for (let i = 0; i < BLOOM_LEVELS; i++) {
        d.tSrc.value = src.texture; d.uPx.value.set(1 / src.width, 1 / src.height); d.uFirst.value = i === 0 ? 1 : 0;
        this._pass(this.downMat, this.down[i]);
        src = this.down[i];
      }
      const up = this.upMat.uniforms;
      let low = this.down[BLOOM_LEVELS - 1];
      for (let i = BLOOM_LEVELS - 2; i >= 0; i--) {
        up.tSrc.value = low.texture; up.tAdd.value = this.down[i].texture; up.uPx.value.set(1 / low.width, 1 / low.height);
        this._pass(this.upMat, this.up[i]);
        low = this.up[i];
      }
    }
    const f = this.finalMat.uniforms;
    f.tScene.value = this.sceneRT.texture;
    f.tBloom.value = this.useBloom ? this.up[0].texture : this.black;
    f.tAO.value = this.useAO ? this.aoA.texture : this.white;
    f.uTime.value = time;
    this._pass(this.finalMat, null);
  }
}
