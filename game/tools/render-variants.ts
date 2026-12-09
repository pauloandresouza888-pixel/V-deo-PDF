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
    for (const inst of instances) {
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


// ================= VARIANTES DE ESTILO DA ESCAVADEIRA =================
type Style = {
  name: string
  map: Record<string, string>
  bucket?: number
  track?: number
  glow?: boolean
}

const base = {
  '#f0b016': '#f0b016', // pintura
  '#bd8410': '#bd8410', // pintura escura
  '#efe6cd': '#efe6cd', // creme
  '#2b2b28': '#2b2b28', // grafite
  '#8d8677': '#8d8677', // aço
  '#c9c3b4': '#c9c3b4', // aço claro
  '#3a6a86': '#3a6a86', // vidro
  '#c98f13': '#c98f13', // caçamba
  '#33332f': '#33332f', // esteira
  '#4a4a45': '#4a4a45',
  '#3a3a37': '#3a3a37',
  '#6d5335': '#6d5335',
  '#2a2f33': '#2a2f33',
  '#ffe9b0': '#ffe9b0',
  '#4a4a45 ': '#4a4a45',
}

const norm = (hex: string) => '#' + new THREE.Color(hex).getHexString()

const variants: Style[] = [
  {
    name: 'A  Classico industrial',
    map: {},
  },
  {
    name: 'B  Arcade racing',
    map: {
      '#f0b016': '#ffc814',
      '#bd8410': '#1f1f1d',
      '#efe6cd': '#e0362c',
      '#2b2b28': '#161614',
      '#c98f13': '#ffc814',
      '#3a6a86': '#2b4f66',
    },
    bucket: 1.12,
    track: 1.07,
  },
  {
    name: 'C  Garimpo antigo',
    map: {
      '#f0b016': '#b8742a',
      '#bd8410': '#7d4a1e',
      '#efe6cd': '#cbb894',
      '#2b2b28': '#3a2f26',
      '#c98f13': '#8d8677',
      '#3a6a86': '#5a6e64',
    },
  },
  {
    name: 'D  Moderno bicolor',
    map: {
      '#f0b016': '#3c4a52',
      '#bd8410': '#ffc814',
      '#efe6cd': '#e9eef0',
      '#c98f13': '#ffc814',
      '#3a6a86': '#2b4f66',
    },
    bucket: 1.02,
  },
]

const terrain = new Terrain({ size: 80, segments: 40, waterLevel: -50 })
const machine = new Excavator(terrain, { x: 0, z: 0 })
const idle = { track: { x: 0, y: 0 }, arm: { x: 0, y: 0 }, swing: 0, bucketCmd: 0 }
for (let i = 0; i < 4; i++) machine.update(1 / 60, idle as any)

function applyStyle(style: Style) {
  let changed = 0
  const cache = new Map<string, THREE.Material>()
  const map = Object.fromEntries(
    Object.entries(style.map).map(([k, v]) => [norm(k), v]),
  ) as Record<string, string>
  machine.root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!(mesh as any).isMesh) return
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    const next = mats.map((mat) => {
      const lm = mat as THREE.MeshLambertMaterial
      const hex = lm.color ? '#' + lm.color.getHexString() : ''
      const target = map[hex]
      if (!target) return mat
      const key = hex + '>' + target
      let m = cache.get(key)
      if (!m) {
        const clone = lm.clone()
        clone.color = new THREE.Color(target)
        m = clone
        cache.set(key, m)
      }
      return m
    })
    if (next.some((m, i) => m !== mats[i])) changed++
    mesh.material = Array.isArray(mesh.material) ? next : next[0]
  })
  console.log('  materiais trocados:', changed)

  const anyM = machine as any
  const b = style.bucket ?? 1
  if (anyM.bucketPivot) anyM.bucketPivot.scale.setScalar(b)
  const t = style.track ?? 1
  if (anyM.beltL?.group) {
    anyM.beltL.group.scale.set(1, t, 1)
    anyM.beltR.group.scale.set(1, t, 1)
  }
}

// guarda o material original de cada malha (uma vez)
machine.root.traverse((o) => {
  const mesh = o as THREE.Mesh
  if (!(mesh as any).isMesh) return
  mesh.userData.origMat = mesh.material
})

for (const style of variants) {
  // restaura a paleta original antes de aplicar o estilo
  machine.root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!(mesh as any).isMesh) return
    mesh.material = mesh.userData.origMat
  })
  applyStyle(style)
  machine.root.position.set(0, 0, 0)
  machine.root.rotation.set(0, 0.5, 0)
  machine.root.updateMatrixWorld(true)
  const tris = collect(machine.root)
  const file = '/tmp/var-' + style.name[0].toLowerCase() + '.png'
  render(tris, { file, yaw: -0.75, pitch: 0.3, w: 760, h: 560 })
}
