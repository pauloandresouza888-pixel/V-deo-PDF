import * as THREE from 'three'
import type { Terrain } from './terrain'

/**
 * Anel externo do mundo (LOD): 4 faixas que continuam o miolo fino e vão até
 * ~1,4 km de diâmetro com poucos triângulos. A primeira fileira copia
 * exatamente a borda do miolo (mesma altura e mesma cor), então não há emenda.
 */

const PALETTE = {
  grass: new THREE.Color('#6f7f4a'),
  grassDark: new THREE.Color('#57683c'),
  dirt: new THREE.Color('#8a6a44'),
  rock: new THREE.Color('#8d8578'),
  rockHigh: new THREE.Color('#a9a294'),
}

const ROWS = [0, 14, 32, 58, 92, 135, 190, 260, 340, 430, 540, 660]

/** comprime as montanhas distantes: sem isso o anel vira uma parede de 280 m */
function soften(h: number) {
  return h > 45 ? 45 + (h - 45) * 0.3 : h
}
const REPEAT = 6.5

export function buildSkirt(terrain: Terrain): THREE.Mesh {
  const half = terrain.size / 2
  const cols = terrain.segments
  const verts: number[] = []
  const uvs: number[] = []
  const cols3: number[] = []
  const tmp = new THREE.Color()

  type Edge = (t: number, d: number) => { x: number; z: number }
  const edges: Edge[] = [
    (t, d) => ({ x: -half + t * terrain.size, z: -half - d }), // norte
    (t, d) => ({ x: -half + t * terrain.size, z: half + d }), // sul
    (t, d) => ({ x: half + d, z: -half + t * terrain.size }), // leste
    (t, d) => ({ x: -half - d, z: -half + t * terrain.size }), // oeste
  ]

  for (const edge of edges) {
    for (let r = 0; r < ROWS.length - 1; r++) {
      const d0 = ROWS[r]
      const d1 = ROWS[r + 1]
      for (let i = 0; i < cols; i++) {
        const t0 = i / cols
        const t1 = (i + 1) / cols
        const p00 = edge(t0, d0)
        const p10 = edge(t1, d0)
        const p01 = edge(t0, d1)
        const p11 = edge(t1, d1)

        const h = (p: { x: number; z: number }, d: number) =>
          d === 0 ? terrain.heightAt(p.x, p.z) : soften(terrain.baseHeightWorld(p.x, p.z))

        const y00 = h(p00, d0)
        const y10 = h(p10, d0)
        const y01 = h(p01, d1)
        const y11 = h(p11, d1)

        const push = (
          p: { x: number; z: number },
          y: number,
          d: number,
          uvx: number,
          uvy: number,
        ) => {
          verts.push(p.x, y, p.z)
          uvs.push((uvx * terrain.size) / REPEAT, (uvy * terrain.size) / REPEAT)
          if (d === 0) {
            tmp.copy(terrain.colorAtWorld(p.x, p.z))
          } else {
            const slope = Math.abs(terrain.baseHeightWorld(p.x + 3, p.z) - y)
            if (y > 28) tmp.copy(PALETTE.rockHigh)
            else if (slope > 2.4) tmp.copy(PALETTE.rock)
            else if (y < terrain.waterLevel + 2) tmp.copy(PALETTE.dirt)
            else tmp.copy(i % 7 === 0 ? PALETTE.grassDark : PALETTE.grass)
            tmp.multiplyScalar(0.92 + (Math.sin(p.x * 0.07 + p.z * 0.05) + 1) * 0.05)
          }
          cols3.push(tmp.r, tmp.g, tmp.b)
        }

        // dois triângulos (ordem anti-horária vista de cima)
        push(p00, y00, d0, t0, d0 / terrain.size)
        push(p01, y01, d1, t0, d1 / terrain.size)
        push(p11, y11, d1, t1, d1 / terrain.size)

        push(p00, y00, d0, t0, d0 / terrain.size)
        push(p11, y11, d1, t1, d1 / terrain.size)
        push(p10, y10, d0, t1, d0 / terrain.size)
      }
    }
  }

  // ---- cantos (os quatro quadrantes de fora)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      for (let r = 0; r < ROWS.length - 1; r++) {
        const d0 = ROWS[r]
        const d1 = ROWS[r + 1]
        for (let c = 0; c < ROWS.length - 1; c++) {
          const e0 = ROWS[c]
          const e1 = ROWS[c + 1]
          const P = (d: number, e: number) => ({
            x: sx * (half + d),
            z: sz * (half + e),
          })
          const p00 = P(d0, e0)
          const p01 = P(d0, e1)
          const p11 = P(d1, e1)
          const p10 = P(d1, e0)
          const hs = (p: { x: number; z: number }) => soften(terrain.baseHeightWorld(p.x, p.z))
          const y00 = hs(p00)
          const y01 = hs(p01)
          const y11 = hs(p11)
          const y10 = hs(p10)

          const pushC = (p: { x: number; z: number }, y: number) => {
            verts.push(p.x, y, p.z)
            uvs.push(p.x / REPEAT, p.z / REPEAT)
            if (y > 28) tmp.copy(PALETTE.rockHigh)
            else if (y < terrain.waterLevel + 2) tmp.copy(PALETTE.dirt)
            else tmp.copy(PALETTE.grass)
            tmp.multiplyScalar(0.94 + (Math.sin(p.x * 0.06 + p.z * 0.04) + 1) * 0.03)
            cols3.push(tmp.r, tmp.g, tmp.b)
          }
          pushC(p00, y00)
          pushC(p01, y01)
          pushC(p11, y11)
          pushC(p00, y00)
          pushC(p11, y11)
          pushC(p10, y10)
        }
      }
    }
  }

  // ---- garante winding anti-horário (senão o anel fica invisível / escuro)
  const swapTri = (arr: number[], i: number, a: number, b: number, stride: number) => {
    for (let k = 0; k < stride; k++) {
      const t = arr[i + a * stride + k]
      arr[i + a * stride + k] = arr[i + b * stride + k]
      arr[i + b * stride + k] = t
    }
  }
  for (let i = 0; i < verts.length; i += 9) {
    const ux = verts[i + 3] - verts[i]
    const uz = verts[i + 5] - verts[i + 2]
    const vx = verts[i + 6] - verts[i]
    const vz = verts[i + 8] - verts[i + 2]
    const ny = uz * vx - ux * vz
    if (ny < 0) {
      swapTri(verts, i, 1, 2, 3)
      swapTri(cols3, i, 1, 2, 3)
      const uvBase = i / 3 * 2
      swapTri(uvs, uvBase, 1, 2, 2)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols3, 3))
  geo.computeVertexNormals()

  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
  )
  mesh.receiveShadow = true
  mesh.name = 'skirt'
  return mesh
}
