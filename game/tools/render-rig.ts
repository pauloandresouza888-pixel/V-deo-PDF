/**
 * Ferramenta de desenvolvimento: monta a escavadeira do GLB (mesmo código do
 * jogo) e renderiza em imagens, sem WebGL.
 *
 *   npx esbuild tools/render-rig.ts --bundle --format=esm --platform=node \
 *     --outfile=/tmp/rr.mjs && node /tmp/rr.mjs
 */
import * as THREE from 'three'
import * as fs from 'node:fs'
import { Terrain } from '../src/world/terrain'
import { Excavator } from '../src/machines/excavator'
import { loadExcavatorRig } from '../src/machines/excavatorRig'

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
const path = process.argv[2] ?? 'public/models/escavadeira.glb'
const buf = fs.readFileSync(path)
const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer

const rig = await loadExcavatorRig(path, ab)
if (!rig) throw new Error('rig nulo')
console.log('rig:', {
  boomLen: rig.boomLen.toFixed(2),
  stickLen: rig.stickLen.toFixed(2),
  trackLen: rig.trackLen.toFixed(2),
  halfW: rig.trackHalfW.toFixed(2),
  boomRest: rig.boomRest.toFixed(3),
  stickRest: rig.stickRest.toFixed(3),
  cyls: rig.cylinders.length,
  seat: rig.seat.toArray().map((v) => +v.toFixed(2)),
})

const terrain = new Terrain({ size: 120, segments: 60, waterLevel: -50 })
const ex = new Excavator(terrain, { x: 0, z: 0 }, rig as any)
const idle = { track: { x: 0, y: 0 }, arm: { x: 0, y: 0 }, swing: 0, bucketCmd: 0 }
for (let i = 0; i < 6; i++) ex.update(1 / 60, idle as any)
const root = ex.root
root.rotation.set(0, 0, 0)
root.updateMatrixWorld(true)
console.log('pose:', { boom: ex.boom.toFixed(2), stick: ex.stick.toFixed(2), bucket: ex.bucket.toFixed(2) })
const tip = ex.tipWorld.clone()
console.log('ponta:', tip.toArray().map((v) => +v.toFixed(2)), '| pé da máquina', ex.root.position.y.toFixed(2))

for (const c of rig.cylinders) {
  const wa = c.a.localToWorld(c.pa.clone()).toArray().map((v) => +v.toFixed(2))
  const wb = c.b.localToWorld(c.pb.clone()).toArray().map((v) => +v.toFixed(2))
  console.log('cil', c.a === rig.house ? 'casa' : c.a === rig.boom ? 'lança' : 'braço', '->',
    c.b === rig.boom ? 'lança' : c.b === rig.stick ? 'braço' : 'casa', 'A', wa, 'B', wb, 'r', +c.r.toFixed(3))
}
const tris = collect(root)
render(tris, { file: '/tmp/rig-34.ppm', yaw: -1.0, pitch: 0.24, w: 1000, h: 660 })
render(tris, { file: '/tmp/rig-side.ppm', yaw: -Math.PI / 2, pitch: 0.05, w: 1000, h: 560 })
render(tris, { file: '/tmp/rig-front.ppm', yaw: -2.55, pitch: 0.16, w: 900, h: 640 })
const bb = new THREE.Box3().setFromCenterAndSize(tip, new THREE.Vector3(3, 3, 3))
render(tris, { file: '/tmp/rig-bucket.ppm', yaw: -1.2, pitch: 0.3, w: 820, h: 620, focus: bb })

// ---- diagnóstico: onde cada peça caiu
const wp = (o: THREE.Object3D) => {
  root.updateMatrixWorld(true)
  const v = new THREE.Vector3()
  o.getWorldPosition(v)
  return v
}
console.log('boomPivot', wp(ex.boomPivot as any).toArray().map((v) => +v.toFixed(2)))
console.log('stickPivot', wp(ex.stickPivot as any).toArray().map((v) => +v.toFixed(2)))
console.log('bucketPivot', wp(ex.bucketPivot).toArray().map((v) => +v.toFixed(2)))
for (const nm of ['Main_Boom', 'Dipper_Arm', 'Cab_Roof', 'Track_Belt_-1', 'Upper_Frame']) {
  const o = root.getObjectByName(nm)
  if (!o) { console.log('!! sem', nm); continue }
  const b = new THREE.Box3().setFromObject(o)
  console.log(nm, 'min', b.min.toArray().map((v) => +v.toFixed(2)), 'max', b.max.toArray().map((v) => +v.toFixed(2)))
}

{
  const o = root.getObjectByName('Main_Boom')!
  console.log('Main_Boom parent:', o.parent?.type, '| rotação local', o.rotation.x.toFixed(3), '| pai rot', (o.parent as any)?.rotation?.x?.toFixed?.(3))
  console.log('cadeia:', (() => { const arr: string[] = []; let p: any = o; while (p) { arr.push(`${p.type}${p.name ? '(' + p.name + ')' : ''}`); p = p.parent } return arr.join(' < ') })())
  const wq = new THREE.Quaternion(); o.getWorldQuaternion(wq)
  const e = new THREE.Euler().setFromQuaternion(wq, 'XYZ')
  console.log('rotação world', e.x.toFixed(3), e.y.toFixed(3), e.z.toFixed(3))
}

{
  const o = root.getObjectByName('Dipper_Arm')!
  console.log('Dipper chain:', (() => { const arr: string[] = []; let p: any = o; while (p) { arr.push(`${p.type}${p.name ? '(' + p.name + ')' : ''} rx=${(p.rotation?.x ?? 0).toFixed(2)}`); p = p.parent } return arr.join(' < ') })())
  const v = new THREE.Vector3(); o.getWorldPosition(v)
  console.log('Dipper world pos', v.toArray().map((n) => +n.toFixed(2)))
  const dir = new THREE.Vector3(0, 0, 1).applyQuaternion(o.getWorldQuaternion(new THREE.Quaternion()))
  console.log('Dipper +Z world', dir.toArray().map((n) => +n.toFixed(2)))
}

// --- inspeção do rig recém-montado (sem pose)
{
  const b = new THREE.Box3()
  rig.stick.traverse((o) => { const m = o as THREE.Mesh; if ((m as any).isMesh) { const bb = new THREE.Box3().setFromObject(m); b.union(bb) } })
  console.log('rig.stick (world, sem pose) min', b.min.toArray().map((v) => +v.toFixed(2)), 'max', b.max.toArray().map((v) => +v.toFixed(2)))
  const bb2 = new THREE.Box3()
  rig.boom.traverse((o) => { const m = o as THREE.Mesh; if ((m as any).isMesh) { const bb = new THREE.Box3().setFromObject(m); bb2.union(bb) } })
  console.log('rig.boom (world, sem pose) min', bb2.min.toArray().map((v) => +v.toFixed(2)), 'max', bb2.max.toArray().map((v) => +v.toFixed(2)))
  console.log('stick pivot pos', rig.stick.position.toArray().map((v) => +v.toFixed(2)), '| boom pos', rig.boom.position.toArray().map((v) => +v.toFixed(2)))
}

{
  const o = root.getObjectByName('Dipper_Arm')!
  const invM = new THREE.Matrix4().copy(rig.stick.matrixWorld).invert()
  const g = (o as THREE.Mesh).geometry
  g.computeBoundingBox()
  const b = g.boundingBox!.clone().applyMatrix4(o.matrixWorld).applyMatrix4(invM)
  console.log('Dipper no frame do stick: min', b.min.toArray().map((v) => +v.toFixed(2)), 'max', b.max.toArray().map((v) => +v.toFixed(2)))
  const inner = rig.stick.children.find((c) => c.name === '') as THREE.Object3D
  console.log('filhos do stick:', rig.stick.children.map((c) => `${c.type}:${c.rotation.x.toFixed(2)}:${c.children.length}`))
  console.log('stick.matrixWorld transl', new THREE.Vector3().setFromMatrixPosition(rig.stick.matrixWorld).toArray().map((v) => +v.toFixed(2)))
}
