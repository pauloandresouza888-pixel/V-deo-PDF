/**
 * Exporta a escavadeira modelada em GLB, em PEÇAS, para abrir no Blender.
 *
 *     chassi ─ casa ─ lanca ─ braco ─ cacamba
 *
 * Cada peça é um objeto com o pivô na junta (as vértices ficam no frame da
 * junta), então no Blender dá para girar a lança em volta de J0 sem mexer em
 * mais nada. Esteira e caçamba entram assadas (geometria estática) porque o
 * jogo desenha as dele — no Blender elas servem de referência de tamanho.
 *
 *     npx esbuild tools/export-glb.ts --bundle --format=esm --platform=node \
 *       --outfile=/tmp/g.mjs && node /tmp/g.mjs
 */
import * as fs from 'node:fs'
import * as THREE from 'three'

// O exportador do three usa FileReader (não existe no Node)
type FR = { result: ArrayBuffer | null; onloadend: (() => void) | null; readAsArrayBuffer(b: Blob): void }
const g = globalThis as unknown as { FileReader?: unknown; Blob?: unknown }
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

const THREE_EXPORT = await import('three/examples/jsm/exporters/GLTFExporter.js')
const { mergeGeometries } = await import('three/examples/jsm/utils/BufferGeometryUtils.js')
const { buildEscavadeiraModelada } = await import('../src/machines/escavadeiraModelada')
const { bucketShell } = await import('../src/machines/parts')
const { M } = await import('../src/machines/excavator')

const rig = buildEscavadeiraModelada()

// --- pose de repouso igual à do jogo: o `Excavator` calibra a caçamba no chão
// e a gente copia os ângulos. Depois tira tudo que o jogo injeta na cena
// (caçamba procedural, cilindros, ligação de 4 barras), senão o GLB sai dobrado.
const keep = new Map<THREE.Object3D, Set<THREE.Object3D>>()
for (const g of [rig.body, rig.house, rig.boom, rig.stick]) keep.set(g, new Set(g.children))
let poseBoom = rig.boom.rotation.x
let poseStick = rig.stick.rotation.x
let poseBucket = 0
{
  const { Terrain } = await import('../src/world/terrain')
  const { Excavator } = await import('../src/machines/excavator')
  const ex = new Excavator(new Terrain(1), { x: 0, z: 0 }, rig)
  poseBoom = rig.boom.rotation.x
  poseStick = rig.stick.rotation.x
  poseBucket = (ex as unknown as { bucketPivot: THREE.Group }).bucketPivot.rotation.x
  for (const [g, before] of keep) {
    for (const child of [...g.children]) if (!before.has(child)) g.remove(child)
  }
  console.log('[glb] pose calibrada: lança', poseBoom.toFixed(3), '| braço', poseStick.toFixed(3), '| caçamba', poseBucket.toFixed(3))
}

// --- esteiras: instanced -> geometria assada (Blender abre sem extensão)
rig.body.traverse((o) => {
  const im = o as THREE.InstancedMesh
  if (!(im as unknown as { isInstancedMesh?: boolean }).isInstancedMesh) return
  const geos: THREE.BufferGeometry[] = []
  const m = new THREE.Matrix4()
  for (let i = 0; i < im.count; i++) {
    im.getMatrixAt(i, m)
    const gclone = im.geometry.clone().applyMatrix4(m)
    // índice e atributos precisam bater para o merge
    if (!gclone.index) {
      const n = gclone.getAttribute('position').count
      gclone.setIndex(Array.from({ length: n }, (_, k) => k))
    }
    geos.push(gclone)
  }
  const merged = geos.length ? mergeGeometries(geos, false) : null
  if (!merged) return
  const mesh = new THREE.Mesh(merged, (im.material as THREE.Material) ?? M.dark)
  mesh.name = im.parent?.name ? `${im.parent.name}_sapatas` : 'sapatas'
  mesh.castShadow = true
  im.parent?.add(mesh)
  im.visible = false
  im.parent?.remove(im)
})

// --- caçamba: no jogo o `Excavator` desenha a dele; aqui vai assada para o
// Blender ter a máquina inteira
const cacamba = new THREE.Group()
cacamba.name = 'cacamba'
cacamba.position.set(0, 0, rig.stickLen)
// mesma compensação que o jogo usa na caçamba, senão ela sai de cabeça pra baixo
cacamba.rotation.x = poseBucket
cacamba.add(bucketShell(1.3, M.bucket, M.steel, 5, M.steel))
rig.stick.add(cacamba)

// --- funde cada peça num OBJETO ÚNICO (cor por vértice).
// O arquivo tinha 300+ malhas soltas: o Blender travava ao importar e ficava
// impossível de editar. Agora cada peça é um objeto, com a cor assada no
// vértice — muito mais leve e muito mais fácil de mexer.
{
  const parts = [rig.body, rig.house, rig.boom, rig.stick, cacamba]
  const stop = new Set(parts)
  const colorOf = (m: THREE.Material) => {
    const c = (m as THREE.MeshStandardMaterial).color ?? new THREE.Color(0.6, 0.6, 0.6)
    return c
  }
  for (const part of parts) {
    part.updateMatrixWorld(true)
    const inv = new THREE.Matrix4().copy(part.matrixWorld).invert()
    type Bucket = { geos: THREE.BufferGeometry[] }
    const opaque: Bucket = { geos: [] }
    const glass: { mat: THREE.Material | null; geos: THREE.BufferGeometry[] } = { mat: null, geos: [] }
    const meshes: THREE.Mesh[] = []
    const walk = (o: THREE.Object3D) => {
      for (const c of o.children) {
        if (stop.has(c)) continue
        const m = c as THREE.Mesh
        if ((m as unknown as { isMesh?: boolean }).isMesh) meshes.push(m)
        else walk(c)
      }
    }
    walk(part)
    for (const m of meshes) {
      const geo = m.geometry.clone()
      for (const attr of ['uv', 'uv1', 'uv2', 'tangent', 'skinIndex', 'skinWeight']) geo.deleteAttribute(attr)
      if (!geo.index) {
        const n = geo.getAttribute('position').count
        geo.setIndex(Array.from({ length: n }, (_, k) => k))
      }
      geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld))
      const mat = m.material as THREE.MeshStandardMaterial
      if (mat?.transparent) {
        glass.mat = mat
        glass.geos.push(geo)
        continue
      }
      // cor do material vai para o vértice
      const c = colorOf(mat)
      const pos = geo.getAttribute('position')
      const colors = new Float32Array(pos.count * 3)
      for (let i = 0; i < pos.count; i++) {
        colors[i * 3] = c.r
        colors[i * 3 + 1] = c.g
        colors[i * 3 + 2] = c.b
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
      geo.deleteAttribute('normal')
      geo.computeVertexNormals()
      opaque.geos.push(geo)
    }
    // tira as malhas antigas (os pivôs filhos continuam onde estão)
    for (const m of meshes) m.parent?.remove(m)
    const made: THREE.Mesh[] = []
    if (opaque.geos.length) {
      const merged = mergeGeometries(opaque.geos, false)
      if (merged) {
        merged.computeVertexNormals()
        const mesh = new THREE.Mesh(
          merged,
          new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.62, metalness: 0.1 }),
        )
        made.push(mesh)
      }
    }
    if (glass.geos.length) {
      const mergedG = mergeGeometries(glass.geos, false)
      if (mergedG) {
        const src = glass.mat as THREE.MeshStandardMaterial
        made.push(
          new THREE.Mesh(
            mergedG,
            new THREE.MeshStandardMaterial({
              color: src?.color?.clone() ?? new THREE.Color('#3a6a86'),
              transparent: true,
              opacity: src?.opacity ?? 0.8,
              roughness: 0.15,
              metalness: 0.2,
            }),
          ),
        )
      }
    }
    const tag = part.name || 'peca'
    made.forEach((mesh, i) => {
      mesh.name = `${tag}_malha${i ? `_${i}` : ''}`
      mesh.castShadow = true
      part.add(mesh)
    })
    console.log(`[glb] ${tag}: ${meshes.length} malhas -> ${made.length} objeto(s)`)
  }
}

// --- material padrão (Lambert sai sem cor no glTF) e nome em cada malha
let counter = 0
const parts = new Map<THREE.Object3D, string>()
for (const [name, obj] of [['chassi', rig.body], ['casa', rig.house], ['lanca', rig.boom], ['braco', rig.stick], ['cacamba', cacamba]] as const) {
  parts.set(obj, name)
}
const matCache = new Map<string, THREE.MeshStandardMaterial>()
rig.body.traverse((o) => {
  const mesh = o as THREE.Mesh
  if (!(mesh as unknown as { isMesh?: boolean }).isMesh) return
  const src = mesh.material as THREE.MeshLambertMaterial
  const key = `${src.color?.getHexString() ?? 'x'}|${src.opacity ?? 1}`
  const cached = matCache.get(key)
  if (cached) {
    mesh.material = cached
  } else {
  const std = new THREE.MeshStandardMaterial({
    color: src.color ? src.color.clone() : new THREE.Color('#c8c8c8'),
    roughness: 0.62,
    metalness: 0.12,
    transparent: src.transparent === true,
    opacity: src.opacity ?? 1,
    flatShading: src.flatShading === true,
  })
  std.name = src.name || 'pintura'
  matCache.set(key, std)
  mesh.material = std
  }
  // nome legível: peça + tipo
  let owner = 'chassi'
  let p: THREE.Object3D | null = mesh.parent
  while (p) {
    if (parts.has(p)) {
      owner = parts.get(p) as string
      break
    }
    p = p.parent
  }
  mesh.name = `${owner}_${mesh.name || 'peca'}${mesh.name ? '' : ++counter}`
})

// --- nomes do contrato
rig.body.name = 'chassi'
rig.house.name = 'casa'
rig.boom.name = 'lanca'
rig.stick.name = 'braco'

rig.body.updateMatrixWorld(true)

const root = new THREE.Group()
root.name = 'escavadeira'
root.add(rig.body)

const exporter = new THREE_EXPORT.GLTFExporter()
const bin = (await exporter.parseAsync(root, { binary: true })) as ArrayBuffer
const out = 'public/models/escavadeira-modelada.glb'
fs.writeFileSync(out, Buffer.from(bin))
console.log(`[glb] ${out} — ${(bin.byteLength / 1024).toFixed(0)} KB`)

// --- confere a hierarquia lendo o JSON do próprio arquivo
const view = new DataView(bin)
const jsonLen = view.getUint32(12, true)
const json = JSON.parse(new TextDecoder().decode(new Uint8Array(bin, 20, jsonLen)))
const names = (json.nodes ?? []).map((n: { name?: string }) => n.name ?? '?')
console.log('[glb] nós:', names.length, '|', names.slice(0, 14).join(', '))
const byName = new Map<string, number>()
;(json.nodes ?? []).forEach((n: { name?: string }, i: number) => byName.set(n.name ?? '', i))
for (const want of ['chassi', 'casa', 'lanca', 'braco', 'cacamba']) {
  const i = byName.get(want)
  console.log(`[glb] ${want}:`, i === undefined ? 'FALTA' : `nó ${i}`)
}
for (const want of ['casa', 'lanca', 'braco', 'cacamba']) {
  const i = byName.get(want)
  const n = i === undefined ? null : json.nodes[i]
  console.log(`[glb] ${want} pos`, n?.translation?.map((v: number) => +v.toFixed(2)) ?? '-', '| rot', n?.rotation?.map((v: number) => +v.toFixed(2)) ?? '-')
}
console.log('[glb] malhas:', (json.meshes ?? []).length, '| materiais:', (json.materials ?? []).length)
const cores = (json.materials ?? []).map((m: any) => (m.pbrMetallicRoughness?.baseColorFactor ?? [1, 1, 1]).map((v: number) => +v.toFixed(2)).join(','))
console.log('[glb] cores:', Array.from(new Set(cores)).join(' | '))
