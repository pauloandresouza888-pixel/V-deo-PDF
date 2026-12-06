// Shaders de superfície: injeta nos materiais PBR (MeshStandardMaterial) detalhes em espaço de
// mundo — terreno (grama, areia, piso, asfalto), mar com reflexo do céu e espuma, chuva (piso
// molhado, poças e ondulações), sombras de nuvens, luz de preenchimento dentro dos prédios à
// noite e balanço de folhagens.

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
  uSandD: { value: null },              // detalhe da areia (R = tom, G/B = variação, A = altura)
  uGrassD: { value: null },             // detalhe da grama (RGB = cor, A = altura)
  uPaveD: { value: null },              // detalhe de piso/asfalto (R = manchas, A = altura)
  uWaveN: { value: null },              // inclinação das ondas (R/G = x/z, B = altura)
  uSkyTop: { value: new THREE.Color(0x4a90d9) },
  uSkyHor: { value: new THREE.Color(0xd6ecff) },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uSunCol: { value: new THREE.Color(0xffffff) },
  uSunI: { value: 1 },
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
#if defined( FX_GROUND ) || defined( FX_WATER )
uniform sampler2D uShore;
#endif
#ifdef FX_GROUND
uniform sampler2D uMask;
uniform sampler2D uSandD;
uniform sampler2D uGrassD;
uniform sampler2D uPaveD;
// Relevo a partir da altura (canal A da textura de detalhe), por derivadas de tela.
vec3 fxBump( vec3 N, vec3 pos, float h, float k ) {
  vec2 dH = vec2( dFdx( h ), dFdy( h ) ) * k;
  vec3 sx = dFdx( pos ), sy = dFdy( pos );
  vec3 r1 = cross( sy, N ), r2 = cross( N, sx );
  float det = dot( sx, r1 );
  vec3 grad = sign( det ) * ( dH.x * r1 + dH.y * r2 );
  return normalize( abs( det ) * N - grad );
}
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
#ifdef FX_WATER
uniform sampler2D uWaveN;
uniform vec3 uSkyTop;
uniform vec3 uSkyHor;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform float uSunI;
vec3 fxSkyAdd;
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
  #if !defined( FX_GROUND ) && !defined( FX_NODETAIL ) && !defined( FX_WATER )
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
    vec2 muv = vMapUv;
    #ifndef FX_NODETAIL
    // bordas naturais: grama e areia se misturam com ruído em vez de uma linha reta
    muv += ( vec2( fxNoise( gp * 1.3 ), fxNoise( gp * 1.3 + 19.3 ) ) - 0.5 ) * 0.0026;
    #endif
    vec4 mk = texture2D( uMask, muv );          // r = asfalto, g = grama, b = piso, a = areia
    mk.g = smoothstep( 0.3, 0.7, mk.g );         // borda nítida (o ruído acima já a deixa irregular)
    mk.a = smoothstep( 0.3, 0.7, mk.a );
    float fine = 1.0 - smoothstep( 0.03, 0.1, max( fwidth( gp.x ), fwidth( gp.y ) ) );
    float shore = ( texture2D( uShore, gp / uWorld ).r - 0.5 ) * 16.0;      // + terra, − mar
    // ── grama
    if ( mk.g > 0.004 ) {
      vec4 gA = texture2D( uGrassD, gp * 0.37 );
      vec4 gB = texture2D( uGrassD, gp * 0.061 + 0.43 );
      vec3 gc = gA.rgb * ( 0.74 + 0.52 * gB.g );
      #ifndef FX_NODETAIL
      float n1 = fxNoise( gp * 0.11 + 7.0 );
      gc = mix( gc, gc * vec3( 1.2, 1.08, 0.62 ), smoothstep( 0.5, 0.8, n1 ) * 0.5 );
      gc *= 0.87 + 0.26 * fxNoise( gp * 0.47 + 3.0 );
      gc *= 1.0 + 0.035 * sin( gp.x * 1.7 + gp.y * 1.1 + uTime * 1.6 );
      #endif
      diffuseColor.rgb = mix( diffuseColor.rgb, gc, mk.g );
      roughnessFactor = mix( roughnessFactor, 0.93, mk.g );
      fxN = mix( fxN, fxBump( fxN, -vViewPosition, gA.a, 0.045 ), mk.g * fine );
    }
    // ── areia: grãos, marcas de ondulação, faixa molhada e a lâmina d'água que avança e recua
    if ( mk.a > 0.004 ) {
      vec4 sA = texture2D( uSandD, gp * 0.43 );
      vec4 sB = texture2D( uSandD, gp * 0.077 + 0.31 );
      float swash = sin( uTime * 0.55 + fxNoise( gp * 0.07 ) * 6.2832 );
      float edge = shore - 0.62 - swash * 0.3;                       // > 0 = acima da lâmina d'água
      float wet = smoothstep( 2.4, 0.8, shore + ( sB.g - 0.5 ) * 1.3 );
      float film = smoothstep( 0.24, -0.04, edge );
      vec3 sc = diffuseColor.rgb * ( 0.8 + 0.4 * sA.r ) * ( 0.88 + 0.24 * sB.r );
      sc *= mix( 1.0, 0.6, wet );
      #ifndef FX_NODETAIL
      float lace = fxNoise( gp * 2.7 + uTime * 0.3 );
      float foam = smoothstep( 0.3, 0.0, abs( edge - 0.07 ) ) * smoothstep( 0.2, 0.7, lace + 0.25 );
      sc = mix( sc, vec3( 0.95, 0.97, 0.99 ), foam * 0.9 );
      #endif
      sc = mix( sc, sc * vec3( 0.5, 0.78, 0.84 ) + vec3( 0.0, 0.025, 0.03 ), film * 0.62 );
      diffuseColor.rgb = mix( diffuseColor.rgb, sc, mk.a );
      roughnessFactor = mix( roughnessFactor, mix( 0.96, 0.32, wet ), mk.a );
      roughnessFactor = mix( roughnessFactor, 0.07, film * mk.a );
      fxN = mix( fxN, fxBump( fxN, -vViewPosition, sA.a, 0.028 * ( 1.0 - 0.8 * wet ) ), mk.a * fine );
    }
    // ── piso e asfalto
    float hard = max( mk.b, mk.r );
    if ( hard > 0.004 ) {
      vec4 pA = texture2D( uPaveD, gp * 0.52 );
      vec4 pB = texture2D( uPaveD, gp * 0.11 + 0.67 );
      diffuseColor.rgb *= 1.0 + ( ( pA.r - 0.5 ) * mix( 0.24, 0.5, mk.r ) + ( pB.r - 0.5 ) * 0.3 ) * hard;
      fxN = mix( fxN, fxBump( fxN, -vViewPosition, pA.a, mix( 0.012, 0.03, mk.r ) ), hard * fine );
    }
    // ── fundo do mar: cáusticas
    float under = smoothstep( 0.3, -0.8, shore );
    if ( under > 0.001 ) {
      #ifndef FX_NODETAIL
      vec2 cp = gp * 0.85;
      float c1 = fxNoise( cp + vec2( uTime * 0.33, uTime * 0.21 ) );
      float c2 = fxNoise( cp * 1.63 - vec2( uTime * 0.27, -uTime * 0.31 ) + 5.0 );
      float ca = pow( clamp( 1.0 - abs( c1 - c2 ) * 2.6, 0.0, 1.0 ), 5.0 );
      diffuseColor.rgb += vec3( 0.55, 0.62, 0.5 ) * ca * under * exp( shore * 0.5 ) * uSunShare * 0.6 * fine;
      #endif
    }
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
    vec3 V = normalize( cameraPosition - vFxW );
    // ondulação: três camadas do mapa de inclinações, em escalas e direções diferentes
    vec2 s1 = texture2D( uWaveN, wp * 0.021 + uTime * vec2( 0.010, 0.006 ) ).xy - 0.5;
    vec2 s2 = texture2D( uWaveN, wp * 0.057 + uTime * vec2( -0.017, 0.012 ) ).xy - 0.5;
    vec2 s3 = texture2D( uWaveN, wp * 0.153 + uTime * vec2( 0.022, -0.026 ) ).xy - 0.5;
    float calm = 1.0 - smoothstep( 70.0, 280.0, length( vFxO ) );           // de longe: sem cintilação
    float shoal = smoothstep( 0.0, 5.0, -sd );                              // perto da costa as ondas são fracas
    vec2 slope = ( s1 * 0.55 + s2 * 0.8 + s3 * 0.6 ) * ( 0.22 + 0.78 * calm ) * mix( 0.3, 1.0, shoal );
    vec3 wn = normalize( vec3( slope.x * 0.42, 1.0, slope.y * 0.42 ) );
    float fres = 0.02 + 0.98 * pow( 1.0 - max( dot( wn, V ), 0.0 ), 5.0 );
    vec3 R = reflect( -V, wn );
    vec3 sky = mix( uSkyHor, uSkyTop, pow( clamp( R.y, 0.0, 1.0 ), 0.55 ) );
    // corpo d'água: turquesa raso → azul profundo
    float dn = -sd + ( fxNoise( wp * 0.13 ) - 0.5 ) * 1.6;
    float deep = smoothstep( 0.0, 8.5, dn );
    vec3 body = mix( vec3( 0.05, 0.5, 0.5 ), vec3( 0.006, 0.105, 0.27 ), deep );
    body *= 0.78 + 0.22 * smoothstep( -0.25, 0.55, dot( wn, uSunDir ) );    // cristas mais claras
    // espuma: linha d'água que avança e recua + cristas de ondas que chegam
    float swash = sin( uTime * 0.55 + fxNoise( wp * 0.07 ) * 6.2832 );
    float edge = sd - 0.62 - swash * 0.3;
    float lace = fxNoise( wp * 2.7 + uTime * 0.3 );
    float band = 1.0 - smoothstep( 0.0, 0.3, abs( edge + 0.06 ) );
    float foam = band * smoothstep( 0.34, 0.72, lace + band * 0.34 );
    float ph = -sd * 1.25 + uTime * 0.7 + fxNoise( wp * 0.05 ) * 3.0;
    float crest = smoothstep( 0.93, 1.0, sin( ph ) ) * smoothstep( 0.3, 0.8, lace * 0.6 + fxNoise( wp * 6.1 - uTime * 0.2 ) * 0.4 + 0.12 );
    foam += crest * smoothstep( 6.0, 1.2, -sd ) * smoothstep( -0.2, 1.0, -sd ) * 0.55;
    // carneirinhos: cristas das ondas quebrando perto da praia
    float hgt = texture2D( uWaveN, wp * 0.057 + uTime * vec2( -0.017, 0.012 ) ).b;
    foam += smoothstep( 0.7, 0.86, hgt ) * smoothstep( 5.5, 0.8, -sd ) * smoothstep( 0.2, 1.2, -sd ) * smoothstep( 0.3, 0.7, lace ) * 0.7;
    foam = clamp( foam, 0.0, 1.0 );
    diffuseColor.rgb = mix( body, vec3( 0.93, 0.96, 0.98 ), foam ) * ( 1.0 - fres * ( 1.0 - foam ) );
    diffuseColor.a = clamp( mix( 0.32, 1.0, smoothstep( 0.0, 6.5, dn ) ) + foam, 0.0, 1.0 );
    roughnessFactor = mix( 0.34, 0.6, foam );
    // reflexo do céu e brilho do sol
    float nh = max( dot( wn, normalize( uSunDir + V ) ), 0.0 );
    float glint = pow( nh, 420.0 ) * 3.0 + pow( nh, 90.0 ) * 0.06;
    fxSkyAdd = sky * fres * ( 1.0 - foam ) + uSunCol * ( uSunI * glint * uSunShare * ( 1.0 - foam ) );
    fxN = wn;
    normal = normalize( ( viewMatrix * vec4( fxN, 0.0 ) ).xyz );
  }
  #endif
  // chuva: escurece e deixa a superfície brilhante
  diffuseColor.rgb *= mix( 1.0, mix( 0.88, 0.68, fxUp ), fxWet );
  #if !defined( FX_GROUND ) && !defined( FX_WATER )
  roughnessFactor = mix( roughnessFactor, mix( roughnessFactor * 0.7, min( roughnessFactor, 0.22 ), fxUp ), fxWet );
  #endif
  // anti-serrilhado especular: rugosidade maior onde a normal varia rápido na tela
  vec3 fxd = max( abs( dFdx( normal ) ), abs( dFdy( normal ) ) );
  roughnessFactor = min( 1.0, roughnessFactor + max( max( fxd.x, fxd.y ), fxd.z ) * 0.6 );
}
`;

// Depois de <emissivemap_fragment>: luz de preenchimento dentro dos prédios e reflexo do céu no mar.
const FRAG_EMISSIVE = /* glsl */`
totalEmissiveRadiance += diffuseColor.rgb * uFill * ( 1.0 - fxIn );
#ifdef FX_WATER
totalEmissiveRadiance += fxSkyAdd;
#endif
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
  m.customProgramCacheKey = () => 'fx2';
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
