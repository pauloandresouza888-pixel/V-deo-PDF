import * as THREE from 'three'

/**
 * Monte de terra EMPURRADO pela lâmina/caçamba.
 *
 * É o comportamento do vídeo de referência: enquanto a máquina anda com a
 * caçamba encostada no chão, a terra cortada vai se acumulando à frente,
 * formando um monte que cresce, transborda para os lados e — quando a
 * caçamba levanta — fica no chão como leira.
 *
 * A malha é uma grade pequena (alta resolução local, ~0,12 m por célula)
 * deformada a cada quadro por um perfil de talude. Assim a pilha tem
 * detalhe de verdade, coisa que a grade do terreno (1,5 m/célula) não dá.
 */

const SOIL = [0x6f4a2e, 0x7d5535, 0x8a6440, 0x63412a, 0x94714a]

export type SoilPileOpts = {
  /** largura transversal (m) */
  width?: number
  /** profundidade à frente da lâmina (m) */
  depth?: number
  /** resolução transversal */
  u?: number
  /** resolução longitudinal */
  v?: number
}

export class SoilPile {
  readonly mesh: THREE.Mesh
  private pos: THREE.BufferAttribute
  private col: THREE.BufferAttribute
  private geo: THREE.BufferGeometry
  private U: number
  private V: number
  private width: number
  private depth: number
  private amounts: Float32Array
  private shown = -1
  private noise: Float32Array

  constructor(opts: SoilPileOpts = {}) {
    this.width = opts.width ?? 2.7
    this.depth = opts.depth ?? 1.8
    this.U = opts.u ?? 18
    this.V = opts.v ?? 13

    const nv = (this.U + 1) * (this.V + 1)
    const positions = new Float32Array(nv * 3)
    const colors = new Float32Array(nv * 3)
    const idx: number[] = []
    for (let j = 0; j <= this.V; j++) {
      for (let i = 0; i <= this.U; i++) {
        const k = j * (this.U + 1) + i
        positions[k * 3] = (i / this.U - 0.5) * this.width
        positions[k * 3 + 1] = 0
        positions[k * 3 + 2] = (j / this.V) * this.depth
        if (j < this.V && i < this.U) {
          const a = k
          const b = k + 1
          const c = k + this.U + 1
          const d = c + 1
          idx.push(a, c, b, b, c, d)
        }
      }
    }
    this.geo = new THREE.BufferGeometry()
    this.pos = new THREE.BufferAttribute(positions, 3)
    this.pos.setUsage(THREE.DynamicDrawUsage)
    this.col = new THREE.BufferAttribute(colors, 3)
    this.col.setUsage(THREE.DynamicDrawUsage)
    this.geo.setAttribute('position', this.pos)
    this.geo.setAttribute('color', this.col)
    this.geo.setIndex(idx)

    // ruído fixo por vértice: dá a crosta irregular de monte de terra
    this.noise = new Float32Array(nv)
    for (let k = 0; k < nv; k++) {
      const h = Math.sin(k * 12.9898) * 43758.5453
      this.noise[k] = h - Math.floor(h)
    }
    this.amounts = new Float32Array(nv)

    this.mesh = new THREE.Mesh(
      this.geo,
      new THREE.MeshLambertMaterial({
        color: SOIL[0],
        vertexColors: true,
        flatShading: true,
      }),
    )
    this.mesh.castShadow = true
    this.mesh.receiveShadow = true
    this.mesh.visible = false
    this.mesh.frustumCulled = false
    this.mesh.matrixAutoUpdate = false
    this.write(0, 0, 0)
  }

  /** 0..1 do volume que a lâmina está empurrando */
  setAmount(t: number, layer = 0) {
    const a = THREE.MathUtils.clamp(t, 0, 1)
    const mat = this.mesh.material as THREE.MeshLambertMaterial
    const want = SOIL[layer % SOIL.length]
    if (mat.color.getHex() !== want) mat.color.setHex(want)
    if (Math.abs(a - this.shown) < 0.004 && this.shown >= 0) return
    this.shown = a
    this.mesh.visible = a > 0.02
    this.write(a, layer, 0)
  }

  /** posiciona na frente da lâmina, já alinhado com a máquina */
  place(x: number, y: number, z: number, scaleXZ = 1) {
    this.mesh.position.set(x, y, z)
    this.mesh.scale.set(scaleXZ, 1, scaleXZ)
    this.mesh.updateMatrix()
  }

  private write(a: number, layer: number, seed: number) {
    const pos = this.pos.array as Float32Array
    const col = this.col.array as Float32Array
    const peak = 0.06 + a * 0.92
    for (let j = 0; j <= this.V; j++) {
      const v = j / this.V
      // talude: alto junto da lâmina, caindo à frente
      const along = Math.pow(Math.max(0, 1 - v), 1.25) * (v > 0.94 ? 0 : 1)
      for (let i = 0; i <= this.U; i++) {
        const u = i / this.U - 0.5
        const k = j * (this.U + 1) + i
        // borda arredondada: o monte rola para os lados
        const across = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u) * 2, 3.2)), 0.34)
        const n = this.noise[k]
        const h = peak * along * across * (0.82 + n * 0.36)
        pos[k * 3 + 1] = h
        this.amounts[k] = h
        // variação tonal em torno de 1: a cor base vem do material
        const shade = 0.72 + n * 0.5 + h * 0.12
        col[k * 3] = shade
        col[k * 3 + 1] = shade * (0.985 + n * 0.03)
        col[k * 3 + 2] = shade * 0.97
      }
    }
    this.pos.needsUpdate = true
    this.col.needsUpdate = true
    this.geo.computeVertexNormals()
    this.geo.computeBoundingSphere()
  }
}
