import * as THREE from 'three'
import * as fs from 'node:fs'
import { Terrain } from '../src/world/terrain'
import { GranularLoad } from '../src/fx/granular'

// rasterizador simples (mesma ideia do tools/render-load.ts, só o necessário)
type Tri = { a: THREE.Vector3; b: THREE.Vector3; c: THREE.Vector3; col: THREE.Color }
function collect(root: THREE.Object3D): Tri[] {
  root.updateMatrixWorld(true)
  const out: Tri[] = []
  const va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3()
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!(mesh as any).isMesh) return
    const geo = mesh.geometry as THREE.BufferGeometry
    const pos = geo.attributes.position
    if (!pos) return
    const idx = geo.index
    const mat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshLambertMaterial
    const base = mat?.color ? mat.color.clone() : new THREE.Color(0xaaaaaa)
    const mats: THREE.Matrix4[] = []
    if ((mesh as any).isInstancedMesh) {
      const im = mesh as THREE.InstancedMesh
      for (let i = 0; i < im.count; i++) { const m = new THREE.Matrix4(); im.getMatrixAt(i, m); mats.push(m) }
    } else mats.push(new THREE.Matrix4())
    mats.forEach((mm, mi) => {
      let col = base
      if ((mesh as any).isInstancedMesh && mesh.instanceColor) {
        col = new THREE.Color().fromBufferAttribute(mesh.instanceColor, mi)
      }
      const m4 = new THREE.Matrix4().multiplyMatrices(mesh.matrixWorld, mm)
      const n = idx ? idx.count : pos.count
      for (let i = 0; i < n; i += 3) {
        const i0 = idx ? idx.getX(i) : i
        const i1 = idx ? idx.getX(i + 1) : i + 1
        const i2 = idx ? idx.getX(i + 2) : i + 2
        va.fromBufferAttribute(pos, i0).applyMatrix4(m4)
        vb.fromBufferAttribute(pos, i1).applyMatrix4(m4)
        vc.fromBufferAttribute(pos, i2).applyMatrix4(m4)
        out.push({ a: va.clone(), b: vb.clone(), c: vc.clone(), col })
      }
    })
  })
  return out
}

function render(tris: Tri[], o: { file: string; yaw: number; pitch: number; w: number; h: number; cx: number; cy: number; cz: number; span: number }) {
  const { w: W, h: H } = o
  const px = new Uint8Array(W * H * 3).fill(20)
  const depth = new Float32Array(W * H).fill(Infinity)
  const cy2 = Math.cos(o.pitch), sy2 = Math.sin(o.pitch)
  const cyw = Math.cos(o.yaw), syw = Math.sin(o.yaw)
  const eye = new THREE.Vector3(syw * cy2, sy2, cyw * cy2).normalize()
  const up0 = new THREE.Vector3(0, 1, 0)
  const right = new THREE.Vector3().crossVectors(up0, eye).normalize()
  const up = new THREE.Vector3().crossVectors(eye, right).normalize()
  const center = new THREE.Vector3(o.cx, o.cy, o.cz)
  const scale = Math.min(W, H) / o.span
  const light = new THREE.Vector3(0.4, 1, 0.25).normalize()
  const nrm = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3()
  for (const t of tris) {
    e1.subVectors(t.b, t.a); e2.subVectors(t.c, t.a)
    nrm.crossVectors(e1, e2).normalize()
    const shade = 0.34 + 0.66 * Math.abs(nrm.dot(light))
    const lin = (v: number) => Math.min(255, Math.round(Math.pow(Math.max(0, Math.min(1, v * shade)), 1 / 2.2) * 255))
    const P = [t.a, t.b, t.c].map((p) => {
      const d = new THREE.Vector3().subVectors(p, center)
      return { x: (d.dot(right) * scale) + W / 2, y: H / 2 - (d.dot(up) * scale), z: d.dot(eye) }
    })
    const minX = Math.max(0, Math.floor(Math.min(P[0].x, P[1].x, P[2].x)))
    const maxX = Math.min(W - 1, Math.ceil(Math.max(P[0].x, P[1].x, P[2].x)))
    const minY = Math.max(0, Math.floor(Math.min(P[0].y, P[1].y, P[2].y)))
    const maxY = Math.min(H - 1, Math.ceil(Math.max(P[0].y, P[1].y, P[2].y)))
    const area = (P[1].x - P[0].x) * (P[2].y - P[0].y) - (P[2].x - P[0].x) * (P[1].y - P[0].y)
    if (Math.abs(area) < 1e-9) continue
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const w0 = ((P[1].x - x) * (P[2].y - y) - (P[2].x - x) * (P[1].y - y)) / area
        const w1 = ((P[2].x - x) * (P[0].y - y) - (P[0].x - x) * (P[2].y - y)) / area
        const w2 = 1 - w0 - w1
        if (w0 < -0.002 || w1 < -0.002 || w2 < -0.002) continue
        const d = w0 * P[0].z + w1 * P[1].z + w2 * P[2].z
        const k = y * W + x
        if (d >= depth[k]) continue
        depth[k] = d
        const i = k * 3
        px[i] = lin(t.col.r); px[i + 1] = lin(t.col.g); px[i + 2] = lin(t.col.b)
      }
    }
  }
  fs.writeFileSync(o.file, Buffer.concat([Buffer.from(`P6\n${W} ${H}\n255\n`, 'ascii'), Buffer.from(px)]))
  console.log('escrito', o.file)
}

const t = new Terrain({ size: 60, segments: 64, waterLevel: -50 })
t.flattenArea(0, 0, 30, 0)
const scene = new THREE.Scene()
const g: any = new GranularLoad(scene, t, { cap: 1200 })
const pivot = new THREE.Group()
pivot.position.set(0, 2.2, 0)
scene.add(pivot)
g.bind(pivot, { c: new THREE.Vector3(0, 0, 0), r: new THREE.Vector3(0.62, 0.32, 0.5) })
for (let i = 0; i < 6; i++) g.update(1 / 60)
g.setFill(1, pivot)
for (let i = 0; i < 60; i++) g.update(1 / 60)
// despeja no chão
for (let f = 0; f < 160; f++) {
  pivot.position.y = Math.max(1.2, pivot.position.y - 0.004)
  g.release(0.008, new THREE.Vector3(0, pivot.position.y - 0.4, 0.2), new THREE.Vector3(), pivot)
  g.update(1 / 60)
}
for (let f = 0; f < 420; f++) g.update(1 / 60)
const pile = g.clods.filter((c: any) => c.on && !c.held)
let hx = 0, hz = 0
for (const c of pile) { hx += c.p.x; hz += c.p.z }
hx /= pile.length; hz /= pile.length
let high = 0
for (const c of pile) high = Math.max(high, c.p.y - t.heightAt(c.p.x, c.p.z))
console.log('torrões', pile.length, 'altura', high.toFixed(2), 'centro', hx.toFixed(2), hz.toFixed(2))
render(collect(scene), { file: '/tmp/pile-a.png', yaw: 0.9, pitch: 0.42, w: 760, h: 520, cx: hx, cy: high * 0.5, cz: hz, span: 2.0 })
render(collect(scene), { file: '/tmp/pile-b.png', yaw: 2.5, pitch: 0.14, w: 760, h: 520, cx: hx, cy: high * 0.45, cz: hz, span: 2.0 })
const dd = pile.map((c: any) => Math.hypot(c.p.x - hx, c.p.z - hz)).sort((a: number, b: number) => a - b)
const bands = new Map<number, number>()
for (const d of dd) { const k = Math.floor(d / 0.25); bands.set(k, (bands.get(k) ?? 0) + 1) }
console.log('dist do centro:', [...bands.entries()].sort((a, b) => a[0] - b[0]).map(([k, v]) => `${(k * 0.25).toFixed(2)}:${v}`).join(' '))
{
  let y0 = 1e9, y1 = -1e9
  for (const c of pile) { y0 = Math.min(y0, c.p.y); y1 = Math.max(y1, c.p.y) }
  console.log('y real: min', y0.toFixed(2), 'max', y1.toFixed(2), '| solo', t.heightAt(hx, hz).toFixed(2))
  const ys = pile.map((c: any) => Math.round(c.p.y * 100) / 100)
  const m = new Map<number, number>()
  for (const y of ys) m.set(y, (m.get(y) ?? 0) + 1)
  console.log('y histograma:', [...m.entries()].sort((a, b) => a[0] - b[0]).map(([k, v]) => `${k.toFixed(2)}:${v}`).join(' '))
}
const hh = pile.map((c: any) => c.p.y - t.heightAt(c.p.x, c.p.z)).sort((a: number, b: number) => a - b)
console.log('alturas: min', hh[0].toFixed(2), 'mediana', hh[hh.length >> 1].toFixed(2), 'max', hh[hh.length - 1].toFixed(2))
