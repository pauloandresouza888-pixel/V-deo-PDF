import * as THREE from 'three'
import type { Terrain } from './terrain'

/**
 * Terreno volumétrico por chunks.
 *
 * O campo de altura do `terrain.ts` só sabe de uma superfície: uma coluna por
 * célula, sem parede vertical, sem buraco embaixo de saliência. Para cavar de
 * verdade (vala de parede reta, túnel, beira de talude) a terra precisa de
 * **densidade no espaço** — e daí a malha é gerada por *surface nets* (primo
 * barato do marching cubes: um vértice por célula com troca de sinal, ligado em
 * quadriláteros entre as células vizinhas).
 *
 * Convenção: densidade **positiva = terra**, negativa = ar, zero = superfície.
 * Escavar é subtrair uma esfera (ou caixa) da densidade; a malha é reconstruída
 * só do chunk tocado.
 *
 * Resolução típica: chunk de 8 m com 32 células → 0,25 m por amostra. Um chunk
 * assim custa 33³ = 35.937 floats (144 KB em Float32) — por isso chunk é
 * alocado sob demanda, e não o mapa inteiro de uma vez.
 */

export type OpcoesChunk = {
  /** lado do chunk em metros */
  tamanho?: number
  /** células por lado (amostras = células + 1) */
  resolucao?: number
  /** canto mínimo do chunk no mundo */
  origem?: THREE.Vector3
}

export class ChunkVolume {
  readonly tamanho: number
  readonly res: number
  /** amostras por lado (res + 1) */
  readonly n: number
  readonly origem: THREE.Vector3
  /** densidade em ordem (i * n + j) * n + k, positiva = terra */
  readonly dens: Float32Array
  private modMin = new THREE.Vector3(Infinity, Infinity, Infinity)
  private modMax = new THREE.Vector3(-Infinity, -Infinity, -Infinity)

  constructor(opts: OpcoesChunk = {}) {
    this.tamanho = opts.tamanho ?? 8
    this.res = opts.resolucao ?? 32
    this.n = this.res + 1
    this.origem = opts.origem?.clone() ?? new THREE.Vector3()
    this.dens = new Float32Array(this.n * this.n * this.n)
  }

  /** bytes de memória do campo (sem a malha) */
  get bytes() {
    return this.dens.byteLength
  }

  /** distância entre amostras (m) */
  get passo() {
    return this.tamanho / this.res
  }

  private idx(i: number, j: number, k: number) {
    return (i * this.n + j) * this.n + k
  }

  /** densidade em coordenada de mundo */
  densidade(x: number, y: number, z: number): number {
    const i = Math.round((x - this.origem.x) / this.passo)
    const j = Math.round((y - this.origem.y) / this.passo)
    const k = Math.round((z - this.origem.z) / this.passo)
    if (i < 0 || j < 0 || k < 0 || i >= this.n || j >= this.n || k >= this.n) return -Infinity
    return this.dens[this.idx(i, j, k)]
  }

  /** preenche a partir do campo de altura: terra abaixo da superfície */
  preencheDoTerreno(terrain: Terrain) {
    const p = this.passo
    for (let i = 0; i < this.n; i++) {
      const x = this.origem.x + i * p
      for (let k = 0; k < this.n; k++) {
        const z = this.origem.z + k * p
        const h = terrain.heightAt(x, z)
        for (let j = 0; j < this.n; j++) {
          const y = this.origem.y + j * p
          // positivo dentro da terra, e o quanto antes de 0 dá superfície limpa
          this.dens[this.idx(i, j, k)] = Math.min(h - y, p * 1.5)
        }
      }
    }
    this.modMin.set(this.origem.x, this.origem.y, this.origem.z)
    this.modMax.copy(this.origem).addScalar(this.tamanho)
  }

  /** escava uma esfera (m³ removidos podem ser lidos em `volumeRemovido`) */
  escavaEsfera(centro: THREE.Vector3, raio: number): number {
    const p = this.passo
    let removido = 0
    const i0 = Math.max(0, Math.floor((centro.x - raio - this.origem.x) / p))
    const i1 = Math.min(this.n - 1, Math.ceil((centro.x + raio - this.origem.x) / p))
    const j0 = Math.max(0, Math.floor((centro.y - raio - this.origem.y) / p))
    const j1 = Math.min(this.n - 1, Math.ceil((centro.y + raio - this.origem.y) / p))
    const k0 = Math.max(0, Math.floor((centro.z - raio - this.origem.z) / p))
    const k1 = Math.min(this.n - 1, Math.ceil((centro.z + raio - this.origem.z) / p))
    const volAmostra = p * p * p
    for (let i = i0; i <= i1; i++) {
      const dx = this.origem.x + i * p - centro.x
      for (let k = k0; k <= k1; k++) {
        const dz = this.origem.z + k * p - centro.z
        for (let j = j0; j <= j1; j++) {
          const dy = this.origem.y + j * p - centro.y
          const d = Math.hypot(dx, dy, dz)
          if (d > raio) continue
          const id = this.idx(i, j, k)
          const antes = this.dens[id]
          if (antes <= 0) continue
          // a densidade desce até `raio` e para: fica uma parede suave
          const novo = Math.min(antes, d - raio)
          if (novo < antes) {
            this.dens[id] = novo
            removido += (antes - novo) * volAmostra
          }
        }
      }
    }
    this.toca(new THREE.Vector3(centro.x - raio, centro.y - raio, centro.z - raio))
    this.toca(new THREE.Vector3(centro.x + raio, centro.y + raio, centro.z + raio))
    return removido
  }

  private toca(p: THREE.Vector3) {
    this.modMin.min(p)
    this.modMax.max(p)
  }

  /**
   * Gera a malha por *surface nets*: um vértice por célula que tem troca de
   * sinal, colocado no centro dos cruzamentos das arestas; e um quadrilátero
   * por aresta da grade que cruza a superfície.
   */
  malha(): THREE.BufferGeometry | null {
    const res = this.res
    const p = this.passo
    const d = this.dens
    const celula = new Int32Array(res * res * res).fill(-1)
    const posicoes: number[] = []
    const indices: number[] = []

    // 12 arestas do cubo: pares de cantos
    const A = [0, 0, 0, 1, 4, 4, 2, 2, 0, 1, 5, 6]
    const B = [1, 2, 4, 5, 5, 6, 3, 6, 4, 5, 6, 7]
    const CX = [0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 1, 1]
    const CY = [0, 0, 0, 1, 0, 0, 1, 1, 0, 1, 0, 1]
    const CZ = [0, 1, 0, 0, 0, 1, 0, 1, 0, 1, 1, 1]
    const vals = new Float32Array(8)

    for (let i = 0; i < res; i++) {
      for (let j = 0; j < res; j++) {
        for (let k = 0; k < res; k++) {
          let dentro = 0
          for (let c = 0; c < 8; c++) {
            const v = d[this.idx(i + CX[c], j + CY[c], k + CZ[c])]
            vals[c] = v
            if (v > 0) dentro++
          }
          if (dentro === 0 || dentro === 8) continue
          let sx = 0
          let sy = 0
          let sz = 0
          let quantos = 0
          for (let e = 0; e < 12; e++) {
            const a = A[e]
            const b = B[e]
            const va = vals[a]
            const vb = vals[b]
            if (va > 0 === vb > 0) continue
            const t = va / (va - vb)
            sx += CX[a] + (CX[b] - CX[a]) * t
            sy += CY[a] + (CY[b] - CY[a]) * t
            sz += CZ[a] + (CZ[b] - CZ[a]) * t
            quantos++
          }
          if (quantos === 0) continue
          celula[(i * res + j) * res + k] = posicoes.length / 3
          posicoes.push(
            this.origem.x + (i + sx / quantos) * p,
            this.origem.y + (j + sy / quantos) * p,
            this.origem.z + (k + sz / quantos) * p,
          )
        }
      }
    }
    if (posicoes.length === 0) return null

    const cel = (i: number, j: number, k: number) => {
      if (i < 0 || j < 0 || k < 0 || i >= res || j >= res || k >= res) return -1
      return celula[(i * res + j) * res + k]
    }
    // quads por aresta que cruza a superfície
    for (let i = 1; i < res; i++) {
      for (let j = 1; j < res; j++) {
        for (let k = 1; k < res; k++) {
          // aresta em X
          if (d[this.idx(i, j, k)] > 0 !== d[this.idx(i + 1, j, k)] > 0) {
            this.quad(cel, indices, i, j - 1, k - 1, i, j, k - 1, i, j, k, i, j - 1, k)
          }
          // aresta em Y
          if (d[this.idx(i, j, k)] > 0 !== d[this.idx(i, j + 1, k)] > 0) {
            this.quad(cel, indices, i - 1, j, k - 1, i, j, k - 1, i, j, k, i - 1, j, k)
          }
          // aresta em Z
          if (d[this.idx(i, j, k)] > 0 !== d[this.idx(i, j, k + 1)] > 0) {
            this.quad(cel, indices, i - 1, j - 1, k, i, j - 1, k, i, j, k, i - 1, j, k)
          }
        }
      }
    }
    if (indices.length === 0) return null

    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(posicoes, 3))
    geo.setIndex(indices)
    geo.computeVertexNormals()
    geo.computeBoundingSphere()
    return geo
  }

  private quad(
    cel: (i: number, j: number, k: number) => number,
    indices: number[],
    i0: number, j0: number, k0: number,
    i1: number, j1: number, k1: number,
    i2: number, j2: number, k2: number,
    i3: number, j3: number, k3: number,
  ) {
    const a = cel(i0, j0, k0)
    const b = cel(i1, j1, k1)
    const c = cel(i2, j2, k2)
    const e = cel(i3, j3, k3)
    if (a < 0 || b < 0 || c < 0 || e < 0) return
    indices.push(a, b, c, a, c, e)
  }
}
