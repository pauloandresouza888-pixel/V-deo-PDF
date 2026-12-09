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
  opts: { w?: number; h?: number; yaw?: number; pitch?: number; file: string; focus?: Box },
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
  for (let y = 0; y < H; y++) {
    const t = y / H
    const r = Math.round(226 - 60 * t)
    const g = Math.round(235 - 55 * t)
    const b = Math.round(245 - 45 * t)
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

  let written = 0
  for (let i = 0; i < depth.length; i++) if (depth[i] > -Infinity) written++
  console.log('pixels cobertos:', written, 'de', W * H)
  const header = Buffer.from(`P6\n${W} ${H}\n255\n`, 'ascii')
  fs.writeFileSync(opts.file, Buffer.concat([header, Buffer.from(px)]))
  console.log('escrito', opts.file, '| triângulos', tris.length)
}


// ================= CAÇAMBA CHEIA / DESPEJANDO (terra granular) =================
import { GranularLoad } from '../src/fx/granular'
import { Loader } from '../src/machines/loader'

const scene2 = new THREE.Scene()
const terrain = new Terrain({ size: 120, segments: 60, waterLevel: -50 })
const machine = new Excavator(terrain, { x: 0, z: 0 })
const idle = { track: { x: 0, y: 0 }, arm: { x: 0, y: 0 }, swing: 0, bucketCmd: 0 }
const grains = new GranularLoad(scene2, terrain, { cap: 900, perBucket: 240 })
scene2.add(machine.root)
machine.grains = grains
grains.bind(machine.bucketPivot, machine.pocket)
for (let i = 0; i < 6; i++) machine.update(1 / 60, idle as any)
machine.load = 1
for (let i = 0; i < 90; i++) {
  machine.update(1 / 60, idle as any)
  grains.update(1 / 60)
}
machine.root.updateMatrixWorld(true)
const tris = collect(scene2)
const box = (x: number, y: number, z: number, dx: number, dy: number, dz: number) =>
  new THREE.Box3(new THREE.Vector3(x - dx, y - dy, z - dz), new THREE.Vector3(x + dx, y + dy, z + dz))
const t = machine.tipWorld
render(tris, { file: '/tmp/g-full.png', yaw: -1.15, pitch: 0.42, w: 720, h: 560, focus: box(t.x, t.y + 0.5, t.z, 1.0, 0.9, 1.0) })

// despejando: solta a carga e deixa cair alguns quadros
machine.load = 0.35
machine.bucket = -0.8
machine.bucketPivot.rotation.x = -machine.bucket
machine.root.updateMatrixWorld(true)
grains.release(1.6, machine.tipWorld, new THREE.Vector3(0.5, 0, 0.4), machine.bucketPivot)
for (let i = 0; i < 14; i++) grains.update(1 / 60)
machine.root.updateMatrixWorld(true)
const tris2 = collect(scene2)
render(tris2, { file: '/tmp/g-fall.png', yaw: -1.0, pitch: 0.34, w: 720, h: 560, focus: box(t.x, t.y - 0.2, t.z, 1.3, 1.2, 1.3) })

// vistas limpas da caçamba (pose neutra)
machine.bucket = 0.15
machine.bucketPivot.rotation.x = -machine.bucket
machine.load = 0.7
for (let i = 0; i < 40; i++) grains.setFill(0.7, machine.bucketPivot)
machine.root.updateMatrixWorld(true)
const t3 = machine.tipWorld
render(collect(scene2), { file: '/tmp/b-side.png', yaw: -1.55, pitch: 0.12, w: 760, h: 520, focus: box(t3.x - 0.1, t3.y, t3.z - 0.1, 0.95, 0.75, 0.95) })
render(collect(scene2), { file: '/tmp/b-front.png', yaw: -0.35, pitch: 0.55, w: 760, h: 520, focus: box(t3.x, t3.y + 0.1, t3.z, 0.95, 0.7, 0.95) })

// pose REAL de repouso, caçamba cheia, de lado e de frente
for (let i = 0; i < 3; i++) machine.update(1 / 60, idle as any)
machine.load = 1
for (let i = 0; i < 90; i++) { machine.update(1 / 60, idle as any); grains.update(1 / 60) }
machine.root.updateMatrixWorld(true)
const t4 = machine.tipWorld
render(collect(scene2), { file: '/tmp/r-side.png', yaw: -1.62, pitch: 0.1, w: 780, h: 520, focus: box(t4.x, t4.y + 0.25, t4.z, 1.0, 0.85, 1.0) })
render(collect(scene2), { file: '/tmp/r-top.png', yaw: -0.9, pitch: 0.95, w: 780, h: 520, focus: box(t4.x, t4.y + 0.2, t4.z, 0.95, 0.7, 0.95) })
let held = 0, free = 0, settled = 0
for (const c of (grains as any).clods) {
  if (!c.on) continue
  if (c.held) held++
  else if (c.settled) settled++
  else free++
}
console.log('torrões: presos', held, '| caindo', free, '| no chão', settled, '| triângulos', tris2.length)


// ================= PÁ CARREGADEIRA COM CAÇAMBA CHEIA =================
const scene3 = new THREE.Scene()
const terrain3 = new Terrain({ size: 120, segments: 60, waterLevel: -50 })
terrain3.flattenArea(0, 6, 30, 0)
const ld = new Loader(terrain3, { x: 0, z: 0 })
const g3 = new GranularLoad(scene3, terrain3, { cap: 900, perBucket: 460 })
scene3.add(ld.root)
ld.grains = g3
g3.bind(ld.bucketPivot, ld.pocket)
for (let i = 0; i < 6; i++) ld.update(1 / 60, idle as any)
ld.load = 1
for (let i = 0; i < 110; i++) { ld.update(1 / 60, idle as any); g3.update(1 / 60) }
ld.root.updateMatrixWorld(true)
const tp = ld.tipWorld
const bb2 = (x: number, y: number, z: number) => new THREE.Box3(new THREE.Vector3(x - 1.5, y - 1.0, z - 1.5), new THREE.Vector3(x + 1.5, y + 1.1, z + 1.5))
render(collect(scene3), { file: '/tmp/l-full.png', yaw: -0.75, pitch: 0.55, w: 820, h: 560, focus: bb2(tp.x, tp.y + 0.4, tp.z) })
render(collect(scene3), { file: '/tmp/l-side.png', yaw: -1.6, pitch: 0.18, w: 820, h: 560, focus: bb2(tp.x, tp.y + 0.4, tp.z) })
console.log('pá: presos', (g3 as any).clods.filter((c: any) => c.on && c.held).length)
