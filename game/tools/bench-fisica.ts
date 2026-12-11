/**
 * Mede o Rapier no orçamento pedido: 4.000 torrões sobre o terreno do jogo.
 *
 *   npx esbuild tools/bench-fisica.ts --bundle --format=esm --platform=node \
 *     --outfile=tools/bench-fisica.mjs
 *   node tools/bench-fisica.mjs [quantidade]
 */
import * as THREE from 'three'
import { Terrain } from '../src/world/terrain'
import { Fisica } from '../src/fx/fisica'

const QUANTOS = Number(process.argv[2] ?? 4000)
const t0 = performance.now()
await Fisica.iniciar()
console.log(`Rapier carregado em ${(performance.now() - t0).toFixed(0)} ms`)

const terreno = new Terrain({ size: 300, segments: 120, waterLevel: 6 })
const fisica = new Fisica({ gravidade: 13, iteracoes: 4 })
const n = terreno.segments + 1
fisica.chaoDoTerreno(terreno.heights, n, terreno.size)

// torrão de teste: esfera facetada (mesma ideia dos torrões do jogo)
const geo = new THREE.IcosahedronGeometry(0.09, 1)
const pontos = new Float32Array(geo.attributes.position.array as Float32Array)

let criados = 0
for (let i = 0; i < QUANTOS; i++) {
  const x = (Math.random() - 0.5) * 40
  const z = (Math.random() - 0.5) * 40
  const y = terreno.heightAt(x, z) + 1.5 + Math.random() * 6
  const c = fisica.corpoConvexo(pontos, { x, y, z }, {
    atrito: 1.1,
    restituicao: 0.08,
    densidade: 1600,
  })
  if (c) criados++
}
console.log(`corpos criados: ${criados}`)

const passo = 1 / 60
let pior = 0
let soma = 0
const QUADROS = 240
for (let f = 0; f < QUADROS; f++) {
  const t = performance.now()
  fisica.update(passo)
  const dt = performance.now() - t
  soma += dt
  pior = Math.max(pior, dt)
  if (f === 30) console.log(`  0,5 s: ${fisica.acordados} acordados, ${dt.toFixed(2)} ms/quadro`)
  if (f === 150) console.log(`  2,5 s: ${fisica.acordados} acordados, ${dt.toFixed(2)} ms/quadro`)
}
console.log(`média ${(soma / QUADROS).toFixed(2)} ms/quadro · pior ${pior.toFixed(2)} ms · ${fisica.acordados} acordados no fim`)
console.log(`(orçamento: 33 ms de quadro inteiro a 30 fps — física deveria ficar abaixo de ~10 ms)`)
