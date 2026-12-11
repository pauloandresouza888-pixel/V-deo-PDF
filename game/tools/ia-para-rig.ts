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
 * Peças geradas: chassi, casa, cabine, lanca, braco, cacamba, dente1..dente5,
 * esteira_esq, esteira_dir, mais os detalhes `escapamento` (com a posição da
 * fumaça nos `extras`) e `escada`. As esteiras levam nos `extras` o raio e o meio-comprimento do
 * circuito, que é o que faz o jogo rolá-las; a cabine é a faixa de vidro do
 * lado direito da frente da casa (limites em CAB_X/Y0/Y1/Z0/Z1).
 *
 * Depois da redução a malha passa por uma limpeza: solda, suavização leve
 * (Taubin, padrão 4 passadas) e normais novas por vértice — sem isso as
 * microimperfeições do modelo de IA viram chuvisco de pixels na tela. Os
 * triângulos copiados para a emenda das juntas ficam recuados (RECUO) para
 * dentro do volume, senão brigam com a superfície do vizinho e a emenda
 * aparece como pontos piscando.
 *
 * Variáveis de ambiente: ALVO (triângulos, 110000; 0 = não reduz), ESCALA (4.3),
 * APERTO (0.88), SUAVIZA (8), RECUO (0.012 m), BELT_X/BELT_Y/BELT_Z (limites da
 * faixa das esteiras), CAB_* (limites da cabine), SAIDA (caminho do GLB gerado).
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { createDecoderModule } from 'draco3d'
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js'
import * as THREE from 'three'

type Group =
  | 'chassi'
  | 'casa'
  | 'lanca'
  | 'braco'
  | 'cacamba'
  | 'esteira_esq'
  | 'esteira_dir'
  | 'cabine'
  | 'dente1'
  | 'dente2'
  | 'dente3'
  | 'dente4'
  | 'dente5'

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
const SAIDA =
  process.env.SAIDA ?? new URL('../public/models/escavadeira-ia-partes.glb', import.meta.url).pathname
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
// ALVO=0 pula a redução (serve para conferir o arquivo original)
const [simpIdx, err] = TARGET
  ? MeshoptSimplifier.simplifySloppy(idx0, pos0, 3, null, TARGET * 3, 0.5)
  : [idx0, 0]
console.log(`reduzido: ${simpIdx.length / 3} triângulos (erro ${err.toFixed(4)})`)

// compacta vértices usados, guardando pos/normal/uv
const remap = new Int32Array(nv0).fill(-1)
let nv = 0
let newIdx = new Uint32Array(simpIdx.length)
for (let i = 0; i < simpIdx.length; i++) {
  const v = simpIdx[i]
  if (remap[v] < 0) remap[v] = nv++
  newIdx[i] = remap[v]
}
let pos = new Float32Array(nv * 3)
let nrm = nrm0 ? new Float32Array(nv * 3) : null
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

// ---------------------------------------------------------------- limpeza
// O modelo de IA vem com a superfície amassada (ruído de poucos milímetros).
// Com sombreamento suave isso vira um chuvisco de pixels escuros na máquina,
// então a malha passa por: solda por posição, suavização leve (Taubin, que não
// encolhe o volume) e normais recalculadas por vértice.
type Malha = { pos: Float32Array; idx: Uint32Array; nv: number; nrm: Float32Array }
const limpa = (p0: Float32Array, i0: Uint32Array, n0: number): Malha => {
  // solda: o simplifySloppy deixa vários vértices empilhados no mesmo ponto
  const KEY = 4000
  const mapa = new Map<string, number>()
  const remap2 = new Int32Array(n0).fill(-1)
  const pw: number[] = []
  for (let v = 0; v < n0; v++) {
    const k = `${Math.round(p0[v * 3] * KEY)},${Math.round(p0[v * 3 + 1] * KEY)},${Math.round(p0[v * 3 + 2] * KEY)}`
    let t = mapa.get(k)
    if (t === undefined) {
      t = pw.length / 3
      mapa.set(k, t)
      pw.push(p0[v * 3], p0[v * 3 + 1], p0[v * 3 + 2])
    }
    remap2[v] = t
  }
  const nvw = pw.length / 3
  const iw: number[] = []
  for (let i = 0; i < i0.length; i += 3) {
    const a = remap2[i0[i]]
    const b = remap2[i0[i + 1]]
    const c = remap2[i0[i + 2]]
    if (a === b || b === c || a === c) continue
    iw.push(a, b, c)
  }
  // vizinhança
  const nb: number[][] = Array.from({ length: nvw }, () => [])
  for (let i = 0; i < iw.length; i += 3) {
    const t = [iw[i], iw[i + 1], iw[i + 2]]
    for (let k = 0; k < 3; k++) {
      const a = t[k]
      const b = t[(k + 1) % 3]
      if (!nb[a].includes(b)) nb[a].push(b)
      if (!nb[b].includes(a)) nb[b].push(a)
    }
  }
  // Taubin (λ/μ): tira o ruído sem murchar as formas
  let P = Float32Array.from(pw)
  const PASSO = Number(process.env.SUAVIZA ?? 8)
  for (let it = 0; it < PASSO; it++) {
    for (const f of [0.5, -0.53]) {
      const Q = new Float32Array(P)
      for (let v = 0; v < nvw; v++) {
        const L = nb[v]
        if (L.length < 3) continue
        let sx = 0
        let sy = 0
        let sz = 0
        for (const j of L) {
          sx += P[j * 3]
          sy += P[j * 3 + 1]
          sz += P[j * 3 + 2]
        }
        const n = L.length
        Q[v * 3] = P[v * 3] + f * (sx / n - P[v * 3])
        Q[v * 3 + 1] = P[v * 3 + 1] + f * (sy / n - P[v * 3 + 1])
        Q[v * 3 + 2] = P[v * 3 + 2] + f * (sz / n - P[v * 3 + 2])
      }
      P = Q
    }
  }
  // normais por vértice (média das faces)
  const N = new Float32Array(nvw * 3)
  for (let i = 0; i < iw.length; i += 3) {
    const a = iw[i] * 3
    const b = iw[i + 1] * 3
    const c = iw[i + 2] * 3
    const ux = P[b] - P[a]
    const uy = P[b + 1] - P[a + 1]
    const uz = P[b + 2] - P[a + 2]
    const vx = P[c] - P[a]
    const vy = P[c + 1] - P[a + 1]
    const vz = P[c + 2] - P[a + 2]
    const nx = uy * vz - uz * vy
    const ny = uz * vx - ux * vz
    const nz = ux * vy - uy * vx
    for (const t of [a, b, c]) {
      N[t] += nx
      N[t + 1] += ny
      N[t + 2] += nz
    }
  }
  for (let v = 0; v < nvw; v++) {
    const l = Math.hypot(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]) || 1
    N[v * 3] /= l
    N[v * 3 + 1] /= l
    N[v * 3 + 2] /= l
  }
  const idx = Uint32Array.from(iw)
  console.log(`soldado: ${nvw} vértices, ${idx.length / 3} triângulos, suavização ${PASSO}`)
  return { pos: P, idx, nv: nvw, nrm: N }
}
{
  const limpo = limpa(pos, newIdx, nv)
  pos = limpo.pos
  newIdx = limpo.idx
  nv = limpo.nv
  nrm = limpo.nrm
}

// ---------------------------------------------------------------- cascas
// O arquivo é uma colcha de cascas soltas: a cabine, o tanque, o deck e por aí.
// Cada casca é uma peça inteira do modelo, então ela é classificada em bloco —
// assim a cabine sai inteira, sem corte atravessando a superfície.
const compOf = new Int32Array(nv)
{
  const pai = new Int32Array(nv)
  for (let i = 0; i < nv; i++) pai[i] = i
  const acha = (a: number): number => {
    while (pai[a] !== a) {
      pai[a] = pai[pai[a]]
      a = pai[a]
    }
    return a
  }
  for (let i = 0; i < newIdx.length; i += 3) {
    const a = acha(newIdx[i])
    const b = acha(newIdx[i + 1])
    const c = acha(newIdx[i + 2])
    pai[b] = a
    pai[acha(c)] = a
  }
  for (let v = 0; v < nv; v++) compOf[v] = acha(v)
}
type Casca = { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number; n: number }
const cascas = new Map<number, Casca>()
for (let i = 0; i < newIdx.length; i += 3) {
  const r = compOf[newIdx[i]]
  let c = cascas.get(r)
  if (!c) {
    c = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, minZ: Infinity, maxZ: -Infinity, n: 0 }
    cascas.set(r, c)
  }
  c.n++
  for (let k = 0; k < 3; k++) {
    const v = newIdx[i + k]
    c.minX = Math.min(c.minX, pos[v * 3]); c.maxX = Math.max(c.maxX, pos[v * 3])
    c.minY = Math.min(c.minY, pos[v * 3 + 1]); c.maxY = Math.max(c.maxY, pos[v * 3 + 1])
    c.minZ = Math.min(c.minZ, pos[v * 3 + 2]); c.maxZ = Math.max(c.maxZ, pos[v * 3 + 2])
  }
}
console.log(`cascas: ${cascas.size}`)
if (process.env.CASCAS) {
  const S0 = Number(process.env.ESCALA ?? 4.3)
  const Q0 = Number(process.env.APERTO ?? 0.88)
  const lista = [...cascas.values()].sort((a, b) => b.n - a.n)
  for (const c of lista) {
    console.log(
      `  ${String(c.n).padStart(6)} tris  x ${(c.minX * S0 * Q0).toFixed(2)}..${(c.maxX * S0 * Q0).toFixed(2)}` +
        `  y ${(c.minY * S0).toFixed(2)}..${(c.maxY * S0).toFixed(2)}` +
        `  z ${((c.minZ + 0.41) * S0).toFixed(2)}..${((c.maxZ + 0.41) * S0).toFixed(2)}`,
    )
  }
}
// limites da cabine, em unidades do arquivo (do levantamento das cascas):
// topo alto, à frente do eixo de giro e do lado esquerdo da máquina
// a cabine é uma caixa no canto esquerdo da frente da casa; a faixa de vidro
// é a parte de cima dela (em unidades do arquivo)
const CAB_X = Number(process.env.CAB_X ?? 0.04)
const CAB_Y0 = Number(process.env.CAB_Y0 ?? 0.3)
const CAB_Y1 = Number(process.env.CAB_Y1 ?? 0.651)
const CAB_Z0 = Number(process.env.CAB_Z0 ?? -0.398)
const CAB_Z1 = Number(process.env.CAB_Z1 ?? -0.096)
// a caixa pega também o pé da lança: o que está em cima do caminho do braço
// não é cabine
const ehCabine = (x: number, y: number, z: number) =>
  x > CAB_X &&
  y > CAB_Y0 &&
  y < CAB_Y1 &&
  z > CAB_Z0 &&
  z < CAB_Z1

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
// esteiras: faixas laterais abaixo do topo do trem de rodagem (unidades do arquivo)
const BELT_X = Number(process.env.BELT_X ?? 0.145)
const BELT_Y = Number(process.env.BELT_Y ?? 0.233)
const BELT_Z = Number(process.env.BELT_Z ?? 0.12)

// dentes da caçamba: cinco faixas na borda cortante (a boca deste modelo olha
// para trás, então a borda fica no z menor e embaixo)
const DENTE_Z = Number(process.env.DENTE_Z ?? 0.62)
const DENTE_ZMIN = Number(process.env.DENTE_ZMIN ?? 0.5)
const DENTE_Y = Number(process.env.DENTE_Y ?? 0.12)
const DENTE_PASSO = Number(process.env.DENTE_PASSO ?? 0.103)
const denteDe = (x: number, y: number, z: number): Group | null => {
  // a boca deste modelo olha para trás (para o motorista), então a borda
  // cortante fica do lado do z menor
  if (z >= DENTE_Z || z <= DENTE_ZMIN || y >= DENTE_Y) return null
  const k = Math.round(x / DENTE_PASSO)
  if (k < -2 || k > 2) return null
  if (Math.abs(x - k * DENTE_PASSO) > DENTE_PASSO * 0.46) return null
  return `dente${k + 3}` as Group
}

const classify = (x: number, z: number, y: number): Group => {
  // as duas esteiras saem antes de tudo: são as faixas laterais do trem
  if (y < BELT_Y && Math.abs(x) > BELT_X && z < BELT_Z) return x < 0 ? 'esteira_esq' : 'esteira_dir'
  // caçamba: esfera em volta do pino J2, para baixo
  if (y < J2.y + 0.02 && Math.hypot(z - J2.z, y - J2.y) < R_BUCKET) return 'cacamba'
  const db = pathDist(z, y, BOOM_PATH)
  const ds = pathDist(z, y, STICK_PATH)
  if (Math.min(db, ds) > R_ARM) return y < YS ? 'chassi' : 'casa'
  return ds < db ? 'braco' : 'lanca'
}

const groups: Group[] = [
  'chassi',
  'casa',
  'lanca',
  'braco',
  'cacamba',
  'esteira_esq',
  'esteira_dir',
  'cabine',
  'dente1',
  'dente2',
  'dente3',
  'dente4',
  'dente5',
]
const trisOf: Record<Group, number[]> = {
  chassi: [],
  casa: [],
  lanca: [],
  braco: [],
  cacamba: [],
  esteira_esq: [],
  esteira_dir: [],
  cabine: [],
  dente1: [],
  dente2: [],
  dente3: [],
  dente4: [],
  dente5: [],
}
// triângulos de emenda (copiados para o vizinho): ficam recuados para dentro
// do volume para não brigar com a superfície do dono do lugar (era isso que
// virava chuvisco de pixels na máquina)
const dupOf: Record<Group, boolean[]> = {
  chassi: [],
  casa: [],
  lanca: [],
  braco: [],
  cacamba: [],
  esteira_esq: [],
  esteira_dir: [],
  cabine: [],
  dente1: [],
  dente2: [],
  dente3: [],
  dente4: [],
  dente5: [],
}
/** recuo dos triângulos de emenda, em metros do jogo */
const RECUO = Number(process.env.RECUO ?? 0.012)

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
  let cx = 0
  let cz = 0
  let cy = 0
  for (let k = 0; k < 3; k++) {
    const v = newIdx[t + k]
    cx += pos[v * 3]
    cz += pos[v * 3 + 2]
    cy += pos[v * 3 + 1]
  }
  cx /= 3
  cz /= 3
  cy /= 3
  const dente = denteDe(cx, cy, cz)
  const g0: Group = dente ?? (ehCabine(cx, cy, cz) ? 'cabine' : classify(cx, cz, cy))
  trisOf[g0].push(newIdx[t], newIdx[t + 1], newIdx[t + 2])
  dupOf[g0].push(false)
  const nb = neighbours(cz, cy, pathDist(cz, cy, BOOM_PATH), pathDist(cz, cy, STICK_PATH), g0)
  if (!nb) continue
  for (const g1 of nb) {
    if (g1 !== g0) {
      trisOf[g1].push(newIdx[t], newIdx[t + 1], newIdx[t + 2])
      dupOf[g1].push(true)
    }
  }
}

for (const k of groups) console.log(`  ${k}: ${trisOf[k].length / 3} triângulos`)

// ---------------------------------------------------------------- monta o rig
const mat = (hex: string) =>
  new THREE.MeshStandardMaterial({ color: new THREE.Color(hex), metalness: 0.1, roughness: 0.85 })

// cores tiradas da foto da XE800DK de verdade (foto de catálogo): amarelo
// XCMG na carroceria e na lança, trem de rodagem quase preto, caçamba chumbo
const MATS: Record<Group, THREE.Material> = {
  chassi: mat('#211f1c'),
  casa: mat('#e8ba39'),
  lanca: mat('#e8ba39'),
  braco: mat('#e8ba39'),
  cacamba: mat('#4b4642'),
  esteira_esq: mat('#211f1c'),
  esteira_dir: mat('#211f1c'),
  // vidro escuro da cabine, como na foto da XE800DK
  cabine: mat('#2b3a44'),
  // dentes: mesma chapa da caçamba (no repouso o desenho não muda; o
  // desgaste de cada dente é que vai aparecer no jogo)
  dente1: mat('#4b4642'),
  dente2: mat('#4b4642'),
  dente3: mat('#4b4642'),
  dente4: mat('#4b4642'),
  dente5: mat('#4b4642'),
}

const pivotWorld: Record<Group, THREE.Vector3> = {
  chassi: new THREE.Vector3(0, 0, 0),
  casa: new THREE.Vector3(0, ty(YS), tz(ZS)),
  lanca: new THREE.Vector3(tx(0), ty(J0.y), tz(J0.z)),
  braco: new THREE.Vector3(tx(0), ty(J1.y), tz(J1.z)),
  cacamba: new THREE.Vector3(tx(0), ty(J2.y), tz(J2.z)),
  // preenchido depois: o pivô de cada esteira é o centro do próprio circuito
  esteira_esq: new THREE.Vector3(),
  esteira_dir: new THREE.Vector3(),
  cabine: new THREE.Vector3(), // preenchido com o centro da casca da cabine
  dente1: new THREE.Vector3(),
  dente2: new THREE.Vector3(),
  dente3: new THREE.Vector3(),
  dente4: new THREE.Vector3(),
  dente5: new THREE.Vector3(),
}
const parentOf: Record<Group, Group | null> = {
  chassi: null,
  casa: 'chassi',
  lanca: 'casa',
  braco: 'lanca',
  cacamba: 'braco',
  esteira_esq: 'chassi',
  esteira_dir: 'chassi',
  cabine: 'casa',
  dente1: 'cacamba',
  dente2: 'cacamba',
  dente3: 'cacamba',
  dente4: 'cacamba',
  dente5: 'cacamba',
}

// pivô da cabine e dos dentes = centro de cada peça (é o eixo de giro delas)
for (const g of ['cabine', 'dente1', 'dente2', 'dente3', 'dente4', 'dente5'] as Group[]) {
  const tri = trisOf[g]
  if (!tri.length) continue
  let mnY = Infinity
  let mxY = -Infinity
  let mnZ = Infinity
  let mxZ = -Infinity
  let mnX = Infinity
  let mxX = -Infinity
  for (const v of tri) {
    const x = tx(pos[v * 3])
    const y = ty(pos[v * 3 + 1])
    const z = tz(pos[v * 3 + 2])
    mnX = Math.min(mnX, x); mxX = Math.max(mxX, x)
    mnY = Math.min(mnY, y); mxY = Math.max(mxY, y)
    mnZ = Math.min(mnZ, z); mxZ = Math.max(mxZ, z)
  }
  pivotWorld[g].set((mnX + mxX) / 2, (mnY + mxY) / 2, (mnZ + mxZ) / 2)
  console.log(
    `  ${g}: ${(tri.length / 3).toFixed(0)} tris, ${(mxX - mnX).toFixed(2)} x ${(mxY - mnY).toFixed(2)} x ${(mxZ - mnZ).toFixed(2)} m em (${pivotWorld[g].x.toFixed(2)}; ${pivotWorld[g].y.toFixed(2)}; ${pivotWorld[g].z.toFixed(2)})`,
  )
}

// pivô das esteiras = centro do circuito; guarda o raio e o meio-comprimento
// para o jogo poder rolar a esteira em volta dele
type Circuito = { r: number; halfZ: number }
const circuito: Partial<Record<Group, Circuito>> = {}
for (const g0 of ['esteira_esq', 'esteira_dir'] as Group[]) {
  const tri = trisOf[g0]
  if (!tri.length) continue
  let mnY = Infinity
  let mxY = -Infinity
  let mnZ = Infinity
  let mxZ = -Infinity
  let mnX = Infinity
  let mxX = -Infinity
  for (const v of tri) {
    const x = tx(pos[v * 3])
    const y = ty(pos[v * 3 + 1])
    const z = tz(pos[v * 3 + 2])
    mnX = Math.min(mnX, x); mxX = Math.max(mxX, x)
    mnY = Math.min(mnY, y); mxY = Math.max(mxY, y)
    mnZ = Math.min(mnZ, z); mxZ = Math.max(mxZ, z)
  }
  pivotWorld[g0].set((mnX + mxX) / 2, (mnY + mxY) / 2, (mnZ + mxZ) / 2)
  circuito[g0] = { r: (mxY - mnY) / 2, halfZ: (mxZ - mnZ) / 2 }
  console.log(`  ${g0}: circuito r ${circuito[g0]!.r.toFixed(2)} m, ${(circuito[g0]!.halfZ * 2).toFixed(2)} m de comprimento`)
}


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
  const usedDup = new Map<number, number>()
  let total = 0
  const dup = dupOf[g0]
  for (let i = 0; i < tri.length; i += 3) {
    const ehDup = dup[i / 3]
    const mapa = ehDup ? usedDup : used
    for (let k = 0; k < 3; k++) {
      const v = tri[i + k]
      let t = mapa.get(v)
      if (t === undefined) {
        t = total++
        mapa.set(v, t)
        // emenda recuada: some por dentro da superfície do vizinho
        const f = ehDup ? -RECUO : 0
        p.push(
          local[v * 3] + (nrm ? nrm[v * 3] * f : 0),
          local[v * 3 + 1] + (nrm ? nrm[v * 3 + 1] * f : 0),
          local[v * 3 + 2] + (nrm ? nrm[v * 3 + 2] * f : 0),
        )
        if (nrm) nr.push(nrm[v * 3], nrm[v * 3 + 1], nrm[v * 3 + 2])
        if (uv) uvs.push(uv[v * 2], uv[v * 2 + 1])
      }
      outIdx[i + k] = t
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
  if (nr.length) geo.setAttribute('normal', new THREE.Float32BufferAttribute(nr, 3))
  if (uvs.length) geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(new THREE.BufferAttribute(outIdx, 1))
  geo.computeBoundingSphere()
  return geo
}

/**
 * Deixa todas as faces do lado de fora.
 *
 * A malha de IA veio com ~8% dos triângulos com o sentido de giro ao contrário
 * da normal: no Blender passa, mas no jogo (que descarta a face de trás) isso
 * vira buraco preto — a máquina parecia papel amassado. O conserto é comparar
 * a normal geométrica da face com as normais dos vértices e, quando apontam
 * para lados opostos, inverter o giro da face. As normais não mudam, então o
 * sombreado fica igual e só a face de trás para de aparecer.
 */
function consertaWinding(geo: THREE.BufferGeometry) {
  const pos = geo.attributes.position as THREE.BufferAttribute
  const nor = geo.attributes.normal as THREE.BufferAttribute | undefined
  const idx = geo.index as THREE.BufferAttribute
  if (!nor || !idx) return
  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  const c = new THREE.Vector3()
  const gn = new THREE.Vector3()
  const vn = new THREE.Vector3()
  let virados = 0
  for (let i = 0; i < idx.count; i += 3) {
    const i0 = idx.getX(i)
    const i1 = idx.getX(i + 1)
    const i2 = idx.getX(i + 2)
    a.fromBufferAttribute(pos, i0)
    b.fromBufferAttribute(pos, i1)
    c.fromBufferAttribute(pos, i2)
    gn.crossVectors(b.sub(a), c.sub(a))
    if (gn.lengthSq() < 1e-14) continue
    gn.normalize()
    vn.set(0, 0, 0)
    vn.add(new THREE.Vector3().fromBufferAttribute(nor, i0))
    vn.add(new THREE.Vector3().fromBufferAttribute(nor, i1))
    vn.add(new THREE.Vector3().fromBufferAttribute(nor, i2))
    if (vn.lengthSq() < 1e-14) continue
    vn.normalize()
    if (gn.dot(vn) < 0) {
      idx.setX(i + 1, i2)
      idx.setX(i + 2, i1)
      virados++
    }
  }
  if (virados) console.log(`  faces com giro invertido consertadas: ${virados}`)
}

const nodes: Record<Group, THREE.Group> = {} as Record<Group, THREE.Group>
for (const g0 of groups) {
  const node = new THREE.Group()
  node.name = g0
  const geo = geometryOf(g0)
  consertaWinding(geo)
  const mesh = new THREE.Mesh(geo, MATS[g0])
  mesh.name = `${g0}_malha`
  // malha densa: contorno de tinta por EdgesGeometry custaria caro demais
  mesh.userData.noOutline = true
  node.add(mesh)
  const c = circuito[g0]
  if (c) {
    // o jogo lê isto para fazer a esteira rolar em volta do circuito
    node.userData = { belt: { r: c.r, halfZ: c.halfZ } }
    mesh.userData.belt = { r: c.r, halfZ: c.halfZ }
  }
  nodes[g0] = node
}
for (const g0 of groups) {
  const par = parentOf[g0]
  if (!par) continue
  nodes[g0].position.copy(pivotWorld[g0]).sub(pivotWorld[par])
  nodes[par].add(nodes[g0])
}

// ------------------------------------------------- detalhes (bloco 4)
// O modelo de IA não trouxe escapamento nem escada de acesso. São geometria
// simples, desenhada em coordenadas de mundo e presa no nó da peça: o
// deslocamento do pivô é descontado, então o detalhe cai onde foi desenhado e
// ainda assim anda junto com a casa (ou com o chassi) quando ela gira.
const acoEscuro = mat('#3a3d42')
const acoClaro = mat('#6a7079')
const detalhe = (nome: string, pai: Group): THREE.Group => {
  const g = new THREE.Group()
  g.name = nome
  g.position.copy(pivotWorld[pai]).negate()
  nodes[pai].add(g)
  return g
}
{
  // escapamento em pé no teto da casa, do lado esquerdo, atrás da cabine
  const esc = detalhe('escapamento', 'casa')
  const flange = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.125, 0.06, 14), acoEscuro)
  flange.position.set(-0.55, 2.63, 0.2)
  esc.add(flange)
  const cano = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.068, 0.64, 14), acoEscuro)
  cano.position.set(-0.55, 2.98, 0.2)
  esc.add(cano)
  // chapéu de chuva na boca do cano
  const chapeu = new THREE.Mesh(new THREE.ConeGeometry(0.105, 0.07, 14), acoEscuro)
  chapeu.position.set(-0.55, 3.34, 0.2)
  esc.add(chapeu)
  // o jogo lê isto para soltar a fumaça na boca do cano
  esc.userData = { fumaca: { x: -0.55, y: 3.3, z: 0.2 } }
}
{
  // escada de acesso na lateral esquerda da casa: os trilhos ficam separados
  // no comprimento (z), então de lado ela aparece como escada de verdade
  const escada = detalhe('escada', 'casa')
  for (const z of [1.15, 1.45]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.98, 0.035), acoClaro)
    rail.position.set(-1.28, 0.84, z)
    escada.add(rail)
  }
  for (const y of [0.5, 0.7, 0.9, 1.1]) {
    const degrau = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.3), acoClaro)
    degrau.position.set(-1.28, y, 1.3)
    escada.add(degrau)
  }
}

{
  // mangueiras hidráulicas: o modelo de IA trouxe só o vinco na chapa, sem
  // tubo. Aqui vão três mangueiras encostadas na aresta de cima da lança, da
  // casa até a ponta (pontos medidos na vista de lado).
  const mangueira = (pts: [number, number, number][], r: number) => {
    const curva = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)))
    return new THREE.Mesh(new THREE.TubeGeometry(curva, 64, r, 7, false), acoEscuro)
  }
  const lanca = detalhe('mangueiras_lanca', 'lanca')
  const caminho: [number, number, number][] = [
    [0.3, 2.86, 0.72],
    [0.32, 3.2, 1.02],
    [0.32, 3.55, 1.72],
    [0.32, 3.86, 2.55],
    [0.31, 4.12, 3.35],
    [0.26, 4.3, 4.05],
  ]
  for (const [dx, dy] of [[-0.07, 0.02], [0, 0], [0.07, 0.03]] as const) {
    lanca.add(
      mangueira(
        caminho.map(([x, y, z]) => [x + dx, y + dy, z] as [number, number, number]),
        0.042,
      ),
    )
  }
}

// medidas do trem de rodagem (nos extras do chassi): o jogo usa para as
// marcas de esteira no chão e para apoiar a máquina
nodes.chassi.userData = {
  trackLen: (Math.abs(-0.88 - 0.06) * S),
  trackHalfW: ((0.7 * S * SQUASH) / 2),
  trackY: 0.095 * S,
}

// para onde a boca da caçamba olha (do pivô até o dente do meio), no frame
// dela: o jogo usa isso para saber o sentido do comando de cavar/despejar
{
  const boca = pivotWorld.dente3.clone().sub(pivotWorld.cacamba)
  const d = boca.length() || 1
  nodes.cacamba.userData = {
    ...(nodes.cacamba.userData ?? {}),
    boca: { x: boca.x / d, y: boca.y / d, z: boca.z / d },
  }
  console.log(
    `  boca da caçamba: (${(boca.x / d).toFixed(2)}; ${(boca.y / d).toFixed(2)}; ${(boca.z / d).toFixed(2)})`,
  )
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
