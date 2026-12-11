/**
 * Mede um GLB do jogo: imprime a caixa (mundo) de cada nó com nome.
 *
 *   npx esbuild tools/mede-glb.ts --bundle --format=esm --platform=node \
 *     --outfile=tools/mede-glb.mjs
 *   node tools/mede-glb.mjs public/models/escavadeira-ia-partes.glb
 *
 * Serve para achar onde encaixar peça nova (escapamento, escada, farol): dá o
 * mínimo e o máximo de cada peça em metros, no frame do arquivo.
 */
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
type FR = { result: ArrayBuffer | null; onloadend: (() => void) | null; readAsArrayBuffer(b: Blob): void }
const g = globalThis as unknown as { FileReader?: unknown }
if (!g.FileReader) {
  g.FileReader = class {
    result: ArrayBuffer | null = null
    onloadend: (() => void) | null = null
    onerror: (() => void) | null = null
    readAsArrayBuffer(b: Blob) { b.arrayBuffer().then((buf) => { this.result = buf; this.onloadend?.() }) }
  }
}
const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js')
const buf = readFileSync(process.argv[2])
const gltf = await new GLTFLoader().parseAsync(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '')
gltf.scene.updateMatrixWorld(true)
const f = (n: number) => n.toFixed(2).padStart(6)
gltf.scene.traverse((o) => {
  if (!o.name || o.name.endsWith('_malha')) return
  const b = new THREE.Box3().setFromObject(o)
  if (b.isEmpty()) return
  const s = b.getSize(new THREE.Vector3())
  console.log(`${o.name.padEnd(14)} x ${f(b.min.x)}..${f(b.max.x)}  y ${f(b.min.y)}..${f(b.max.y)}  z ${f(b.min.z)}..${f(b.max.z)}  (${s.x.toFixed(2)} x ${s.y.toFixed(2)} x ${s.z.toFixed(2)})`)
})
