// Shaders de superfície: injeta nos materiais PBR (MeshStandardMaterial) detalhes procedurais
// em espaço de mundo — variação de cor/rugosidade, chuva (piso molhado, poças e ondulações),
// sombras de nuvens, luz de preenchimento dentro dos prédios à noite e balanço de folhagens.

import * as THREE from 'three';

/** Uniforms compartilhados por todos os materiais (os mesmos objetos são passados a cada shader). */
export const fx = {
  uTime: { value: 0 },
  uWet: { value: 0 },                 // 0 = seco … 1 = chovendo
  uFill: { value: new THREE.Color(0, 0, 0) },   // luz interna (à noite)
  uSunShare: { value: 1 },            // fração da luz direta que vem do sol
  uCloud: { value: 0.35 },            // intensidade das sombras de nuvens
  uRoof: { value: null },             // máscara de lugares cobertos (W × H)
  uWorld: { value: new THREE.Vector2(1, 1) },
  uShore: { value: null },              // distância à costa (0.5 = linha da praia), W × H
};

const VERT_PARS = /* glsl */`
uniform float uTime;
varying vec3 vFxW;
varying vec3 vFxO;
`;

const VERT_PROJECT = /* glsl */`
vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_BATCHING
  mvPosition = batchingMatrix * mvPosition;
#endif
#ifdef USE_INSTANCING
  mvPosition = instanceMatrix * mvPosition;
#endif
vFxO = mvPosition.xyz;
vec4 fxW = modelMatrix * mvPosition;
#ifdef FX_WIND
  {
    float fxH = max( fxW.y - 0.2, 0.0 );
    float fxP = fxW.x * 0.35 + fxW.z * 0.27;
    fxW.x += ( sin( uTime * 1.3 + fxP ) * 0.6 + sin( uTime * 2.7 + fxP * 2.3 ) * 0.25 ) * 0.03 * fxH;
    fxW.z += cos( uTime * 1.1 + fxP * 1.4 ) * 0.5 * 0.026 * fxH;
  }
#endif
vFxW = fxW.xyz;
mvPosition = viewMatrix * fxW;
gl_Position = projectionMatrix * mvPosition;
`;

const FRAG_PARS = /* glsl */`
uniform float uTime;
uniform float uWet;
uniform vec3 uFill;
uniform float uSunShare;
uniform float uCloud;
uniform sampler2D uRoof;
uniform vec2 uWorld;
varying vec3 vFxW;
varying vec3 vFxO;
float fxHash( vec2 p ) {
  p = fract( p * vec2( 123.34, 456.21 ) );
  p += dot( p, p + 45.32 );
  return fract( p.x * p.y );
}
float fxNoise( vec2 p ) {
  vec2 i = floor( p ), f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( fxHash( i ), fxHash( i + vec2( 1.0, 0.0 ) ), f.x ),
              mix( fxHash( i + vec2( 0.0, 1.0 ) ), fxHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
#ifdef FX_WATER
uniform sampler2D uShore;
#endif
#ifdef FX_GROUND
uniform sampler2D uMask;
// Ondulação de uma gota: devolve a inclinação (x, z) do anel no instante atual.
vec2 fxRipple( vec2 p, float t ) {
  vec2 c = floor( p ), f = fract( p ) - 0.5;
  float h = fxHash( c );
  float tt = fract( t * ( 0.7 + h * 0.5 ) + h * 7.0 );
  vec2 d = f - ( vec2( fxHash( c + 3.1 ), fxHash( c + 7.7 ) ) - 0.5 ) * 0.5;
  float r = length( d ) + 1e-4;
  float w = tt * 0.42;
  float ring = smoothstep( w - 0.07, w, r ) * smoothstep( w + 0.03, w, r ) * ( 1.0 - tt ) * ( 1.0 - tt );
  return d / r * ring * sin( ( r - w ) * 70.0 );
}
#endif
`;

// Depois de <normal_fragment_maps>: tudo o que mexe em cor, rugosidade e normal.
const FRAG_SURFACE = /* glsl */`
float fxIn = 0.0;                     // 1 = do lado de fora (sem teto em cima)
{
  vec3 fxN = inverseTransformDirection( normal, viewMatrix );
  fxIn = 1.0 - texture2D( uRoof, vFxW.xz / uWorld ).r;
  float fxWet = uWet * fxIn;
  float fxUp = smoothstep( 0.55, 0.92, fxN.y );
  #if !defined( FX_GROUND ) && !defined( FX_NODETAIL )
  {
    vec2 fp = vFxO.xz + vFxO.y * 0.61;
    float fxA = fxNoise( fp * 2.3 ) - 0.5, fxB = fxNoise( fp * 9.0 ) - 0.5;
    diffuseColor.rgb *= 1.0 + fxA * 0.10 + fxB * 0.07;
    roughnessFactor = clamp( roughnessFactor + fxB * 0.12, 0.04, 1.0 );
  }
  #endif
  #ifdef FX_WALL
  diffuseColor.rgb *= mix( 0.8, 1.0, smoothstep( 0.0, 0.8, vFxW.y ) );
  #endif
  #ifdef FX_GROUND
  {
    vec2 gp = vFxW.xz;
    vec3 mk = texture2D( uMask, vMapUv ).rgb;          // r = asfalto, g = grama, b = calçada/piso
    // detalhes finos somem com a distância (evita serrilhado e cintilação)
    float fine = 1.0;
    #ifndef FX_NODETAIL
    fine = 1.0 - smoothstep( 0.02, 0.07, max( fwidth( gp.x ), fwidth( gp.y ) ) );
    {
      float g1 = fxNoise( gp * 0.31 ), g2 = fxNoise( gp * 2.7 ), g3 = fxNoise( gp * 13.0 );
      // grama: manchas largas, variação fina e um leve brilho de vento
      diffuseColor.rgb *= 1.0 + ( ( g2 - 0.5 ) * 0.26 + ( g3 - 0.5 ) * 0.2 * fine ) * mk.g;
      diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 1.16, 1.05, 0.72 ), smoothstep( 0.6, 0.92, g1 ) * 0.5 * mk.g );
      diffuseColor.rgb *= 1.0 + 0.03 * sin( gp.x * 1.7 + gp.y * 1.1 + uTime * 1.6 ) * mk.g;
      // tom mais natural (menos saturado)
      float gl = dot( diffuseColor.rgb, vec3( 0.299, 0.587, 0.114 ) );
      diffuseColor.rgb = mix( diffuseColor.rgb, vec3( gl ) * vec3( 0.9, 1.0, 0.76 ), 0.3 * mk.g ) * ( 1.0 - 0.1 * mk.g );
      // asfalto: granulado
      diffuseColor.rgb *= 1.0 + ( ( g3 - 0.5 ) * 0.3 * fine + ( g2 - 0.5 ) * 0.12 ) * mk.r;
      diffuseColor.rgb *= 1.0 + ( g3 - 0.5 ) * 0.1 * fine * mk.b;
      // relevo fino (quebra o reflexo especular); a água preenche o relevo quando chove
      float e = 0.05;
      float hx = fxNoise( ( gp + vec2( e, 0.0 ) ) * 13.0 ) - g3, hz = fxNoise( ( gp + vec2( 0.0, e ) ) * 13.0 ) - g3;
      fxN = normalize( fxN + vec3( hx, 0.0, hz ) * ( 0.55 * mk.r + 0.3 * mk.b + 0.3 * mk.g ) * fine * ( 1.0 - 0.75 * fxWet ) );
    }
    #endif
    if ( fxWet > 0.01 ) {
      float pn = fxNoise( gp * 0.42 ) * 0.72 + fxNoise( gp * 1.9 ) * 0.28;
      float pud = smoothstep( 0.54, 0.66, pn ) * max( mk.r, mk.b * 0.6 ) * fxWet;
      float wetR = mix( mix( 0.4, 0.5, mk.b ), 0.86, mk.g );
      diffuseColor.rgb *= mix( 1.0, 0.5, pud );
      roughnessFactor = mix( roughnessFactor, mix( wetR, 0.06, pud ), fxWet );
      fxN = normalize( mix( fxN, vec3( 0.0, 1.0, 0.0 ), pud * 0.97 ) );
      vec2 rp = gp * 1.7;
      vec2 rip = fxRipple( rp, uTime ) + fxRipple( rp * 1.37 + 7.3, uTime * 1.13 + 0.4 );
      fxN = normalize( fxN + vec3( rip.x, 0.0, rip.y ) * 0.3 * pud * fine );
    }
    normal = normalize( ( viewMatrix * vec4( fxN, 0.0 ) ).xyz );
  }
  #endif
  #ifdef FX_WATER
  {
    vec2 wp = vFxW.xz;
    float sd = ( texture2D( uShore, wp / uWorld ).r - 0.5 ) * 16.0;        // + terra, − mar
    float deep = smoothstep( 0.0, 7.5, -sd );
    diffuseColor.rgb = mix( vec3( 0.10, 0.62, 0.62 ), vec3( 0.015, 0.17, 0.36 ), deep );
    // ondulação: soma de ruídos que se deslocam
    vec2 q = wp * 0.33;
    float n1 = fxNoise( q + vec2( uTime * 0.21, uTime * 0.12 ) );
    float n2 = fxNoise( q * 2.3 - vec2( uTime * 0.16, -uTime * 0.2 ) );
    float n3 = fxNoise( q * 6.1 + vec2( -uTime * 0.29, uTime * 0.25 ) );
    vec3 wn = normalize( vec3( ( n1 - 0.5 ) * 0.5 + ( n2 - 0.5 ) * 0.34 + ( n3 - 0.5 ) * 0.16, 1.0, ( n2 - 0.5 ) * 0.5 + ( n1 - 0.5 ) * 0.34 + ( n3 - 0.5 ) * 0.16 ) );
    float calm = 1.0 - smoothstep( 50.0, 240.0, length( vFxO ) );            // de longe: sem cintilação
    fxN = normalize( mix( vec3( 0.0, 1.0, 0.0 ), wn, 0.3 + 0.7 * calm ) );
    // espuma na linha da costa
    float wv = fxNoise( wp * 0.55 + vec2( uTime * 0.17, 0.0 ) );
    float band = abs( sd + 0.5 + sin( uTime * 0.8 + wp.x * 0.21 + wp.y * 0.17 ) * 0.32 + wv * 0.7 );
    float foam = smoothstep( 0.42, 0.0, band ) * ( 0.5 + 0.5 * fxNoise( wp * 3.1 + uTime * 0.35 ) );
    foam += smoothstep( 0.3, 0.0, abs( sd + 2.7 + wv * 1.3 ) ) * 0.22;        // segunda onda, mais fraca
    foam = clamp( foam, 0.0, 1.0 );
    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.95, 0.97, 1.0 ), foam );
    diffuseColor.a = clamp( mix( 0.3, 0.965, deep ) + foam, 0.0, 1.0 );
    roughnessFactor = mix( 0.07, 0.55, foam );
    normal = normalize( ( viewMatrix * vec4( fxN, 0.0 ) ).xyz );
  }
  #endif
  // chuva: escurece e deixa a superfície brilhante
  diffuseColor.rgb *= mix( 1.0, mix( 0.88, 0.68, fxUp ), fxWet );
  #ifndef FX_GROUND
  roughnessFactor = mix( roughnessFactor, mix( roughnessFactor * 0.7, min( roughnessFactor, 0.22 ), fxUp ), fxWet );
  #endif
  // anti-serrilhado especular: rugosidade maior onde a normal varia rápido na tela
  vec3 fxd = max( abs( dFdx( normal ) ), abs( dFdy( normal ) ) );
  roughnessFactor = min( 1.0, roughnessFactor + max( max( fxd.x, fxd.y ), fxd.z ) * 0.6 );
}
`;

// Depois de <emissivemap_fragment>: luz de preenchimento dentro dos prédios.
const FRAG_EMISSIVE = /* glsl */`
totalEmissiveRadiance += diffuseColor.rgb * uFill * ( 1.0 - fxIn );
`;

// Depois de <lights_fragment_end>: sombras de nuvens sobre a luz do sol.
const FRAG_LIGHTS = /* glsl */`
if ( uCloud > 0.001 ) {
  vec2 cp = vFxW.xz * 0.028 + vec2( uTime * 0.011, uTime * 0.004 );
  float cs = fxNoise( cp ) * 0.65 + fxNoise( cp * 2.7 + 4.0 ) * 0.35;
  float fxShade = mix( 1.0, 1.0 - uCloud * smoothstep( 0.42, 0.72, cs ), uSunShare );
  reflectedLight.directDiffuse *= fxShade;
  reflectedLight.directSpecular *= fxShade;
}
`;

/**
 * Aplica os shaders de superfície a um MeshStandardMaterial (idempotente).
 * opts: { wind, ground, wall, water, mask }
 */
const enhanced = new Set();
let detailOn = true;
/** Liga/desliga os detalhes procedurais (recompila os materiais uma vez). */
export function setDetail(on) {
  detailOn = !!on;
  for (const m of enhanced) {
    const has = 'FX_NODETAIL' in m.defines;
    if (on === !has) continue;
    if (on) delete m.defines.FX_NODETAIL; else m.defines.FX_NODETAIL = '';
    m.needsUpdate = true;
  }
}

export function enhance(m, opts = {}) {
  if (!m || !m.isMeshStandardMaterial || m.userData.fx) return m;
  m.userData.fx = true;
  enhanced.add(m);
  if (opts.wind) m.defines = { ...(m.defines || {}), FX_WIND: '' };
  if (opts.ground) m.defines = { ...(m.defines || {}), FX_GROUND: '' };
  if (opts.wall) m.defines = { ...(m.defines || {}), FX_WALL: '' };
  if (opts.water) m.defines = { ...(m.defines || {}), FX_WATER: '' };
  if (!detailOn) m.defines.FX_NODETAIL = '';
  const mask = opts.mask || null;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, fx);
    if (mask) sh.uniforms.uMask = { value: mask };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_PARS)
      .replace('#include <project_vertex>', VERT_PROJECT);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAG_PARS)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + FRAG_SURFACE)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + FRAG_EMISSIVE)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + FRAG_LIGHTS);
  };
  m.customProgramCacheKey = () => 'fx1';
  return m;
}

/** Cria um MeshStandardMaterial já com os shaders de superfície. */
export function std(params, opts) {
  return enhance(new THREE.MeshStandardMaterial(params), opts);
}

/** Máscara de lugares cobertos (W × H, 1 = coberto) usada para a chuva não entrar nos prédios. */
export function roofTexture(W, H, lots) {
  const data = new Uint8Array(W * H);
  for (const lot of lots) {
    if (!lot.shell) continue;
    for (let z = lot.shell.z0; z <= lot.shell.z1; z++) for (let x = lot.shell.x0; x <= lot.shell.x1; x++) data[x + z * W] = 255;
  }
  const t = new THREE.DataTexture(data, W, H, THREE.RedFormat, THREE.UnsignedByteType);
  t.magFilter = t.minFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
}
