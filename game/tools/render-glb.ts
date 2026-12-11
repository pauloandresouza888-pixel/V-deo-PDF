/**
 * Renderiza um GLB do jogo num PNG (sem GPU), para conferir as peças.
 *
 *   npx esbuild tools/render-glb.ts --bundle --format=esm --platform=node \
 *     --outfile=tools/render-glb.mjs
 *   node tools/render-glb.mjs <glb> [lado|topo|frente] [largura] [pose]
 *
 * `pose` = "lança,braço,caçamba" em radianos, aplicada como no jogo
 * (rotação = repouso − comando). A imagem sai em /tmp/probe/render-<vista>.ppm;
 * converta com `convert /tmp/probe/render-lado.ppm saida.png`.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import * as THREE from 'three'

type FR = { result: ArrayBuffer | null; onloadend: (() => void) | null; readAsArrayBuffer(b: Blob): void }
const g = globalThis as unknown as { FileReader?: unknown }
if (!g.FileReader) {
  g.FileReader = class {
    result: ArrayBuffer | null = null
    onloadend: (() => void) | null = null
    onerror: (() => void) | null = null
    readAsArrayBuffer(b: Blob) {
      b.arrayBuffer().then((buf) => {
        this.result = buf
        this.onloadend?.()
      })
    }
  }
}
const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js')

const path = process.argv[2]
const vista = process.argv[3] ?? 'lado'
const W = Number(process.argv[4] ?? 1000)
const H = Math.round(W * 0.7)
const buf = readFileSync(path)
const gltf = await new GLTFLoader().parseAsync(
  buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
  '',
)
const pose = (process.argv[5] ?? '').split(',').map(Number)
if (pose.length === 3 && pose.every((n) => isFinite(n))) {
  const [bo, st, bk] = pose
  for (const [nome, ang] of [['lanca', bo], ['braco', st], ['cacamba', bk]] as const) {
    const o = gltf.scene.getObjectByName(nome)
    if (o) o.rotation.x -= ang
  }
}
gltf.scene.updateMatrixWorld(true)

// junta tudo numa lista de triângulos com cor do material e normal
const P: number[] = []
const N: number[] = []
const C: number[] = []
const I: number[] = []
const v = new THREE.Vector3()
const nv = new THREE.Vector3()
const nm = new THREE.Matrix3()
const porPeca: string[] = []
gltf.scene.traverse((o) => {
  const m = o as THREE.Mesh
  if (!(m as unknown as { isMesh?: boolean }).isMesh) return
  const so = process.env.ONE
  if (so && !o.name.includes(so)) return
  const geo = m.geometry as THREE.BufferGeometry
  const pos = geo.attributes.position as THREE.BufferAttribute
  const nor = geo.attributes.normal as THREE.BufferAttribute | undefined
  const idx = geo.index
  const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial
  let col = mat.color ? mat.color.getHex() : 0x999999
  if (mat.emissive && mat.emissive.getHex() !== 0) col = mat.emissive.getHex()
  const base = P.length / 3
  nm.getNormalMatrix(m.matrixWorld)
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld)
    P.push(v.x, v.y, v.z)
    if (nor) {
      nv.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize()
      N.push(nv.x, nv.y, nv.z)
    } else N.push(0, 1, 0)
    C.push(col)
  }
  const cnt = idx ? idx.count : pos.count
  for (let i = 0; i < cnt; i++) I.push((idx ? idx.getX(i) : i) + base)
  porPeca.push(`${o.name || m.name || '?'}(${pos.count})`)
})

// câmera ortográfica: dir = de onde a luz/câmera vem, up = para cima na tela
const cam: Record<string, { dir: THREE.Vector3; up: THREE.Vector3 }> = {
  lado: { dir: new THREE.Vector3(1, 0.12, 0).normalize(), up: new THREE.Vector3(0, 1, 0) },
  esquerda: { dir: new THREE.Vector3(-1, 0.12, 0).normalize(), up: new THREE.Vector3(0, 1, 0) },
  topo: { dir: new THREE.Vector3(0, 1, 0.001).normalize(), up: new THREE.Vector3(0, 0, -1) },
  frente: { dir: new THREE.Vector3(0, 0.1, 1).normalize(), up: new THREE.Vector3(0, 1, 0) },
}
const { dir, up } = cam[vista] ?? cam.lado
const u = new THREE.Vector3().crossVectors(up, dir).normalize()
const vv = new THREE.Vector3().crossVectors(dir, u).normalize()

// `vi` é o índice do vértice (não o offset no array)
const proj = (vi: number) => {
  const x = P[vi * 3], y = P[vi * 3 + 1], z = P[vi * 3 + 2]
  return [x * u.x + y * u.y + z * u.z, x * vv.x + y * vv.y + z * vv.z, -(x * dir.x + y * dir.y + z * dir.z)]
}
let mnU = Infinity, mxU = -Infinity, mnV = Infinity, mxV = -Infinity, mnD = Infinity, mxD = -Infinity
for (let vi = 0; vi < P.length / 3; vi++) {
  const [a, b, d] = proj(vi)
  mnU = Math.min(mnU, a); mxU = Math.max(mxU, a)
  mnV = Math.min(mnV, b); mxV = Math.max(mxV, b)
  mnD = Math.min(mnD, d); mxD = Math.max(mxD, d)
}
const escala = Math.min(W / ((mxU - mnU) * 1.08), H / ((mxV - mnV) * 1.08))
const cu = (mnU + mxU) / 2
const cv = (mnV + mxV) / 2

{
  let mnA = Infinity, mxA = -Infinity, mnB = Infinity, mxB = -Infinity
  for (let vi = 0; vi < P.length / 3; vi++) {
    const [a, b] = proj(vi)
    mnA = Math.min(mnA, a); mxA = Math.max(mxA, a); mnB = Math.min(mnB, b); mxB = Math.max(mxB, b)
  }
  console.log('tela u', mnA.toFixed(2), mxA.toFixed(2), 'v', mnB.toFixed(2), mxB.toFixed(2), 'escala', escala.toFixed(1), 'cu/cv', cu.toFixed(2), cv.toFixed(2))
  console.log('amostra', [0, 300, 9000, 30000].map((i) => proj(i).map((n) => n.toFixed(2)).join('/')).join(' '))
}
const img = new Float32Array(W * H * 3)
const zb = new Float32Array(W * H).fill(Infinity)
const dono = new Int32Array(W * H).fill(-1)
for (let i = 0; i < W * H; i++) {
  img[i * 3] = 0.13
  img[i * 3 + 1] = 0.15
  img[i * 3 + 2] = 0.17
}
const luz = new THREE.Vector3(0.45, 0.8, 0.35).normalize()
const tris = I.length / 3
const sx = new Float32Array(3)
const sy = new Float32Array(3)
const sz = new Float32Array(3)
const ss = new Float32Array(3)
for (let t = 0; t < tris; t++) {
  for (let k = 0; k < 3; k++) {
    const i = I[t * 3 + k]
    const [a, b, d] = proj(i)
    sx[k] = W / 2 + (a - cu) * escala
    sy[k] = H / 2 - (b - cv) * escala
    sz[k] = d
    const nd = Math.abs(N[i * 3] * luz.x + N[i * 3 + 1] * luz.y + N[i * 3 + 2] * luz.z)
    ss[k] = 0.28 + 0.72 * nd
  }
  // CULL=1: descarta a face de trás, como o jogo faz — é assim que aparece
  // o buraco de um triângulo com o giro invertido
  if (process.env.CULL === '1') {
    const i0 = I[t * 3], i1 = I[t * 3 + 1], i2 = I[t * 3 + 2]
    const e1x = P[i1 * 3] - P[i0 * 3], e1y = P[i1 * 3 + 1] - P[i0 * 3 + 1], e1z = P[i1 * 3 + 2] - P[i0 * 3 + 2]
    const e2x = P[i2 * 3] - P[i0 * 3], e2y = P[i2 * 3 + 1] - P[i0 * 3 + 1], e2z = P[i2 * 3 + 2] - P[i0 * 3 + 2]
    const gx = e1y * e2z - e1z * e2y
    const gy = e1z * e2x - e1x * e2z
    const gz = e1x * e2y - e1y * e2x
    if (gx * dir.x + gy * dir.y + gz * dir.z <= 0) continue
  }
  const x0 = sx[0], y0 = sy[0], x1 = sx[1], y1 = sy[1], x2 = sx[2], y2 = sy[2]
  const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
  if (Math.abs(area) < 1e-9) continue
  const col = C[I[t * 3]]
  const r = ((col >> 16) & 255) / 255
  const gg = ((col >> 8) & 255) / 255
  const bb = (col & 255) / 255
  const px0 = Math.max(0, Math.floor(Math.min(x0, x1, x2)))
  const px1 = Math.min(W - 1, Math.ceil(Math.max(x0, x1, x2)))
  const py0 = Math.max(0, Math.floor(Math.min(y0, y1, y2)))
  const py1 = Math.min(H - 1, Math.ceil(Math.max(y0, y1, y2)))
  for (let py = py0; py <= py1; py++) {
    for (let px = px0; px <= px1; px++) {
      const w0 = ((x1 - px) * (y2 - py) - (x2 - px) * (y1 - py)) / area
      const w1 = ((x2 - px) * (y0 - py) - (x0 - px) * (y2 - py)) / area
      const w2 = 1 - w0 - w1
      if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue
      const d = process.env.FLAT ? 0 : w0 * sz[0] + w1 * sz[1] + w2 * sz[2]
      const o = py * W + px
      if (!process.env.FLAT && d >= zb[o]) continue
      zb[o] = d
      dono[o] = t
      const sh = process.env.FLAT ? 0.8 : w0 * ss[0] + w1 * ss[1] + w2 * ss[2]
      img[o * 3] = r * sh
      img[o * 3 + 1] = gg * sh
      img[o * 3 + 2] = bb * sh
    }
  }
}

// PIC="x,y,x,y..." imprime a coordenada do mundo no pixel indicado
if (process.env.PIC) {
  const pares = process.env.PIC.split(',').map(Number)
  for (let i = 0; i + 1 < pares.length; i += 2) {
    const px = pares[i]
    const py = pares[i + 1]
    const o = py * W + px
    const t = dono[o]
    if (t < 0) {
      console.log(`pixel ${px},${py}: fundo`)
      continue
    }
    let cx = 0
    let cy = 0
    let cz = 0
    for (let k = 0; k < 3; k++) {
      const vi = I[t * 3 + k]
      cx += P[vi * 3] / 3
      cy += P[vi * 3 + 1] / 3
      cz += P[vi * 3 + 2] / 3
    }
    console.log(`pixel ${px},${py}: mundo (${cx.toFixed(2)}; ${cy.toFixed(2)}; ${cz.toFixed(2)})`)
  }
}

mkdirSync('/tmp/probe', { recursive: true })
const head = Buffer.from(`P6\n${W} ${H}\n255\n`)
const body = Buffer.alloc(W * H * 3)
for (let i = 0; i < W * H * 3; i++) body[i] = Math.max(0, Math.min(255, Math.round(img[i] * 255)))
const out = `/tmp/probe/render-${vista}.ppm`
writeFileSync(out, Buffer.concat([head, body]))
console.log(`${tris} triângulos | ${porPeca.join(' ')}`)
console.log('ok', out)
