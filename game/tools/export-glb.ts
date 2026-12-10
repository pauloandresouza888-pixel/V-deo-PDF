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
cacamba.rotation.x = -(rig.boomRest + rig.stickRest)
cacamba.add(bucketShell(1.3, M.bucket, M.steel, 5, M.steel))
rig.stick.add(cacamba)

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
