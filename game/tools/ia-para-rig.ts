/**
 * Converte o modelo de IA (malha única e soldada, Draco) no rig do jogo:
 * decodifica → reduz triângulos (simplifySloppy) → corta nas juntas →
 * exporta em peças com pivô (`chassi`, `casa`, `lanca`, `braco`, `cacamba`).
 *
 * O corte NÃO mexe na geometria: cada triângulo vai inteiro para uma peça, e
 * só nas juntas o triângulo é duplicado para os dois lados (a emenda não abre
 * quando a junta dobra). No repouso o desenho é idêntico ao do arquivo.
 *
 *   npm i --no-save draco3d          # só para rodar esta ferramenta
 *   npx esbuild tools/ia-para-rig.ts --bundle --format=esm --platform=node \
 *     --external:draco3d --outfile=tools/ia-para-rig.mjs
 *   node tools/ia-para-rig.mjs      # gera public/models/escavadeira-ia-partes.glb
 *
 * Variáveis de ambiente: ALVO (triângulos, 110000), ESCALA (4.3), APERTO (0.88).
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { createDecoderModule } from 'draco3d'
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js'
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
const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js')

// ---------------------------------------------------------------- decode
const P = new URL('../public/models/escavadeira-ia.glb', import.meta.url).pathname
const SAIDA = new URL('../public/models/escavadeira-ia-partes.glb', import.meta.url).pathname
const buf = readFileSync(P)
const jsonLen = buf.readUInt32LE(12)
const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'))
const bin = buf.subarray(20 + jsonLen + 8)
const view = (i: number) => {
  const bv = json.bufferViews[i]
  return bin.subarray(bv.byteOffset ?? 0, (bv.byteOffset ?? 0) + bv.byteLength)
}
const prim = json.meshes[0].primitives[0]
const ext = prim.extensions.KHR_draco_mesh_compression
const compressed = view(ext.bufferView)

const m: any = await createDecoderModule({})
const decoder = new m.Decoder()
const db = new m.DecoderBuffer()
db.Init(new Int8Array(compressed), compressed.length)
const dmesh = new m.Mesh()
const st = decoder.DecodeBufferToMesh(db, dmesh)
if (!st.ok()) throw new Error('draco: ' + st.error_msg())
const nv0 = dmesh.num_points()
const nt0 = dmesh.num_faces()
const readAttr = (uniqueId: number, comps: number) => {
  const attr = decoder.GetAttributeByUniqueId(dmesh, uniqueId)
  const fa = new m.DracoFloat32Array()
  decoder.GetAttributeFloatForAllPoints(dmesh, attr, fa)
  const out = new Float32Array(fa.size())
  for (let i = 0; i < out.length; i++) out[i] = fa.GetValue(i)
  return out
}
const pos0 = readAttr(ext.attributes.POSITION, 3)
const nrm0 = ext.attributes.NORMAL !== undefined ? readAttr(ext.attributes.NORMAL, 3) : null
const uv0 = null // UV do arquivo não sobrevive à redução; textura entra por projeção
const ib = nt0 * 3 * 4
const iptr = m._malloc(ib)
decoder.GetTrianglesUInt32Array(dmesh, ib, iptr)
const idx0 = new Uint32Array(nt0 * 3)
idx0.set(new Uint32Array(m.HEAPU32.buffer, iptr, nt0 * 3))
m._free(iptr)
console.log(`lido: ${nv0} vértices, ${nt0} triângulos`)

// ---------------------------------------------------------------- reduz
await MeshoptSimplifier.ready
const TARGET = Number(process.env.ALVO ?? 110_000)
// "sloppy": o simplify normal não passa de 275 mil (o modelo tem muitas cascas
// soltas); o sloppy chega no alvo sem estragar o desenho
const [simpIdx, err] = MeshoptSimplifier.simplifySloppy(idx0, pos0, 3, null, TARGET * 3, 0.5)
console.log(`reduzido: ${simpIdx.length / 3} triângulos (erro ${err.toFixed(4)})`)

// compacta vértices usados, guardando pos/normal/uv
const remap = new Int32Array(nv0).fill(-1)
let nv = 0
const newIdx = new Uint32Array(simpIdx.length)
for (let i = 0; i < simpIdx.length; i++) {
  const v = simpIdx[i]
  if (remap[v] < 0) remap[v] = nv++
  newIdx[i] = remap[v]
}
const pos = new Float32Array(nv * 3)
const nrm = nrm0 ? new Float32Array(nv * 3) : null
const uv = uv0 ? new Float32Array(nv * 2) : null
for (let v = 0; v < nv0; v++) {
  const t = remap[v]
  if (t < 0) continue
  pos[t * 3] = pos0[v * 3]
  pos[t * 3 + 1] = pos0[v * 3 + 1]
  pos[t * 3 + 2] = pos0[v * 3 + 2]
  if (nrm && nrm0) for (let k = 0; k < 3; k++) nrm[t * 3 + k] = nrm0[v * 3 + k]
  if (uv && uv0) for (let k = 0; k < 2; k++) uv[t * 2 + k] = uv0[v * 2 + k]
}
console.log('vértices finais:', nv)

// ---------------------------------------------------------------- juntas (unidades do arquivo)
const S = Number(process.env.ESCALA ?? 4.3)
const SQUASH = Number(process.env.APERTO ?? 0.88)
const J0 = { z: -0.02, y: 0.44 } // pé da lança
const J1 = { z: 0.635, y: 0.975 } // ponta da lança / pino do braço
const J2 = { z: 0.672, y: 0.3 } // pino da caçamba
const YS = 0.23 // rolamento de giro
const ZS = -0.41 // eixo de giro

const tx = (x: number) => x * S * SQUASH
const ty = (y: number) => y * S
const tz = (z: number) => (z - ZS) * S

// planos de corte no plano (z,y)
const n0 = { z: J1.z - J0.z, y: J1.y - J0.y }
const l0 = Math.hypot(n0.z, n0.y)
n0.z /= l0
n0.y /= l0
const n1 = { z: J2.z - J1.z, y: J2.y - J1.y }
const l1 = Math.hypot(n1.z, n1.y)
n1.z /= l1
n1.y /= l1
/** caminho da lança (linha média do arco, no plano z,y) */
const BOOM_PATH: Array<[number, number]> = [
  [J0.z, J0.y],
  [0.02, 0.55],
  [0.08, 0.68],
  [0.18, 0.76],
  [0.32, 0.81],
  [0.48, 0.84],
  [0.6, 0.9],
  [J1.z, J1.y],
]
const STICK_PATH: Array<[number, number]> = [
  [J1.z, J1.y],
  [J2.z, J2.y],
]

const segDist = (z: number, y: number, a: [number, number], b: [number, number]) => {
  const dz = b[0] - a[0]
  const dy = b[1] - a[1]
  const l2 = dz * dz + dy * dy || 1
  let t = ((z - a[0]) * dz + (y - a[1]) * dy) / l2
  t = t < 0 ? 0 : t > 1 ? 1 : t
  const pz = a[0] + dz * t
  const py = a[1] + dy * t
  return Math.hypot(z - pz, y - py)
}
const pathDist = (z: number, y: number, path: Array<[number, number]>) => {
  let d = Infinity
  for (let i = 0; i + 1 < path.length; i++) {
    const dd = segDist(z, y, path[i], path[i + 1])
    if (dd < d) d = dd
  }
  return d
}

const R_ARM = 0.3
const R_BUCKET = 0.42

const classify = (z: number, y: number): Group => {
  // caçamba: esfera em volta do pino J2, para baixo
  if (y < J2.y + 0.02 && Math.hypot(z - J2.z, y - J2.y) < R_BUCKET) return 'cacamba'
  const db = pathDist(z, y, BOOM_PATH)
  const ds = pathDist(z, y, STICK_PATH)
  if (Math.min(db, ds) > R_ARM) return y < YS ? 'chassi' : 'casa'
  return ds < db ? 'braco' : 'lanca'
}

const groups: Group[] = ['chassi', 'casa', 'lanca', 'braco', 'cacamba']
const trisOf: Record<Group, number[]> = { chassi: [], casa: [], lanca: [], braco: [], cacamba: [] }

/** em cima de uma junta: o triângulo entra nas duas peças vizinhas */
const neighbours = (z: number, y: number, db: number, ds: number, g0: Group): Group[] | null => {
  if (Math.hypot(z - J1.z, y - J1.y) < 0.07) return ['lanca', 'braco']
  if (Math.hypot(z - J2.z, y - J2.y) < 0.07) return ['braco', 'cacamba']
  if (z < 0.2 && Math.abs(y - YS) < 0.03) return ['chassi', 'casa']
  // faixa em volta do contorno do braço, só no pé da lança (z < 0.3): é o
  // único lugar onde o braço encosta no corpo. Longe daí a faixa só criaria
  // pedaço do braço preso no chassi
  const d = Math.min(db, ds)
  if (z < 0.3 && Math.abs(d - R_ARM) < 0.06) {
    const arm: Group = ds < db ? 'braco' : 'lanca'
    const other: Group = y < YS ? 'chassi' : 'casa'
    return g0 === arm ? [other, arm] : [arm, other]
  }
  return null
}

for (let t = 0; t < newIdx.length; t += 3) {
  let cz = 0
  let cy = 0
  for (let k = 0; k < 3; k++) {
    const v = newIdx[t + k]
    cz += pos[v * 3 + 2]
    cy += pos[v * 3 + 1]
  }
  cz /= 3
  cy /= 3
  const g0 = classify(cz, cy)
  trisOf[g0].push(newIdx[t], newIdx[t + 1], newIdx[t + 2])
  const nb = neighbours(cz, cy, pathDist(cz, cy, BOOM_PATH), pathDist(cz, cy, STICK_PATH), g0)
  if (!nb) continue
  for (const g1 of nb) {
    if (g1 !== g0) trisOf[g1].push(newIdx[t], newIdx[t + 1], newIdx[t + 2])
  }
}

for (const k of groups) console.log(`  ${k}: ${trisOf[k].length / 3} triângulos`)

// ---------------------------------------------------------------- monta o rig
const mat = (hex: string) =>
  new THREE.MeshStandardMaterial({ color: new THREE.Color(hex), flatShading: true, metalness: 0.1, roughness: 0.85 })

const MATS: Record<Group, THREE.Material> = {
  chassi: mat('#3a3d42'),
  casa: mat('#e8ae19'),
  lanca: mat('#e8ae19'),
  braco: mat('#d9a216'),
  cacamba: mat('#7d838a'),
}

const pivotWorld: Record<Group, THREE.Vector3> = {
  chassi: new THREE.Vector3(0, 0, 0),
  casa: new THREE.Vector3(0, ty(YS), tz(ZS)),
  lanca: new THREE.Vector3(tx(0), ty(J0.y), tz(J0.z)),
  braco: new THREE.Vector3(tx(0), ty(J1.y), tz(J1.z)),
  cacamba: new THREE.Vector3(tx(0), ty(J2.y), tz(J2.z)),
}
const parentOf: Record<Group, Group | null> = { chassi: null, casa: 'chassi', lanca: 'casa', braco: 'lanca', cacamba: 'braco' }

function geometryOf(g0: Group) {
  const tri = trisOf[g0]
  const used = new Map<number, number>()
  const outIdx = new Uint32Array(tri.length)
  const pv = pivotWorld[g0]
  const local = new Float32Array(nv * 3) // posição já no frame do pivô
  for (let i = 0; i < nv; i++) {
    local[i * 3] = tx(pos[i * 3]) + pivotWorld.chassi.x - pv.x
    local[i * 3 + 1] = ty(pos[i * 3 + 1]) - pv.y
    local[i * 3 + 2] = tz(pos[i * 3 + 2]) - pv.z
  }
  const p: number[] = []
  const nr: number[] = []
  const uvs: number[] = []
  for (let i = 0; i < tri.length; i++) {
    const v = tri[i]
    let t = used.get(v)
    if (t === undefined) {
      t = used.size
      used.set(v, t)
      p.push(local[v * 3], local[v * 3 + 1], local[v * 3 + 2])
      if (nrm) nr.push(nrm[v * 3], nrm[v * 3 + 1], nrm[v * 3 + 2])
      if (uv) uvs.push(uv[v * 2], uv[v * 2 + 1])
    }
    outIdx[i] = t
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
  if (nr.length) geo.setAttribute('normal', new THREE.Float32BufferAttribute(nr, 3))
  if (uvs.length) geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(new THREE.BufferAttribute(outIdx, 1))
  geo.computeBoundingSphere()
  return geo
}

const nodes: Record<Group, THREE.Group> = {} as Record<Group, THREE.Group>
for (const g0 of groups) {
  const node = new THREE.Group()
  node.name = g0
  const geo = geometryOf(g0)
  const mesh = new THREE.Mesh(geo, MATS[g0])
  mesh.name = `${g0}_malha`
  // malha densa: contorno de tinta por EdgesGeometry custaria caro demais
  mesh.userData.noOutline = true
  node.add(mesh)
  nodes[g0] = node
}
for (const g0 of groups) {
  const par = parentOf[g0]
  if (!par) continue
  nodes[g0].position.copy(pivotWorld[g0]).sub(pivotWorld[par])
  nodes[par].add(nodes[g0])
}

// medidas do trem de rodagem (nos extras do chassi): o jogo usa para as
// marcas de esteira no chão e para apoiar a máquina
nodes.chassi.userData = {
  trackLen: (Math.abs(-0.88 - 0.06) * S),
  trackHalfW: ((0.7 * S * SQUASH) / 2),
  trackY: 0.095 * S,
}

const root = new THREE.Group()
root.name = 'escavadeira'
root.add(nodes.chassi)
// marca: este modelo já traz os cilindros e as esteiras dele
const flag = new THREE.Object3D()
flag.name = 'cilindros_proprios'
nodes.chassi.add(flag)

// reorienta a caçamba? não: a pose do arquivo é a pose de partida
const scene = new THREE.Scene()
scene.add(root)

const exporter = new GLTFExporter()
const out = (await exporter.parseAsync(scene, { binary: true })) as ArrayBuffer
writeFileSync(SAIDA, Buffer.from(out))
console.log('escrito:', (out.byteLength / 1024 / 1024).toFixed(2), 'MB')
