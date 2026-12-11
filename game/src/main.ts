import * as THREE from 'three'
import { Terrain } from './world/terrain'
import { SOLOS } from './world/solo'
import { fbm } from './world/noise'
import { Excavator } from './machines/excavator'
import { loadExcavatorRig } from './machines/excavatorRig'
import { loadTripoRig } from './machines/tripoRig'
import { loadBlenderRig } from './machines/blenderRig'
import { buildEscavadeiraModelada } from './machines/escavadeiraModelada'
import { Loader } from './machines/loader'
import { Dozer } from './machines/dozer'
import { CameraRig } from './camera/cameraRig'
import { Input } from './core/input'
import { MachineAudio } from './core/audio'
import { Debris } from './fx/debris'
import { Dust } from './fx/dust'
import { GranularLoad } from './fx/granular'
import { GrassField } from './world/grass'
import { Weather } from './world/weather'
import { buildSkirt } from './world/skirt'

/**
 * PROTÓTIPO 2 — escavadeira com som, presets de câmera, floresta variada
 * e física de solo em camadas (topsoil → cascalho → argila).
 */

const errEl = document.getElementById('err')!
function fail(msg: unknown) {
  errEl.style.display = 'block'
  errEl.textContent = String(msg)
  console.error(msg)
}
addEventListener('error', (e) => fail(e.message))
addEventListener('unhandledrejection', (e) => fail(e.reason))

const isMobile = matchMedia('(pointer: coarse)').matches || innerWidth < 820

// ---------------------------------------------------------------- renderer
const app = document.getElementById('app')!
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
renderer.setPixelRatio(Math.min(devicePixelRatio, isMobile ? 1.75 : 2))
renderer.setSize(innerWidth, innerHeight)
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
renderer.outputColorSpace = THREE.SRGBColorSpace
app.appendChild(renderer.domElement)

const scene = new THREE.Scene()
scene.fog = new THREE.Fog(new THREE.Color('#b6cfe1'), 170, 470)

const camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.5, 2600)

// céu
const sky = new THREE.Mesh(
  new THREE.SphereGeometry(1700, 20, 14),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      top: { value: new THREE.Color('#6f9fc9') },
      mid: { value: new THREE.Color('#b9d4e8') },
      bottom: { value: new THREE.Color('#ebdfc6') },
    },
    vertexShader: /* glsl */ `
      varying vec3 vP;
      void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 top; uniform vec3 mid; uniform vec3 bottom; varying vec3 vP;
      void main(){
        float h = normalize(vP).y;
        vec3 c = mix(bottom, mid, smoothstep(-0.15, 0.22, h));
        c = mix(c, top, smoothstep(0.18, 0.85, h));
        gl_FragColor = vec4(c, 1.0);
      }
    `,
  }),
)
scene.add(sky)

const sun = new THREE.DirectionalLight(0xfff0cf, 2.0)
sun.position.set(80, 130, 50)
sun.castShadow = true
sun.shadow.mapSize.set(isMobile ? 1536 : 2048, isMobile ? 1536 : 2048)
sun.shadow.camera.near = 10
sun.shadow.camera.far = 220
const SHADOW_SPAN = 42
sun.shadow.camera.left = -SHADOW_SPAN
sun.shadow.camera.right = SHADOW_SPAN
sun.shadow.camera.top = SHADOW_SPAN
sun.shadow.camera.bottom = -SHADOW_SPAN
sun.shadow.bias = -0.0012
sun.shadow.normalBias = 0.03
scene.add(sun)
scene.add(sun.target)
const hemi = new THREE.HemisphereLight(0xc3dcec, 0x6b5b40, 1.1)
scene.add(hemi)

// lua (sem sombra) — ilumina o mínimo à noite
const moon = new THREE.DirectionalLight(0x9db8dd, 0)
moon.position.set(-70, 90, -60)
scene.add(moon)
renderer.shadowMap.enabled = true
let shadowsOn = true
let lowFpsStreak = 0

// ---------------------------------------------------------------- clima
const weather = new Weather({
  skyUniforms: (sky.material as THREE.ShaderMaterial).uniforms as any,
  sun,
  moon,
  hemi,
  fog: scene.fog as THREE.Fog,
  scene,
})
weather.time = 0.36

// ---------------------------------------------------------------- mundo
const terrain = new Terrain({ size: 520, segments: 340, waterLevel: 6.0 })
scene.add(terrain.mesh)

const water = new THREE.Mesh(
  new THREE.PlaneGeometry(400, 400),
  new THREE.MeshLambertMaterial({
    color: new THREE.Color('#4f8ea1'),
    transparent: true,
    opacity: 0.84,
  }),
)
water.rotation.x = -Math.PI / 2
water.position.y = terrain.waterLevel
scene.add(water)

function findSpawn(): { x: number; z: number } {
  for (let r = 0; r < 90; r += 4) {
    for (let a = 0; a < Math.PI * 2; a += 0.5) {
      const x = Math.cos(a) * r
      const z = Math.sin(a) * r
      const h = terrain.heightAt(x, z)
      if (h > terrain.waterLevel + 1.2 && h < terrain.waterLevel + 7 && terrain.slopeAt(x, z) < 0.18) {
        return { x, z }
      }
    }
  }
  return { x: 0, z: 40 }
}
const spawn = findSpawn()

// âncoras do guincho (árvores grandes + estacas do acampamento)
const anchors: THREE.Vector3[] = []

// ---------------------------------------------------------------- pontos de interesse
function findSpot(
  minR: number,
  maxR: number,
  test: (x: number, z: number, h: number) => boolean,
): { x: number; z: number } | null {
  for (let r = minR; r <= maxR; r += 4) {
    for (let a = 0; a < Math.PI * 2; a += 0.25) {
      const x = Math.cos(a) * r
      const z = Math.sin(a) * r
      if (Math.hypot(x - spawn.x, z - spawn.z) < 55) continue
      const h = terrain.heightAt(x, z)
      if (test(x, z, h)) return { x, z }
    }
  }
  return null
}

// ---- acampamento: pátio de cascalho, oficina e posto de diesel
terrain.flattenArea(spawn.x, spawn.z, 24, terrain.heightAt(spawn.x, spawn.z), 0.5)
terrain.markSoil(spawn.x, spawn.z, 26, 0.24)

const camp = new THREE.Group()
const woodMat = new THREE.MeshLambertMaterial({ color: '#7a5c3c', flatShading: true })
const roofMat = new THREE.MeshLambertMaterial({ color: '#8c4a32', flatShading: true })
const metalMat = new THREE.MeshLambertMaterial({ color: '#b9b3a4', flatShading: true })
const redMat = new THREE.MeshLambertMaterial({ color: '#b03a2e', flatShading: true })

function slab(
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat)
  m.position.set(x, y, z)
  m.castShadow = true
  m.receiveShadow = true
  return m
}

{
  const gy = terrain.heightAt(spawn.x, spawn.z)
  const bx = spawn.x - 13
  const bz = spawn.z - 9
  // oficina
  camp.add(slab(9, 3.4, 6, woodMat, bx, gy + 1.7, bz))
  camp.add(slab(9.9, 0.35, 6.9, roofMat, bx, gy + 3.6, bz))
  camp.add(slab(2.6, 2.2, 0.16, metalMat, bx + 1.4, gy + 1.1, bz + 3.02))
  camp.add(slab(1.2, 1.2, 0.14, new THREE.MeshLambertMaterial({ color: '#2b3238' }), bx - 2, gy + 2.1, bz + 3.02))
  // posto de diesel
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 3.1, 12), metalMat)
  tank.rotation.z = Math.PI / 2
  tank.position.set(spawn.x + 12, gy + 0.9, spawn.z - 6)
  tank.castShadow = true
  camp.add(tank)
  camp.add(slab(0.9, 1.1, 0.9, redMat, spawn.x + 14, gy + 0.55, spawn.z - 6))
  camp.add(slab(0.3, 0.5, 0.3, metalMat, spawn.x + 14, gy + 1.35, spawn.z - 6))
  // caixotes e barril
  camp.add(slab(1.1, 0.9, 1.1, woodMat, spawn.x + 7, gy + 0.45, spawn.z + 7))
  camp.add(slab(1.1, 0.9, 1.1, woodMat, spawn.x + 8.2, gy + 0.45, spawn.z + 7.6))
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.0, 10), redMat)
  barrel.position.set(spawn.x + 6, gy + 0.5, spawn.z + 9)
  barrel.castShadow = true
  camp.add(barrel)
}
scene.add(camp)

// ---- pedreira: cava funda com cascalho e pedras
const quarrySpot =
  findSpot(70, 150, (x, z, h) => h > terrain.waterLevel + 5 && terrain.slopeAt(x, z) < 0.5) ?? {
    x: spawn.x + 80,
    z: spawn.z + 60,
  }
terrain.carveBowl(quarrySpot.x, quarrySpot.z, 30, 9, terrain.waterLevel + 0.8)
terrain.markSoil(quarrySpot.x, quarrySpot.z, 34, 0.12)

{
  const rockGeo = new THREE.IcosahedronGeometry(1, 0)
  const rockMat = new THREE.MeshLambertMaterial({ color: '#8d8578', flatShading: true })
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, 46)
  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const e = new THREE.Euler()
  for (let i = 0; i < 46; i++) {
    const a = Math.random() * Math.PI * 2
    const r = 6 + Math.random() * 28
    const x = quarrySpot.x + Math.cos(a) * r
    const z = quarrySpot.z + Math.sin(a) * r
    const y = terrain.heightAt(x, z)
    const sc = 0.6 + Math.random() * 2.2
    q.setFromEuler(e.set(Math.random(), Math.random() * 3, Math.random()))
    m.compose(new THREE.Vector3(x, y + sc * 0.4, z), q, new THREE.Vector3(sc, sc * 0.75, sc))
    rocks.setMatrixAt(i, m)
  }
  rocks.castShadow = false
  scene.add(rocks)
}

// ---- pedras soltas pelo mapa (bancos, encostas, leito): leitura de "terra de verdade"
{
  const COUNT = 420
  const geo = new THREE.IcosahedronGeometry(1, 0)
  const mat = new THREE.MeshLambertMaterial({ color: '#8b8070', flatShading: true })
  const mesh = new THREE.InstancedMesh(geo, mat, COUNT)
  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const e = new THREE.Euler()
  const col = new THREE.Color()
  for (let i = 0; i < COUNT; i++) {
    const a = Math.random() * Math.PI * 2
    const r = 12 + Math.sqrt(Math.random()) * 228
    const x = spawn.x + Math.cos(a) * r
    const z = spawn.z + Math.sin(a) * r
    const y = terrain.heightAt(x, z)
    const sc = 0.22 + Math.pow(Math.random(), 2.1) * 1.25
    q.setFromEuler(e.set(Math.random() * 3, Math.random() * 3, Math.random() * 3))
    m.compose(
      new THREE.Vector3(x, y + sc * 0.32, z),
      q,
      new THREE.Vector3(sc, sc * (0.55 + Math.random() * 0.4), sc),
    )
    mesh.setMatrixAt(i, m)
    const shade = 0.72 + Math.random() * 0.5
    col.setRGB(0.55 * shade, 0.5 * shade, 0.42 * shade)
    mesh.setColorAt(i, col)
  }
  mesh.castShadow = false
  mesh.receiveShadow = true
  scene.add(mesh)
}

// ---- torrões de terra espalhados (chão mexido em volta do acampamento e da pedreira)
{
  const COUNT = 260
  const geo = new THREE.DodecahedronGeometry(0.22, 0)
  const mat = new THREE.MeshLambertMaterial({ color: '#caa878', flatShading: true })
  const mesh = new THREE.InstancedMesh(geo, mat, COUNT)
  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const e = new THREE.Euler()
  const col = new THREE.Color()
  for (let i = 0; i < COUNT; i++) {
    const around = i % 2 === 0 ? quarrySpot : spawn
    const a = Math.random() * Math.PI * 2
    const r = 4 + Math.random() * 26
    const x = around.x + Math.cos(a) * r
    const z = around.z + Math.sin(a) * r
    const y = terrain.heightAt(x, z)
    const sc = 0.5 + Math.random() * 1.5
    q.setFromEuler(e.set(Math.random() * 3, Math.random() * 3, Math.random() * 3))
    m.compose(new THREE.Vector3(x, y + sc * 0.1, z), q, new THREE.Vector3(sc, sc * 0.75, sc))
    mesh.setMatrixAt(i, m)
    const shade = 0.78 + Math.random() * 0.42
    col.setRGB(0.79 * shade, 0.66 * shade, 0.47 * shade)
    mesh.setColorAt(i, col)
  }
  mesh.castShadow = false
  scene.add(mesh)
}

// ---- lago raso: fundo 0,7 m abaixo da linha d'água (atola quem parar)
const lakeSpot =
  findSpot(45, 120, (x, z, h) => h > terrain.waterLevel + 0.9 && h < terrain.waterLevel + 4.5) ?? {
    x: spawn.x - 60,
    z: spawn.z - 50,
  }
terrain.carveBowl(lakeSpot.x, lakeSpot.z, 24, 12, terrain.waterLevel - 0.7)
terrain.markSoil(lakeSpot.x, lakeSpot.z, 24, 0.16)

// estacas de ancoragem no acampamento
{
  const gy = terrain.heightAt(spawn.x, spawn.z)
  const postMat = new THREE.MeshLambertMaterial({ color: '#6b6357', flatShading: true })
  for (const [dx, dz] of [
    [-6, 12],
    [16, 6],
  ] as Array<[number, number]>) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 1.6, 6), postMat)
    post.position.set(spawn.x + dx, gy + 0.8, spawn.z + dz)
    post.castShadow = true
    scene.add(post)
    anchors.push(new THREE.Vector3(spawn.x + dx, gy + 1.5, spawn.z + dz))
  }
}

// anel externo do mundo (LOD) — continua o miolo e vai até ~1,4 km
scene.add(buildSkirt(terrain))

// modelo 3D da escavadeira. O padrão é o do Tripo (`escavador-tripo.glb`,
// malha realista com skinning); `?modelo=leve` usa o GLB de 138 peças e
// `?modelo=antigo` volta para a máquina construída em código.
const querAntigo = /(?:^|[?&])modelo=antigo/.test(location.search)
const querLeve = /(?:^|[?&])modelo=leve/.test(location.search)
const querBlender = /(?:^|[?&])modelo=blender/.test(location.search)
const querIa = /(?:^|[?&])modelo=ia/.test(location.search)
const querTripo = /(?:^|[?&])modelo=tripo/.test(location.search)
const querGlb = /(?:^|[?&])modelo=glb/.test(location.search)
const querPro = /(?:^|[?&])modelo=pro/.test(location.search)
const leveUrl = new URL('models/escavadeira.glb', document.baseURI).href
/** modelo de peças feito à mão no Blender (o que o usuário edita) */
const doBlender = () =>
  loadBlenderRig(new URL('models/escavadeira-modelada.glb', document.baseURI).href).then(
    (rig) => rig ?? Promise.resolve(buildEscavadeiraModelada()),
  )
/** malha detalhada (IA) já cortada em peças com pivô; se faltar, cai no do Blender */
const doIa = () =>
  loadBlenderRig(new URL('models/escavadeira-ia-partes.glb', document.baseURI).href).then(
    (rig) => rig ?? doBlender(),
  )
const tripoRig = () =>
  loadTripoRig(new URL('models/escavador-tripo.glb', document.baseURI).href).then(
    (rig) => rig ?? loadExcavatorRig(leveUrl),
  )
// o modelo montado no Blender (blender/escavadeira.py) tem prioridade quando pedido
const excRig = querAntigo
  ? Promise.resolve(null)
  : querLeve
    ? loadExcavatorRig(leveUrl)
    : querBlender
      ? doBlender()
      : querTripo
        ? tripoRig()
        : querPro
          ? Promise.resolve(buildEscavadeiraModelada())
          : // padrão: o modelo detalhado (malha de IA, cortada em peças com
            // pivô); `?modelo=blender` volta para o modelo de peças editado no
            // Blender e `?modelo=pro` para o de código
            doIa()
const excavator = new Excavator(terrain, spawn)

// a pá fica estacionada perto, em chão plano e seco
function findNearby(from: { x: number; z: number }): { x: number; z: number } {
  for (let r = 9; r < 40; r += 3) {
    for (let a = 0; a < Math.PI * 2; a += 0.4) {
      const x = from.x + Math.cos(a) * r
      const z = from.z + Math.sin(a) * r
      const h = terrain.heightAt(x, z)
      if (h > terrain.waterLevel + 1.4 && terrain.slopeAt(x, z) < 0.2) return { x, z }
    }
  }
  return { x: from.x + 10, z: from.z + 6 }
}
const loader = new Loader(terrain, findNearby(spawn))
const dozerSpot = findNearby({ x: spawn.x + 15, z: spawn.z + 9 })
// não deixa o trator nascer em cima da pá
if (Math.hypot(dozerSpot.x - loader.x, dozerSpot.z - loader.z) < 10) dozerSpot.x += 11
const dozer = new Dozer(terrain, dozerSpot)

// ---- torrões no Rapier (opt-in: ?terra=rapier). Ainda não substitui a terra
// solta do `granular.ts`; serve para medir o pool com ativação por proximidade
// dentro do jogo, no aparelho de verdade.
let poolTerra: import('./fx/poolTorroes').PoolTorroes | null = null
const excavatorPosicao = new THREE.Vector3()
if (/terra=rapier/.test(location.search)) {
  void (async () => {
    try {
      const { Fisica } = await import('./fx/fisica')
      const { PoolTorroes } = await import('./fx/poolTorroes')
      await Fisica.iniciar()
      const pool = new PoolTorroes(new Fisica({ gravidade: 13, qualidade: 'alta' }), terrain, scene, {
        total: isMobile ? 1200 : 3000,
        raioAtivo: 12,
        raioArea: 40,
        centro: new THREE.Vector3(excavator.position.x, 0, excavator.position.z),
      })
      console.info('[terra] torrões criados:', pool.popular(), 'em', pool.custoCriacao.toFixed(0), 'ms')
      console.info('[terra] caçamba no mundo físico:', pool.registraFerramenta(excavator.bucketPivot))
      poolTerra = pool
    } catch (err) {
      console.warn('[terra] pool desligado:', err)
    }
  })()
}

// ---- objetos rígidos (pedras e toras) com Rapier: a pá empurra de verdade
let objetos: import('./fx/objetosRigidos').ObjetosRigidos | null = null
if (/(?:^|[?&])pedras=0/.test(location.search)) {
  // desligado a pedido (diagnóstico)
} else {
  void (async () => {
    try {
      const { Fisica } = await import('./fx/fisica')
      const { ObjetosRigidos } = await import('./fx/objetosRigidos')
      await Fisica.iniciar()
      const fisica = new Fisica({ gravidade: 13, qualidade: 'alta' })
      const sistema = new ObjetosRigidos(fisica, terrain, scene, {
        pedras: isMobile ? 16 : 30,
        toras: isMobile ? 3 : 6,
        centro: new THREE.Vector3(loader.x, 0, loader.z),
        raioArea: 26,
      })
      sistema.preparaChao()
      sistema.popular()
      const detalhe = !/pecas=0/.test(location.search)
      const reg = (obj: THREE.Object3D, nome: string) => {
        const n = detalhe ? sistema.registraFerramentaDetalhada(obj) : (sistema.registraFerramenta(obj) ? 1 : 0)
        console.info(`[objetos] ${nome}: ${n} colisores`)
        return n
      }
      reg(excavator.bucketPivot, 'caçamba da escavadeira')
      reg(loader.bucketPivot, 'concha da pá-carregadeira')
      reg(dozer.ferramentaColisao, 'lâmina do trator')
      objetos = sistema
      console.info('[objetos] pedras e toras com física:', sistema.resumo)
    } catch (err) {
      console.warn('[objetos] física desligada:', err)
    }
  })()
}
scene.add(excavator.root, loader.root, dozer.root)
let machine: Excavator | Loader | Dozer = excavator

// terra granular: torrões independentes que enchem a caçamba e caem de verdade
const grains = new GranularLoad(scene, terrain, {
  mobile: isMobile,
  cap: isMobile ? 1300 : 2200,
})
excavator.grains = grains
loader.grains = grains
dozer.grains = grains
grains.bind(excavator.bucketPivot, excavator.pocket)
// o modelo 3D chega em paralelo: troca o da escavadeira assim que estiver pronto
excRig.then((rig) => {
  if (!rig) return
  excavator.useRig(rig)
  grains.bind(excavator.bucketPivot, excavator.pocket)
  excavator.setOutlines(linesOn && machine === excavator)
})

// sombra de contato
function radialTexture(inner: number, outer: number) {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  const grd = g.createRadialGradient(64, 64, inner, 64, 64, outer)
  grd.addColorStop(0, 'rgba(0,0,0,0.5)')
  grd.addColorStop(0.55, 'rgba(0,0,0,0.24)')
  grd.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = grd
  g.fillRect(0, 0, 128, 128)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}
const blobShadow = new THREE.Mesh(
  new THREE.PlaneGeometry(1, 1),
  new THREE.MeshBasicMaterial({ map: radialTexture(6, 62), transparent: true, depthWrite: false }),
)
blobShadow.rotation.order = 'YXZ'
blobShadow.rotation.x = -Math.PI / 2
blobShadow.scale.set(4.8, 7.6, 1)
blobShadow.renderOrder = 2
scene.add(blobShadow)

// terra voando (torrões)
const debris = new Debris(terrain, isMobile ? 110 : 200)
scene.add(debris.mesh)
const dust = new Dust(isMobile ? 90 : 150)
scene.add(dust.points)

const rig = new CameraRig(camera, machine)
const input = new Input()
const audio = new MachineAudio()

let toast = ''
let dustTimer = 0
let toastTimer = 0

// ---- guincho de resgate
const winchTarget: THREE.Vector3 | null = null
let anchorTarget: THREE.Vector3 | null = null
let winchTimer = 0
const winchGeo = new THREE.BufferGeometry().setFromPoints([
  new THREE.Vector3(),
  new THREE.Vector3(),
])
const winchLine = new THREE.Line(
  winchGeo,
  new THREE.LineBasicMaterial({ color: '#ded6c0', transparent: true, opacity: 0.9 }),
)
winchLine.visible = false
winchLine.frustumCulled = false
scene.add(winchLine)

function toggleWinch() {
  if (anchorTarget) {
    anchorTarget = null
    winchLine.visible = false
    toast = 'GUINCHO SOLTO'
    toastTimer = 1.2
    return
  }
  let best: THREE.Vector3 | null = null
  let bestD = 34
  for (const a of anchors) {
    const d = Math.hypot(a.x - machine.x, a.z - machine.z)
    if (d < bestD && d > 3) {
      bestD = d
      best = a
    }
  }
  if (!best) {
    toast = 'SEM ÂNCORA A 34 m'
    toastTimer = 1.6
    return
  }
  anchorTarget = best
  winchLine.visible = true
  toast = 'GUINCHO PRESO'
  toastTimer = 1.4
}
input.onWinch = () => toggleWinch()

// ---- posto de diesel (tanque do acampamento)
const dieselPos = new THREE.Vector3(spawn.x + 12, terrain.heightAt(spawn.x + 12, spawn.z - 6), spawn.z - 6)
let refuelTimer = 0
function switchMachine() {
  machine = machine === excavator ? loader : machine === loader ? dozer : excavator
  rig.setMachine(machine)
  grains.bind(machine.bucketPivot, machine.pocket)
  toast =
    machine === dozer
      ? 'TRATOR DE ESTEIRA · lâmina 3,4 m · ripper'
      : machine === loader
        ? 'PÁ CARREGADEIRA · 3,2 m³ · articulada'
        : 'ESCAVADEIRA · 2,2 m³ · esteiras'
  const lbl = document.getElementById('loadLabel')
  if (lbl) lbl.textContent = machine === dozer ? 'LÂMINA' : 'CAÇAMBA'
  toastTimer = 2.6
}
input.onSwitchMachine = () => switchMachine()

input.onToggleCamera = () => rig.toggle()
const soundBtn = document.getElementById('btn-sound') as HTMLElement | null
let cranked = false

const paintSound = () => {
  if (!soundBtn) return
  const st = audio.state
  if (!audio.enabled) soundBtn.textContent = 'Mudo'
  else if (st === 'rodando') soundBtn.textContent = 'Som'
  else soundBtn.textContent = 'Som · toque'
  soundBtn.classList.toggle('muted', !audio.enabled)
}

// quando o contexto realmente entra em 'running', toca a partida do motor
audio.onRunning = () => {
  if (cranked) return
  cranked = true
  audio.crank()
  paintSound()
  toast = 'SOM LIGADO'
  toastTimer = 2
}

/** chamado em qualquer toque: cria o contexto, destrava e dá a partida */
const startAudio = () => {
  const before = audio.state
  const st = audio.unlock()
  if (st === 'rodando' && !cranked) {
    cranked = true
    audio.crank()
  }
  if (before !== st) paintSound()
  return st
}

input.onFirstGesture = () => {
  startAudio()
}
input.onToggleSound = () => {
  const wasRunning = audio.state === 'rodando'
  startAudio()
  if (wasRunning) audio.toggle() // já estava tocando: alterna de verdade
  else audio.enabled = true // primeiro toque nunca muta
  paintSound()
}
paintSound()

// iOS: o áudio só nasce/volta dentro de um gesto — escuta todos os tipos
for (const ev of ['pointerdown', 'touchstart', 'touchend', 'click', 'keydown'] as const) {
  document.addEventListener(ev, () => startAudio(), { passive: true, capture: true })
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) setTimeout(() => audio.unlock(), 150)
  paintSound()
})

const linesBtn = document.getElementById('btn-lines') as HTMLButtonElement
let linesOn = true
const applyLines = () => {
  excavator.setOutlines(linesOn && machine === excavator)
  loader.setOutlines(linesOn && machine === loader)
  linesBtn.textContent = linesOn ? 'Linhas' : 'Sem linhas'
  linesBtn.classList.toggle('muted', !linesOn)
}
linesBtn.addEventListener('click', () => {
  linesOn = !linesOn
  applyLines()
})
applyLines()

const viewBtn = document.getElementById('btn-view') as HTMLButtonElement
viewBtn.textContent = 'Vista · médio'
input.onCycleView = () => {
  const label = rig.cycleView()
  viewBtn.textContent = `Vista · ${label}`
}

// ---------------------------------------------------------------- vegetação
type Species = {
  trunk: { r1: number; r2: number; h: number }
  foliage: 'cone' | 'cone2' | 'blob'
  color: { r: number; g: number; b: number }
  scale: [number, number]
  share: number
}

const SPECIES: Species[] = [
  { trunk: { r1: 0.18, r2: 0.3, h: 2.4 }, foliage: 'cone', color: { r: 0.2, g: 0.33, b: 0.21 }, scale: [0.9, 1.9], share: 0.55 },
  { trunk: { r1: 0.14, r2: 0.22, h: 1.6 }, foliage: 'cone2', color: { r: 0.24, g: 0.38, b: 0.26 }, scale: [0.55, 1.1], share: 0.3 },
  { trunk: { r1: 0.22, r2: 0.3, h: 2.8 }, foliage: 'blob', color: { r: 0.28, g: 0.4, b: 0.24 }, scale: [0.7, 1.25], share: 0.15 },
]

function scatterForest(total: number) {
  const counts = SPECIES.map((s) => Math.round(total * s.share))
  const spots: Array<{ x: number; z: number; h: number; species: number; scale: number; rot: number }> = []

  for (const [si, sp] of SPECIES.entries()) {
    let placed = 0
    let guard = 0
    while (placed < counts[si] && guard < counts[si] * 40) {
      guard++
      const x = (Math.random() - 0.5) * (terrain.size * 0.94)
      const z = (Math.random() - 0.5) * (terrain.size * 0.94)
      if (Math.hypot(x - spawn.x, z - spawn.z) < 30) continue
      const h = terrain.heightAt(x, z)
      if (h < terrain.waterLevel + 1.0) continue
      if (terrain.slopeAt(x, z) > 0.62) continue
      // clareiras: mancha de densidade variável
      if (fbm(x * 0.02 + 3, z * 0.02 - 7, 3) < 0.4) continue
      spots.push({
        x,
        z,
        h,
        species: si,
        scale: sp.scale[0] + Math.random() * (sp.scale[1] - sp.scale[0]),
        rot: Math.random() * Math.PI * 2,
      })
      placed++
    }
  }

  for (const [si, sp] of SPECIES.entries()) {
    const list = spots.filter((s) => s.species === si)
    if (!list.length) continue

    const trunkGeo = new THREE.CylinderGeometry(sp.trunk.r1, sp.trunk.r2, sp.trunk.h, 5)
    const trunkMat = new THREE.MeshLambertMaterial({ color: '#5a4430', flatShading: true })
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, list.length)

    const foliageMat = new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true })
    const foliageGeo =
      sp.foliage === 'blob'
        ? new THREE.IcosahedronGeometry(1.9, 0)
        : sp.foliage === 'cone2'
          ? new THREE.ConeGeometry(1.1, 3.4, 7)
          : new THREE.ConeGeometry(1.45, 5.2, 7)
    const foliage = new THREE.InstancedMesh(foliageGeo, foliageMat, list.length)

    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const p = new THREE.Vector3()
    const s = new THREE.Vector3()
    const col = new THREE.Color()
    const up = new THREE.Vector3(0, 1, 0)

    list.forEach((t, i) => {
      q.setFromAxisAngle(up, t.rot)
      s.set(t.scale, t.scale * (0.92 + Math.random() * 0.25), t.scale)

      p.set(t.x, t.h - 0.1 + (sp.trunk.h / 2) * t.scale, t.z)
      m.compose(p, q, s)
      trunks.setMatrixAt(i, m)

      const topY =
        sp.foliage === 'blob' ? t.h + 3.2 * t.scale : t.h - 0.1 + (sp.trunk.h + 2.4) * t.scale
      p.set(t.x, topY, t.z)
      m.compose(p, q, s)
      foliage.setMatrixAt(i, m)

      const v = 0.78 + Math.random() * 0.34
      col.setRGB(sp.color.r * v, sp.color.g * v, sp.color.b * v)
      foliage.setColorAt(i, col)
    })

    trunks.instanceMatrix.needsUpdate = true
    foliage.instanceMatrix.needsUpdate = true
    scene.add(trunks, foliage)

    // árvores grandes viram ponto de ancoragem do guincho
    for (const t of list) {
      if (t.scale > 1.1 && anchors.length < 220) anchors.push(new THREE.Vector3(t.x, t.h + 1.2, t.z))
    }
  }
}
scatterForest(isMobile ? 1500 : 1900)

// grama: tufos em billboard com vento (1 draw call)
const grass = new GrassField(terrain, isMobile ? 6500 : 8200, {
  x: spawn.x,
  z: spawn.z,
  radius: 26,
})
scene.add(grass.mesh)

// nuvens em blocos (low-poly, sem textura): arcade e sem artefato de sprite
{
  const puffs = isMobile ? 18 : 34
  const geo = new THREE.IcosahedronGeometry(1, 0)
  const mat = new THREE.MeshLambertMaterial({
    color: '#ffffff',
    emissive: '#8fa8bd',
    emissiveIntensity: 0.55,
    flatShading: true,
    fog: true,
  })
  const clouds = new THREE.InstancedMesh(geo, mat, puffs)
  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const clusterA = Math.PI * 2
  let k = 0
  const clusters = Math.max(3, Math.round(puffs / 3))
  for (let c = 0; c < clusters; c++) {
    const a = Math.random() * clusterA
    const r = 620 + Math.random() * 760
    const cx = Math.cos(a) * r
    const cz = Math.sin(a) * r
    const cy = 260 + Math.random() * 150
    const spread = 34 + Math.random() * 34
    const n = 2 + Math.floor(Math.random() * 3)
    for (let i = 0; i < n && k < puffs; i++, k++) {
      const sc = 16 + Math.random() * 20
      q.setFromEuler(new THREE.Euler(Math.random() * 3, Math.random() * 3, Math.random() * 3))
      m.compose(
        new THREE.Vector3(
          cx + (Math.random() - 0.5) * spread * 2,
          cy + (Math.random() - 0.5) * 8,
          cz + (Math.random() - 0.5) * spread,
        ),
        q,
        new THREE.Vector3(sc * 1.5, sc * 0.55, sc),
      )
      clouds.setMatrixAt(k, m)
    }
  }
  clouds.count = k
  clouds.instanceMatrix.needsUpdate = true
  clouds.frustumCulled = false
  scene.add(clouds)
}

// ---------------------------------------------------------------- câmera por toque
const el = renderer.domElement
const pointers = new Map<number, { x: number; y: number }>()
let pinchDist = 0

el.addEventListener('pointerdown', (e) => {
  el.setPointerCapture(e.pointerId)
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()]
    pinchDist = Math.hypot(a.x - b.x, a.y - b.y)
  }
})

el.addEventListener('pointermove', (e) => {
  const prev = pointers.get(e.pointerId)
  if (!prev) return
  const dx = e.clientX - prev.x
  const dy = e.clientY - prev.y
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })

  if (pointers.size === 1) rig.drag(dx, dy)
  else if (pointers.size === 2) {
    const [a, b] = [...pointers.values()]
    const d = Math.hypot(a.x - b.x, a.y - b.y)
    rig.zoomBy(pinchDist - d)
    pinchDist = d
  }
})
const endPointer = (e: PointerEvent) => pointers.delete(e.pointerId)
el.addEventListener('pointerup', endPointer)
el.addEventListener('pointercancel', endPointer)

// ---------------------------------------------------------------- orientação
const rotateEl = document.getElementById('rotate')!
const skipBtn = document.getElementById('btn-rotate-skip') as HTMLButtonElement
let portraitOk = false

function updateOrientation() {
  const portrait = innerHeight > innerWidth
  const coarse = matchMedia('(pointer: coarse)').matches
  rotateEl.classList.toggle('show', portrait && coarse && !portraitOk)
}
skipBtn.addEventListener('click', () => {
  portraitOk = true
  updateOrientation()
})
addEventListener('resize', updateOrientation)
updateOrientation()

// ---------------------------------------------------------------- HUD
const fpsEl = document.getElementById('fps')!
fpsEl.textContent = 'carregando canteiro…'
const loadFill = document.getElementById('loadFill')!
const loadPct = document.getElementById('loadPct')!
const mRpm = document.getElementById('m-rpm') as HTMLElement
const mFuel = document.getElementById('m-fuel') as HTMLElement
const mCond = document.getElementById('m-cond') as HTMLElement
const mTilt = document.getElementById('m-tilt') as HTMLElement
const warnEl = document.getElementById('warn') as HTMLElement
const LAYER_NAMES = ['topsoil', 'cascalho', 'argila']

// R abastece somente no tanque do acampamento
addEventListener('keydown', (e) => {
  if (e.code !== 'KeyR') return
  const d = Math.hypot(machine.x - dieselPos.x, machine.z - dieselPos.z)
  if (d < 9 && machine.fuel < 0.999) refuelTimer = 4
  else if (d >= 9) {
    toast = 'POSTO DE DIESEL FICA NO ACAMPAMENTO'
    toastTimer = 1.8
  }
})

// ---------------------------------------------------------------- loop
const clock = new THREE.Clock()
let acc = 0
let frames = 0
let cutFx = 0
let dustFx = 0
let grassFx = 0
let impactFx = 0

function tick() {
  const dt = Math.min(clock.getDelta(), 0.05)
  objetos?.update(dt)
  excavatorPosicao.copy(excavator.position)
  poolTerra?.update(dt, excavatorPosicao)

  machine.update(dt, input)
  grains.update(dt)
  terrain.flush()
  grass.update(clock.elapsedTime)
  rig.update(dt)

  // ---- grama acompanha a escavação (sem tufo flutuando sobre buraco)
  grassFx -= dt
  if (grassFx <= 0) {
    grassFx = 0.45
    grass.refreshAround(machine.x, machine.z, 16)
    const tipNow = machine.tipWorld
    grass.refreshAround(tipNow.x, tipNow.z, 10)
  }

  // ---- efeitos de terra
  const tip = machine.tipWorld
  cutFx -= dt
  /**
   * Poeira depende do solo do lugar: areia levanta nuvem mesmo úmida, barro não
   * levanta nenhuma. Antes era só o "molhado global" do mapa.
   */
  const poeiraEm = (x: number, z: number) => {
    const solo = terrain.solo.defAt(x, z)
    if (solo.umidade > 0.45) return false
    return Math.random() < solo.def.poeira * (1 - solo.umidade)
  }
  if (machine.events.cut > 0.0004 && cutFx <= 0) {
    cutFx = 0.07
    debris.spawn(tip.x, tip.y + 0.1, tip.z, isMobile ? 1 : 3, 0, 0, 0.75)
    if (poeiraEm(tip.x, tip.z)) dust.spawn(tip.x, tip.y + 0.2, tip.z, 1, 0.8)
  }
  if (machine.events.dump > 0.002 && impactFx <= 0) {
    impactFx = 0.3
    audio.impact(Math.min(1, 0.35 + machine.events.dump * 1.4))
  }
  if (machine.events.cut > 0.002 && Math.random() < 0.06) audio.scrape(0.7)
  if (machine.events.dump > 0.0004 && Math.random() < 0.95) {
    debris.spawn(tip.x, tip.y - 0.15, tip.z, isMobile ? 2 : 3, 0, 0, 0.6, true)
    if (Math.random() < 0.5 && poeiraEm(tip.x, tip.z)) dust.spawn(tip.x, tip.y - 0.2, tip.z, 2, 1.2)
  }
  if (machine.events.spill > 0.0002 && Math.random() < 0.5) {
    debris.spawn(tip.x, tip.y, tip.z, 1, 0, 0, 0.5)
  }

  // poeira da esteira em solo seco
  dustFx -= dt
  if (dustFx <= 0 && Math.abs(machine.speed) > 1.1) {
    dustFx = 0.22
    const bx = machine.x - Math.sin(machine.yaw) * 2.2
    const bz = machine.z - Math.cos(machine.yaw) * 2.2
    if (poeiraEm(bx, bz)) dust.spawn(bx, terrain.heightAt(bx, bz) + 0.25, bz, 1, 0.9)
  }

  // ---- guincho: puxa a máquina na direção da âncora
  if (anchorTarget) {
    const dx = anchorTarget.x - machine.x
    const dz = anchorTarget.z - machine.z
    const dist = Math.hypot(dx, dz)
    const cable = Math.hypot(dx, dz, anchorTarget.y - (machine.position.y + 1.4))
    if (dist < 4.5 || cable > 34) {
      anchorTarget = null
      winchLine.visible = false
    } else {
      const k = 1.15 / Math.max(1, dist)
      machine.x += dx * k * dt * 1.6
      machine.z += dz * k * dt * 1.6
      machine.sink = Math.max(0, machine.sink - 0.55 * dt)
      machine.speed = 0
      winchTimer += dt
      if (winchTimer > 0.5) {
        winchTimer = 0
        dust.spawn(machine.x, terrain.heightAt(machine.x, machine.z) + 0.3, machine.z, 1, 0.7)
      }
      const arr = winchGeo.attributes.position.array as Float32Array
      arr[0] = machine.x
      arr[1] = machine.position.y + 1.35
      arr[2] = machine.z
      arr[3] = anchorTarget.x
      arr[4] = anchorTarget.y
      arr[5] = anchorTarget.z
      winchGeo.attributes.position.needsUpdate = true
    }
  }

  // ---- abastecimento no posto
  if (refuelTimer > 0) {
    const d = Math.hypot(machine.x - dieselPos.x, machine.z - dieselPos.z)
    if (d > 10 || machine.fuel >= 0.999) {
      refuelTimer = 0
    } else {
      refuelTimer -= dt
      machine.fuel = Math.min(1, machine.fuel + dt / 3.6)
    }
  }

  debris.update(dt)
  dust.update(dt)

  const sx = machine.x
  const sz = machine.z
  blobShadow.position.set(sx, terrain.heightAt(sx, sz) + 0.08, sz)
  blobShadow.rotation.y = machine.yaw

  // sol/lua acompanham a máquina para a sombra dinâmica caber no mapa
  weather.update(dt, machine.position)
  terrain.wetness = weather.wetness
  terrain.solo.molhar(dt, weather.rainIntensity, terrain.wetness)
  machine.setLights(weather.isNight, weather.raining)
  sun.target.position.set(sx, machine.position.y, sz)
  sun.position.set(
    sx + weather.sunDir.x * 120,
    machine.position.y + Math.max(25, weather.sunDir.y * 120),
    sz + weather.sunDir.z * 120,
  )
  moon.position.set(sx - 70, machine.position.y + 90, sz - 60)
  ;(scene.fog as THREE.Fog).near = 170 - 70 * weather.rainIntensity
  ;(scene.fog as THREE.Fog).far = 470 - 240 * weather.rainIntensity
  sky.position.set(camera.position.x, 0, camera.position.z)

  if (machine.digging) {
    camera.position.x += (Math.random() - 0.5) * 0.045
    camera.position.y += (Math.random() - 0.5) * 0.045
    camera.position.z += (Math.random() - 0.5) * 0.045
  }

  // poeira e torrões levantados pelas esteiras/pneus
  {
    const spd = Math.abs(machine.speed)
    dustTimer += dt
    if (spd > 0.55 && dustTimer > 0.11) {
      dustTimer = 0
      const back = 1.7
      const bx = machine.x - Math.sin(machine.yaw) * back
      const bz = machine.z - Math.cos(machine.yaw) * back
      const gy = terrain.heightAt(bx, bz)
      const power = Math.min(1.6, spd / 2)
      dust.spawn(bx, gy + 0.25, bz, Math.abs(machine.speed) > 1.6 ? 2 : 1, power)
      if (terrain.wetness > 0.35) {
        // lama: torrões em vez de poeira
        const bx2 = bx - Math.cos(machine.yaw) * 0.9
        const bz2 = bz + Math.sin(machine.yaw) * 0.9
        dust.spawn(bx2, terrain.heightAt(bx2, bz2) + 0.2, bz2, 1, power * 0.8)
      }
    }
  }

  audio.update({
    rpm: machine.rpm,
    hydraulic: machine.hydraulicIntensity,
    digging: machine.digging ? Math.min(1, 0.5 + machine.load * 0.5) : 0,
    load: machine.load,
    speed: machine.speed,
    wheeled: machine === loader,
  })


  renderer.render(scene, camera)

  acc += dt
  frames++
  if (acc > 0.4) {
    const fps = frames / acc
    acc = 0
    frames = 0
    // se o aparelho não aguentar, desliga sombra dinâmica sozinho
    if (shadowsOn && isMobile) {
      lowFpsStreak = fps < 42 ? lowFpsStreak + 1 : 0
      if (lowFpsStreak >= 3) {
        shadowsOn = false
        renderer.shadowMap.enabled = false
        sun.castShadow = false
        scene.traverse((o) => {
          const mesh = o as THREE.Mesh
          if (mesh.material) (mesh.material as THREE.Material).needsUpdate = true
        })
      }
    }

    const layer = LAYER_NAMES[terrain.layerAt(tip.x, tip.z)]
    const kmh = Math.abs(machine.speed) * 3.6
    const minutes = Math.floor(weather.time * 1440)
    const clock = `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
    const skyLabel = weather.raining ? 'chuva' : weather.isNight ? 'noite' : 'claro'
    fpsEl.textContent = `${clock} ${skyLabel} · ${fps.toFixed(0)} fps · ${layer} · ${kmh.toFixed(1)} km/h`

    const pct = Math.round(machine.load * 100)
    // m³ + % como no Groundwork: "1,40 m³ · 64%". Capacidade vem do
    // `CAPACITY_M3` do excavator (2,2 m³); a pá-carregadeira e o trator usam
    // o próprio `load` normalizado, então o volume é sempre coerente.
    const capM3 = (machine as unknown as { capacidadeM3?: number }).capacidadeM3 ?? 2.2
    const m3 = machine.load * capM3
    loadFill.style.width = `${pct}%`
    loadPct.textContent = `${m3.toFixed(2).replace('.', ',')} m³ · ${pct}%`

    mRpm.style.width = `${Math.round(machine.rpm * 100)}%`
    mFuel.style.width = `${Math.round(machine.fuel * 100)}%`
    mCond.style.width = `${Math.round(machine.condition * 100)}%`
    mTilt.textContent = `${(machine.root.rotation.x * -57.3).toFixed(0)}°`
    paintSound()
    applyLines()

    if (toastTimer > 0) toastTimer -= dt

    const nearDiesel =
      Math.hypot(machine.x - dieselPos.x, machine.z - dieselPos.z) < 9 && machine.fuel < 0.999

    let warn = ''
    if (machine.stuck) warn = 'ATOLADO · RÉ OU GUINCHO (G)'
    else if (anchorTarget) warn = 'GUINCHO PRESO · PUXANDO'
    else if (refuelTimer > 0) warn = 'ABASTECENDO…'
    else if (machine.stalled) warn = 'EMPAQUADO'
    else if (machine.stability < 0.32) warn = 'RISCO DE TOMBAMENTO · BAIXE A CARGA'
    else if (audio.enabled && audio.started && !audio.running) warn = 'TOQUE NA TELA PARA O SOM'
    else if (nearDiesel) warn = 'POSTO DE DIESEL · R ABASTECE'
    else if (machine.fuel < 0.15) warn = 'DIESEL BAIXO'
    else if (Math.abs(machine.root.rotation.x) > 0.35) warn = 'INCLINAÇÃO ALTA'
    if (toastTimer > 0) {
      warnEl.textContent = toast
      warnEl.classList.add('show')
    } else {
      warnEl.textContent = warn
      warnEl.classList.toggle('show', warn !== '')
    }
  }

  requestAnimationFrame(tick)
}
tick()

// ---------------------------------------------------------------- app / PWA
// aberto pela tela de início do iPhone o jogo roda em tela cheia (sem Safari)
const standalone =
  matchMedia('(display-mode: standalone)').matches ||
  matchMedia('(display-mode: fullscreen)').matches ||
  (navigator as unknown as { standalone?: boolean }).standalone === true

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => undefined)
  })
}

// dica de instalação: só no iOS, só no Safari, só uma vez
{
  const ua = navigator.userAgent
  const ios =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const el = document.getElementById('install')
  const ok = document.getElementById('install-ok')
  let seen = ''
  try {
    seen = localStorage.getItem('garimpo-install-tip') ?? ''
  } catch {
    seen = ''
  }
  if (el && ok && ios && !standalone && !seen) {
    const hide = () => {
      el.classList.remove('show')
      try {
        localStorage.setItem('garimpo-install-tip', '1')
      } catch {
        /* nada */
      }
    }
    setTimeout(() => el.classList.add('show'), 2400)
    ok.addEventListener('click', hide)
    setTimeout(hide, 16000)
  }
}

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
  renderer.setSize(innerWidth, innerHeight)
})
