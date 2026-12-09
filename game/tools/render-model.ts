/**
 * Ferramenta de desenvolvimento: renderiza as máquinas em imagens (software
 * rasterizer, sem WebGL) para conferir o modelo sem abrir o navegador.
 *
 *   npx esbuild tools/render-model.ts --bundle --format=esm --platform=node \
 *     --outfile=/tmp/r.mjs && node /tmp/r.mjs
 */
import * as THREE from 'three'
import * as fs from 'node:fs'
import { Terrain } from '../src/world/terrain'
import { Excavator } from '../src/machines/excavator'
import { Loader } from '../src/machines/loader'
import { Dozer } from '../src/machines/dozer'
import { GranularLoad } from '../src/fx/granular'

type Tri = { a: THREE.Vector3; b: THREE.Vector3; c: THREE.Vector3; col: THREE.Color }

function collect(root: THREE.Object3D): Tri[] {
  root.updateMatrixWorld(true)
  const out: Tri[] = []
  const va = new THREE.Vector3()
  const vb = new THREE.Vector3()
  const vc = new THREE.Vector3()

  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!(mesh as any).isMesh) return
    if (!mesh.visible || !o.parent) return
    const geo = mesh.geometry as THREE.BufferGeometry
    const pos = geo.attributes.position
    if (!pos) return
    const idx = geo.index
    const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
    const mm = mat as THREE.MeshLambertMaterial
    const col = (mm?.color ? mm.color.clone() : new THREE.Color(0xaaaaaa))
    if (mm && (mm as any).transparent && (mm as any).opacity < 0.8) col.lerp(new THREE.Color(0x9fd0e8), 0.55)

    const instances: THREE.Matrix4[] = []
    if ((mesh as any).isInstancedMesh) {
      const im = mesh as THREE.InstancedMesh
      for (let i = 0; i < im.count; i++) {
        const m = new THREE.Matrix4()
        im.getMatrixAt(i, m)
        instances.push(m)
      }
    } else {
      instances.push(new THREE.Matrix4())
    }

    const total = idx ? idx.count : pos.count
    let ii = -1
    for (const inst of instances) {
      ii++
      if (mesh.instanceColor) {
        col.copy(new THREE.Color().fromBufferAttribute(mesh.instanceColor, ii))
      }
      const world = new THREE.Matrix4().multiplyMatrices(mesh.matrixWorld, inst)
      for (let i = 0; i < total; i += 3) {
        const ia = idx ? idx.getX(i) : i
        const ib = idx ? idx.getX(i + 1) : i + 1
        const ic = idx ? idx.getX(i + 2) : i + 2
        va.fromBufferAttribute(pos, ia).applyMatrix4(world)
        vb.fromBufferAttribute(pos, ib).applyMatrix4(world)
        vc.fromBufferAttribute(pos, ic).applyMatrix4(world)
        out.push({ a: va.clone(), b: vb.clone(), c: vc.clone(), col })
      }
    }
  })
  return out
}

type Box = { min: THREE.Vector3; max: THREE.Vector3 } | null

function render(
  tris: Tri[],
  opts: {
    w?: number
    h?: number
    yaw?: number
    pitch?: number
    file: string
    focus?: Box
    bg?: [number, number, number]
    pad?: number
    lines?: Array<[THREE.Vector3, THREE.Vector3]>
  },
) {
  const W = opts.w ?? 900
  const H = opts.h ?? 620
  const yaw = opts.yaw ?? -0.9
  const pitch = opts.pitch ?? 0.28

  const eye = new THREE.Vector3(
    Math.sin(yaw) * Math.cos(pitch),
    Math.sin(pitch),
    Math.cos(yaw) * Math.cos(pitch),
  ).normalize()
  const worldUp = new THREE.Vector3(0, 1, 0)
  const right = new THREE.Vector3().crossVectors(worldUp, eye).normalize()
  const up = new THREE.Vector3().crossVectors(eye, right).normalize()

  // enquadrar (opcionalmente só numa região)
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
  let minD = Infinity, maxD = -Infinity
  const focus = opts.focus
  const corners: THREE.Vector3[] = []
  if (focus) {
    for (const x of [focus.min.x, focus.max.x])
      for (const y of [focus.min.y, focus.max.y])
        for (const z of [focus.min.z, focus.max.z]) corners.push(new THREE.Vector3(x, y, z))
  }
  for (const t of tris) {
    const pts = focus ? corners : [t.a, t.b, t.c]
    for (const p of pts) {
      const x = p.dot(right)
      const y = p.dot(up)
      const d = p.dot(eye)
      minX = Math.min(minX, x); maxX = Math.max(maxX, x)
      minY = Math.min(minY, y); maxY = Math.max(maxY, y)
      minD = Math.min(minD, d); maxD = Math.max(maxD, d)
    }
  }
  if (!Number.isFinite(minX) || !Number.isFinite(maxX)) {
    console.log('!! enquadramento inválido', { minX, maxX, minY, maxY })
  }
  if (opts.focus) {
    console.log('focus bounds', { minX: minX.toFixed(2), maxX: maxX.toFixed(2), minY: minY.toFixed(2), maxY: maxY.toFixed(2) })
  }
  const pad = 0.06
  const spanX = (maxX - minX) * (1 + pad * 2)
  const spanY = (maxY - minY) * (1 + pad * 2)
  const scale = Math.min(W / spanX, H / spanY)
  const cx = (minX + maxX) / 2
  const cy = (minY + maxY) / 2

  if (opts.focus) console.log('scale', scale.toFixed(1), 'cx', cx.toFixed(2), 'cy', cy.toFixed(2))
  const px = new Uint8Array(W * H * 3)
  const depth = new Float32Array(W * H).fill(-Infinity)

  // fundo gradiente
  const bg = opts.bg
  for (let y = 0; y < H; y++) {
    const t = y / H
    const r = bg ? bg[0] : Math.round(226 - 60 * t)
    const g = bg ? bg[1] : Math.round(235 - 55 * t)
    const b = bg ? bg[2] : Math.round(245 - 45 * t)
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3
      px[i] = r; px[i + 1] = g; px[i + 2] = b
    }
  }

  const light = new THREE.Vector3(0.45, 0.85, 0.3).normalize()
  const n = new THREE.Vector3()
  const e1 = new THREE.Vector3()
  const e2 = new THREE.Vector3()

  for (const t of tris) {
    e1.copy(t.b).sub(t.a)
    e2.copy(t.c).sub(t.a)
    n.crossVectors(e1, e2)
    if (n.lengthSq() < 1e-12) continue
    n.normalize()

    const shade = 0.35 + 0.65 * Math.abs(n.dot(light))
    const lin = (v: number) => Math.min(255, Math.round(Math.pow(Math.max(0, Math.min(1, v * shade)), 1 / 2.2) * 255))
    const r = lin(t.col.r)
    const g = lin(t.col.g)
    const b = lin(t.col.b)

    const P = [t.a, t.b, t.c].map((p) => ({
      x: (p.dot(right) - cx) * scale + W / 2,
      y: H / 2 - (p.dot(up) - cy) * scale,
      d: p.dot(eye),
    }))

    const minPX = Math.max(0, Math.floor(Math.min(P[0].x, P[1].x, P[2].x)))
    const maxPX = Math.min(W - 1, Math.ceil(Math.max(P[0].x, P[1].x, P[2].x)))
    const minPY = Math.max(0, Math.floor(Math.min(P[0].y, P[1].y, P[2].y)))
    const maxPY = Math.min(H - 1, Math.ceil(Math.max(P[0].y, P[1].y, P[2].y)))
    const area = (P[1].x - P[0].x) * (P[2].y - P[0].y) - (P[2].x - P[0].x) * (P[1].y - P[0].y)
    if (Math.abs(area) < 1e-9) continue

    for (let y = minPY; y <= maxPY; y++) {
      for (let x = minPX; x <= maxPX; x++) {
        const w0 = ((P[1].x - x) * (P[2].y - y) - (P[2].x - x) * (P[1].y - y)) / area
        const w1 = ((P[2].x - x) * (P[0].y - y) - (P[0].x - x) * (P[2].y - y)) / area
        const w2 = 1 - w0 - w1
        if (w0 < -0.002 || w1 < -0.002 || w2 < -0.002) continue
        const d = w0 * P[0].d + w1 * P[1].d + w2 * P[2].d
        const k = y * W + x
        if (d <= depth[k]) continue
        depth[k] = d
        const i = k * 3
        px[i] = r; px[i + 1] = g; px[i + 2] = b
      }
    }
  }

  // contornos (linhas) por cima, com oclusão aproximada por profundidade
  if (opts.lines) {
    const put = (x: number, y: number, d: number) => {
      if (x < 0 || y < 0 || x >= W || y >= H) return
      const k = y * W + x
      if (d < depth[k] - 0.05) return
      const i = k * 3
      px[i] = 24; px[i + 1] = 22; px[i + 2] = 18
    }
    for (const [a, b] of opts.lines) {
      const A = { x: (a.dot(right) - cx) * scale + W / 2, y: H / 2 - (a.dot(up) - cy) * scale, d: a.dot(eye) }
      const B = { x: (b.dot(right) - cx) * scale + W / 2, y: H / 2 - (b.dot(up) - cy) * scale, d: b.dot(eye) }
      const steps = Math.max(1, Math.ceil(Math.max(Math.abs(B.x - A.x), Math.abs(B.y - A.y))))
      for (let i = 0; i <= steps; i++) {
        const t = i / steps
        put(Math.round(A.x + (B.x - A.x) * t), Math.round(A.y + (B.y - A.y) * t), A.d + (B.d - A.d) * t)
      }
    }
  }

  let written = 0
  for (let i = 0; i < depth.length; i++) if (depth[i] > -Infinity) written++
  console.log('pixels cobertos:', written, 'de', W * H)
  const header = Buffer.from(`P6\n${W} ${H}\n255\n`, 'ascii')
  fs.writeFileSync(opts.file, Buffer.concat([header, Buffer.from(px)]))
  console.log('escrito', opts.file, '| triângulos', tris.length)
}

// ---- monta as máquinas em terreno plano
const terrain = new Terrain({ size: 80, segments: 40, waterLevel: -50 })
const excavator = new Excavator(terrain, { x: 0, z: 0 })
const loader = new Loader(terrain, { x: 0, z: 0 })
const dozer = new Dozer(terrain, { x: 0, z: 0 })

const idle = { track: { x: 0, y: 0 }, arm: { x: 0, y: 0 }, swing: 0, bucketCmd: 0 }
for (let i = 0; i < 4; i++) {
  excavator.update(1 / 60, idle as any)
  loader.update(1 / 60, idle as any)
  dozer.update(1 / 60, idle as any)
}

const exRoot = excavator.root
const exBase = exRoot.position.y
void exBase
exRoot.position.set(0, 0, 0)
exRoot.rotation.set(0, 0, 0)
exRoot.updateMatrixWorld(true)
const lRoot = loader.root
lRoot.position.set(0, 0, 0)
lRoot.rotation.set(0, 0, 0)
lRoot.updateMatrixWorld(true)

const dRoot = dozer.root
dRoot.position.set(0, 0, 0)
dRoot.rotation.set(0, 0, 0)
dRoot.updateMatrixWorld(true)
const dTris = collect(dRoot)

const tipE = excavator.tipWorld.clone()
const tipL = loader.tipWorld.clone()


const exTris = collect(exRoot)
const lTris = collect(lRoot)

const box = (p: THREE.Vector3, dx: number, dy: number, dz: number) =>
  new THREE.Box3(
    new THREE.Vector3(p.x - dx, p.y - dy, p.z - dz),
    new THREE.Vector3(p.x + dx, p.y + dy, p.z + dz),
  )

// segmentos de contorno das peças (mesma lista que o jogo usa)
const linhas: Array<[THREE.Vector3, THREE.Vector3]> = []
for (const l of excavator.outlines) {
  const pos = (l.geometry as THREE.BufferGeometry).attributes.position
  l.updateMatrixWorld(true)
  for (let i = 0; i < pos.count; i += 2) {
    const a = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(l.matrixWorld)
    const b = new THREE.Vector3().fromBufferAttribute(pos, i + 1).applyMatrix4(l.matrixWorld)
    linhas.push([a, b])
  }
}
console.log('segmentos de contorno:', linhas.length)
render(exTris, { file: '/tmp/excavator.png', yaw: -1.05, pitch: 0.24, lines: linhas })
render(exTris, { file: '/tmp/q-front.png', w: 620, h: 440, yaw: -2.5, pitch: 0.18, lines: linhas })
render(exTris, { file: '/tmp/q-rear.png', w: 620, h: 440, yaw: 0.75, pitch: 0.22, lines: linhas })
render(exTris, { file: '/tmp/q-top.png', w: 620, h: 440, yaw: -0.9, pitch: 1.0, lines: linhas })
render(exTris, { file: '/tmp/q-cab.png', w: 620, h: 440, yaw: -1.9, pitch: 0.3, focus: box(new THREE.Vector3(0, 2.2, 0.4), 1.6, 1.4, 1.6), lines: linhas })
render(exTris, { file: '/tmp/excavator-side.png', yaw: -Math.PI / 2, pitch: 0.05 })
render(exTris, { file: '/tmp/ex-bucket.png', yaw: -1.25, pitch: 0.34, focus: box(tipE, 1.3, 1.3, 1.3) })
render(exTris, { file: '/tmp/ex-bucket-front.png', yaw: -2.35, pitch: 0.2, focus: box(tipE, 1.4, 1.4, 1.4) })
// dozer trabalhando: lâmina baixa empurrando terra (mostra o monte na lâmina)
const d2 = new Dozer(terrain, { x: 0, z: -10 })
for (let i = 0; i < 420; i++) d2.update(1 / 60, { ...idle, track: { x: 0, y: 1 } } as any)
const d2Tris = collect(d2.root)
const d2tip = d2.tipWorld.clone()
console.log('dozer trabalhando: load', d2.load.toFixed(2), '| z', d2.z.toFixed(1))
render(d2Tris, {
  file: '/tmp/dozer-work.png',
  w: 780,
  h: 520,
  yaw: -1.15,
  pitch: 0.3,
  focus: box(d2tip, 1.6, 1.2, 1.6),
})

render(dTris, { file: '/tmp/dozer.png', yaw: -1.02, pitch: 0.22 })
render(dTris, { file: '/tmp/dozer-side.png', yaw: -Math.PI / 2, pitch: 0.04 })
render(dTris, { file: '/tmp/dozer-front.png', yaw: 0.03, pitch: 0.12 })
render(dTris, { file: '/tmp/dozer-rear.png', yaw: 2.35, pitch: 0.3 })
render(dTris, { file: '/tmp/dozer-top.png', yaw: 0.02, pitch: 1.05 })
render(dTris, {
  file: '/tmp/dozer-blade.png',
  w: 620,
  h: 460,
  yaw: -1.6,
  pitch: 0.3,
  focus: box(new THREE.Vector3(0, 0.9, 2.3), 1.9, 1.3, 1.1),
})
render(lTris, { file: '/tmp/loader.png', yaw: -1.05, pitch: 0.24 })
render(lTris, { file: '/tmp/loader-side.png', yaw: -Math.PI / 2, pitch: 0.05 })
render(lTris, { file: '/tmp/ld-bucket.png', yaw: -1.25, pitch: 0.34, focus: box(tipL, 1.9, 1.6, 1.9) })

// ---- conferência de pose da caçamba (perfil)
if (process.argv.includes('--bucket')) {
  const e = new Excavator(terrain, { x: 0, z: 0 })
  ;(e as any).load = 0
  for (let i = 0; i < 6; i++) e.update(1 / 60, { track: { x: 0, y: 0 }, arm: { x: 0, y: 0 }, swing: 0, bucketCmd: 0 } as any)
  e.root.updateMatrixWorld(true)
  console.log('pose', (e as any).boom.toFixed(2), (e as any).stick.toFixed(2), (e as any).bucket.toFixed(2))
  for (const [k, yaw] of [-0.7, -1.9, 2.2, 3.0].entries()) {
    render(collect(e.root), {
      file: `/tmp/pose-${k}.png`,
      w: 560,
      h: 430,
      yaw,
      pitch: 0.16,
      focus: box(e.tipWorld, 1.6, 1.4, 1.6),
    })
  }
}

// ---- conferência da caçamba CHEIA e despejando (terra granular de verdade)
if (process.argv.includes('--load')) {
  const run = (tag: string, dumpFrames: number) => {
    const sc = new THREE.Scene()
    const e = new Excavator(terrain, { x: 0, z: 0 })
    sc.add(e.root)
    const gr = new GranularLoad(sc, terrain, { mobile: false, cap: 1400 })
    e.grains = gr
    gr.bind(e.bucketPivot, e.pocket)
    const idle = { track: { x: 0, y: 0 }, arm: { x: 0, y: 0 }, swing: 0, bucketCmd: 0 }
    e.update(1 / 60, idle as any)
    ;(e as any).load = 1
    for (let i = 0; i < 60; i++) {
      e.update(1 / 60, idle as any)
      gr.update(1 / 60)
    }
    for (let i = 0; i < dumpFrames; i++) {
      e.update(1 / 60, { ...idle, bucketCmd: -1 } as any)
      gr.update(1 / 60)
    }
    e.root.updateMatrixWorld(true)
    for (const [k, yaw] of [2.2, -0.6].entries()) {
      render(collect(sc), {
        file: `/tmp/load-${tag}-${k}.png`,
        w: 560,
        h: 430,
        yaw,
        pitch: 0.5,
        focus: box(e.tipWorld, 1.7, 1.4, 1.7),
      })
    }
  }
  run('full', 0)
  run('dump', 55)
  run('dump2', 110)
}
