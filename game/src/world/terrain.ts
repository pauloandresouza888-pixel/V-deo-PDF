import * as THREE from 'three'
import { fbm, ridged } from './noise'
import { SoloField } from './solo'

/**
 * Terreno 2.5D deformável.
 *
 * Ideias centrais (iguais às da referência):
 *  - Cada caçamba altera o mundo de forma permanente.
 *  - O material removido é MASSA: ou vai para a caçamba, ou vira pilha.
 *  - Cada célula carrega uma camada de solo (topsoil) que, removida, expõe
 *    material mais pobre — base para o sistema de teor de ouro por camada.
 *
 * Performance: a malha usa flat shading (normais calculadas na GPU), então
 * cavar não recalcula normais. Só as linhas sujas são reenviadas à GPU.
 */

export type TerrainOptions = { size?: number; segments?: number; waterLevel?: number }

const PALETTE = {
  grass: new THREE.Color('#87bc45'),
  grassDark: new THREE.Color('#5d8b30'),
  dirt: new THREE.Color('#b98a55'),
  dirtRich: new THREE.Color('#985330'),
  sand: new THREE.Color('#e7d7a7'),
  rock: new THREE.Color('#9b8f79'),
  rockHigh: new THREE.Color('#c0b59f'),
}
const tmp = new THREE.Color()
/** ruído barato por célula (0..1), usado para manchas de solo */
function patchMask(i: number, j: number): number {
  const h = Math.sin(i * 12.9898 + j * 78.233) * 43758.5453
  return h - Math.floor(h)
}

export class Terrain {
  readonly size: number
  readonly segments: number
  readonly waterLevel: number
  readonly cellSize: number
  readonly cellArea: number

  heights: Float32Array
  soil: Float32Array
  /** altura original: define em que camada o jogador está cavando */
  original: Float32Array

  mesh: THREE.Mesh
  geometry: THREE.BufferGeometry

  private positions: Float32Array
  private colors: Float32Array
  private masks: Float32Array
  private posAttr!: THREE.BufferAttribute
  private colAttr!: THREE.BufferAttribute
  private maskAttr!: THREE.BufferAttribute

  private dirtyMinJ = Infinity
  private dirtyMaxJ = -Infinity

  removedVolume = 0
  depositedVolume = 0

  constructor(opts: TerrainOptions = {}) {
    this.size = opts.size ?? 260
    this.segments = opts.segments ?? 176
    this.waterLevel = opts.waterLevel ?? 6.0

    const n = this.segments + 1
    this.cellSize = this.size / this.segments
    this.cellArea = this.cellSize * this.cellSize
    this.heights = new Float32Array(n * n)
    this.soil = new Float32Array(n * n)
    this.original = new Float32Array(n * n)
    this.positions = new Float32Array(n * n * 3)
    this.colors = new Float32Array(n * n * 3)
    this.masks = new Float32Array(n * n * 3)

    this.buildHeightmap()
    this.solo = new SoloField(n, this.size, this.cellSize, (x, z) => this.heightAt(x, z), this.waterLevel)
    this.geometry = new THREE.BufferGeometry()
    this.geometry.setIndex(new THREE.BufferAttribute(this.buildIndices(), 1))
    this.writeRows(0, this.segments)

    this.posAttr = new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage)
    this.colAttr = new THREE.BufferAttribute(this.colors, 3).setUsage(THREE.DynamicDrawUsage)
    this.geometry.setAttribute('position', this.posAttr)
    this.geometry.setAttribute('color', this.colAttr)
    this.geometry.setAttribute('uv', new THREE.BufferAttribute(this.buildUVs(), 2))
    this.maskAttr = new THREE.BufferAttribute(this.masks, 3).setUsage(THREE.DynamicDrawUsage)
    this.geometry.setAttribute('aMask', this.maskAttr)
    this.geometry.computeBoundingSphere()

    const grassTex = this.soilTexture('grass')
    const material = new THREE.MeshLambertMaterial({
      vertexColors: true,
      flatShading: true,
      map: grassTex,
    })

    // "splat" de três solos sem trocar de material: grama, terra e areia
    // misturados pelo atributo aMask (calculado por vértice).
    const dirtTex = this.soilTexture('dirt')
    const sandTex = this.soilTexture('sand')
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uDirt = { value: dirtTex }
      shader.uniforms.uSand = { value: sandTex }
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 aMask;\nvarying vec3 vMask;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMask = aMask;')
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nuniform sampler2D uDirt;\nuniform sampler2D uSand;\nvarying vec3 vMask;',
        )
        .replace(
          '#include <map_fragment>',
          `#ifdef USE_MAP
             vec3 tGrass = texture2D( map, vMapUv ).rgb;
             vec3 tDirt = texture2D( uDirt, vMapUv ).rgb;
             vec3 tSand = texture2D( uSand, vMapUv ).rgb;
             vec3 detail = tGrass * vMask.x + tDirt * vMask.y + tSand * vMask.z;
             diffuseColor.rgb *= detail * 1.3;
           #endif`,
        )
    }
    this.mesh = new THREE.Mesh(this.geometry, material)
    this.mesh.name = 'terrain'
    this.mesh.receiveShadow = true
  }

  // ------------------------------------------------------------- construção
  /**
   * Altura analítica em coordenadas normalizadas (0..1) do domínio.
   * É a **mesma** função usada pelo miolo fino e pelo anel externo — por isso
   * a emenda entre eles é invisível.
   */
  baseHeight(u: number, v: number): number {
    const x = u * 3.1
    const z = v * 3.1

    const ridge = ridged(x * 0.9 + 11.3, z * 0.9 - 4.7, 4)
    const hills = fbm(x * 2.2, z * 2.2, 4)
    const detail = fbm(x * 9, z * 9, 3)
    // lombadas curtas + irregularidade fina: o chão deixa de ser "liso"
    const mounds = ridged(x * 5.1 - 3.1, z * 5.1 + 7.4, 3)
    const chop = fbm(x * 15 + 21.7, z * 15 - 6.3, 2)
    const grit = fbm(x * 33 - 9.5, z * 33 + 14.2, 2)

    const edge = Math.pow(Math.max(Math.abs(u - 0.5), Math.abs(v - 0.5)) * 2, 1.6)
    let h =
      3 +
      edge * 26 +
      ridge * 12 * (0.35 + edge) +
      hills * 3.4 +
      detail * 0.9 +
      mounds * 1.5 +
      chop * 0.7 +
      grit * 0.22

    // terraços suaves: bancadas com "borda" — a leitura de terreno escavado
    const step = 1.35
    h = h * 0.84 + Math.round(h / step) * step * 0.16

    const basin = 1 - Math.min(1, Math.hypot(u - 0.5, v - 0.5) * 3.2)
    h = h * (1 - 0.55 * Math.max(0, basin)) + 2.2 * Math.max(0, basin)
    return h
  }

  baseSoil(u: number, v: number): number {
    return 0.6 + fbm(u * 3.1 * 4 + 40, v * 3.1 * 4 - 12, 3) * 1.5
  }

  /** altura analítica em coordenadas de mundo (usada pelo anel externo) */
  baseHeightWorld(wx: number, wz: number): number {
    return this.baseHeight(wx / this.size + 0.5, wz / this.size + 0.5)
  }

  private buildHeightmap() {
    const n = this.segments + 1
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const u = i / this.segments
        const v = j / this.segments
        const h = this.baseHeight(u, v)
        this.heights[j * n + i] = h
        this.original[j * n + i] = h
        this.soil[j * n + i] = this.baseSoil(u, v)
      }
    }
  }

  /** UV repetido: a textura de detalhe "gruda" no chão em escala de metros */
  private buildUVs() {
    const n = this.segments + 1
    const repeat = this.size / 6.5
    const uv = new Float32Array(n * n * 2)
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const k = (j * n + i) * 2
        uv[k] = (i / this.segments) * repeat
        uv[k + 1] = (j / this.segments) * repeat
      }
    }
    return uv
  }

  /** textura de detalhe por tipo de solo (grama, terra, areia) */
  private soilTexture(kind: 'grass' | 'dirt' | 'sand'): THREE.Texture | null {
    if (typeof document === 'undefined') return null
    const size = 256
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const g = canvas.getContext('2d')
    if (!g) return null

    g.fillStyle = '#f0f0f0'
    g.fillRect(0, 0, size, size)

    const speck = (count: number, rMin: number, rMax: number, alpha: number, dark: number) => {
      for (let i = 0; i < count; i++) {
        const x = Math.random() * size
        const y = Math.random() * size
        const r = rMin + Math.random() * (rMax - rMin)
        const v = 1 - Math.random() * dark
        const shade = Math.round(255 * v)
        g.fillStyle = `rgba(${shade},${shade},${shade},${alpha})`
        g.beginPath()
        g.arc(x, y, r, 0, Math.PI * 2)
        g.fill()
      }
    }

    if (kind === 'grass') {
      // tufos: riscos curtos
      for (let i = 0; i < 2600; i++) {
        const x = Math.random() * size
        const y = Math.random() * size
        const len = 2 + Math.random() * 5
        const v = 0.82 + Math.random() * 0.3
        const shade = Math.round(255 * v)
        g.strokeStyle = `rgba(${shade},${shade},${shade},0.55)`
        g.lineWidth = 0.8 + Math.random()
        g.beginPath()
        g.moveTo(x, y)
        g.lineTo(x + (Math.random() - 0.5) * 3, y - len)
        g.stroke()
      }
      speck(1400, 0.4, 1.2, 0.35, 0.3)
    } else if (kind === 'dirt') {
      speck(4200, 0.6, 2.6, 0.5, 0.42)
      // torrões maiores
      for (let i = 0; i < 220; i++) {
        const x = Math.random() * size
        const y = Math.random() * size
        const r = 3 + Math.random() * 7
        const shade = Math.round(255 * (0.85 + Math.random() * 0.2))
        g.fillStyle = `rgba(${shade},${shade},${shade},0.35)`
        g.beginPath()
        g.ellipse(x, y, r, r * 0.7, Math.random() * 3, 0, Math.PI * 2)
        g.fill()
      }
    } else {
      speck(9000, 0.3, 1.1, 0.5, 0.24)
      for (let i = 0; i < 300; i++) {
        const x = Math.random() * size
        const y = Math.random() * size
        const r = 0.8 + Math.random() * 1.6
        g.fillStyle = 'rgba(255,255,255,0.6)'
        g.beginPath()
        g.arc(x, y, r, 0, Math.PI * 2)
        g.fill()
      }
    }

    const tex = new THREE.CanvasTexture(canvas)
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping
    tex.colorSpace = THREE.SRGBColorSpace
    tex.anisotropy = 4
    return tex
  }

  /**
   * Textura procedural de solo (sem arquivos): grão fino + manchas.
   * Multiplicada pela cor de vértice, dá "matéria" ao chão sem custo de asset.
   */
  private detailTexture(): THREE.Texture | null {
    if (typeof document === 'undefined') return null
    const size = 256
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const g = canvas.getContext('2d')
    if (!g) return null

    g.fillStyle = '#f2f2f2'
    g.fillRect(0, 0, size, size)

    // manchas grandes (umidade / variação)
    for (let i = 0; i < 90; i++) {
      const x = Math.random() * size
      const y = Math.random() * size
      const r = 8 + Math.random() * 34
      const v = 0.86 + Math.random() * 0.16
      const grd = g.createRadialGradient(x, y, 0, x, y, r)
      const shade = Math.round(255 * v)
      grd.addColorStop(0, `rgba(${shade},${shade},${shade},0.55)`)
      grd.addColorStop(1, 'rgba(255,255,255,0)')
      g.fillStyle = grd
      g.beginPath()
      g.arc(x, y, r, 0, Math.PI * 2)
      g.fill()
    }

    // grão (pedrisco / torrões)
    for (let i = 0; i < 12000; i++) {
      const x = Math.random() * size
      const y = Math.random() * size
      const r = 0.4 + Math.random() * 1.7
      const v = 0.72 + Math.random() * 0.42
      const shade = Math.round(255 * v)
      g.fillStyle = `rgba(${shade},${shade},${shade},0.5)`
      g.beginPath()
      g.arc(x, y, r, 0, Math.PI * 2)
      g.fill()
    }

    const tex = new THREE.CanvasTexture(canvas)
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping
    tex.colorSpace = THREE.SRGBColorSpace
    tex.anisotropy = 4
    return tex
  }

  private buildIndices() {
    const n = this.segments + 1
    const idx = new Uint32Array(this.segments * this.segments * 6)
    let o = 0
    for (let j = 0; j < this.segments; j++) {
      for (let i = 0; i < this.segments; i++) {
        const a = j * n + i
        const b = a + 1
        const c = a + n
        const d = c + 1
        idx[o++] = a
        idx[o++] = c
        idx[o++] = b
        idx[o++] = b
        idx[o++] = c
        idx[o++] = d
      }
    }
    return idx
  }

  // ------------------------------------------------------------- consultas
  heightAt(wx: number, wz: number): number {
    const n = this.segments + 1
    const gx = (wx / this.size + 0.5) * this.segments
    const gz = (wz / this.size + 0.5) * this.segments
    const i = Math.max(0, Math.min(this.segments - 1, Math.floor(gx)))
    const j = Math.max(0, Math.min(this.segments - 1, Math.floor(gz)))
    const fx = Math.min(1, Math.max(0, gx - i))
    const fz = Math.min(1, Math.max(0, gz - j))
    const h00 = this.heights[j * n + i]
    const h10 = this.heights[j * n + i + 1]
    const h01 = this.heights[(j + 1) * n + i]
    const h11 = this.heights[(j + 1) * n + i + 1]
    return (h00 * (1 - fx) + h10 * fx) * (1 - fz) + (h01 * (1 - fx) + h11 * fx) * fz
  }

  slopeAt(wx: number, wz: number): number {
    const d = this.cellSize * 1.5
    const hx = this.heightAt(wx + d, wz) - this.heightAt(wx - d, wz)
    const hz = this.heightAt(wx, wz + d) - this.heightAt(wx, wz - d)
    return Math.hypot(hx, hz) / (2 * d)
  }

  /** altura média em 4 cantos (para assentar máquina) */
  sampleQuad(cx: number, cz: number, halfW: number, halfL: number) {
    const fl = this.heightAt(cx + halfW, cz + halfL)
    const fr = this.heightAt(cx - halfW, cz + halfL)
    const bl = this.heightAt(cx + halfW, cz - halfL)
    const br = this.heightAt(cx - halfW, cz - halfL)
    return {
      y: (fl + fr + bl + br) / 4,
      pitch: Math.atan2((fl + fr) / 2 - (bl + br) / 2, halfL * 2),
      roll: Math.atan2((fl + bl) / 2 - (fr + br) / 2, halfW * 2),
    }
  }

  // ------------------------------------------------------------- deformação
  /**
   * Remove material em um raio. Retorna o volume (m³) efetivamente removido.
   * Não cria pilha: o material vai para quem chamou (caçamba, caminhão...).
   */
  cut(wx: number, wz: number, radius: number, depth: number): number {
    if (depth <= 0) return 0
    const n = this.segments + 1
    const cs = this.cellSize
    const r2 = radius * radius

    const i0 = this.gridMin(wx - radius, this.segments)
    const i1 = this.gridMax(wx + radius, this.segments)
    const j0 = this.gridMin(wz - radius, this.segments)
    const j1 = this.gridMax(wz + radius, this.segments)

    let removed = 0
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const cx = (i / this.segments - 0.5) * this.size
        const cz = (j / this.segments - 0.5) * this.size
        const d2 = (cx - wx) * (cx - wx) + (cz - wz) * (cz - wz)
        if (d2 > r2) continue

        const t = 1 - Math.sqrt(d2) / radius
        // parede íngreme com fundo plano: o corte parece uma concha de caçamba
        const falloff = THREE.MathUtils.smoothstep(t, 0.04, 0.26)
        const idx = j * n + i
        const h = this.heights[idx]

        // dureza por camada: topsoil macio → cascalho → argila dura
        const dug = this.original[idx] - h
        const hardness = dug > 1.9 ? 0.26 : dug > 0.6 ? 0.55 : 1
        // borda "roída": cada célula cede um pouco diferente
        const hsh = Math.sin(i * 12.9898 + j * 78.233) * 43758.5453
        const crumble = 0.86 + (hsh - Math.floor(hsh)) * 0.28
        const actual = Math.min(
          depth * falloff * hardness * crumble,
          Math.max(0, h - this.waterLevel + 0.2),
        )
        if (actual <= 0) continue

        this.heights[idx] = h - actual
        this.soil[idx] = Math.max(0, this.soil[idx] - actual * 0.8)
        removed += actual * cs * cs
      }
    }

    if (removed > 0) {
      this.removedVolume += removed
      this.markDirty(j0, j1)
    }
    return removed
  }

  /** Deposiita material (m³) espalhando em um raio, formando pilha. */
  addMaterial(wx: number, wz: number, radius: number, volume: number) {
    if (volume <= 0) return
    const n = this.segments + 1
    const cs = this.cellSize
    const r2 = radius * radius

    const i0 = this.gridMin(wx - radius, this.segments)
    const i1 = this.gridMax(wx + radius, this.segments)
    const j0 = this.gridMin(wz - radius, this.segments)
    const j1 = this.gridMax(wz + radius, this.segments)

    const cells: Array<{ idx: number; w: number }> = []
    let totalW = 0
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const cx = (i / this.segments - 0.5) * this.size
        const cz = (j / this.segments - 0.5) * this.size
        const d2 = (cx - wx) * (cx - wx) + (cz - wz) * (cz - wz)
        if (d2 > r2) continue
        const t = 1 - Math.sqrt(d2) / radius
        const hsh = Math.sin(i * 12.9898 + j * 78.233) * 43758.5453
        const lump = 0.35 + (hsh - Math.floor(hsh)) * 1.3
        const w = t * t * (3 - 2 * t) * lump
        if (w <= 0) continue
        cells.push({ idx: j * n + i, w })
        totalW += w
      }
    }
    if (totalW <= 0) return

    for (const c of cells) {
      const add = (volume * c.w) / totalW / cs / cs
      this.heights[c.idx] += add
      this.soil[c.idx] += add * 0.5
    }
    this.depositedVolume += volume
    this.markDirty(j0, j1)
  }

  private gridMin(w: number, max: number) {
    return Math.max(0, Math.floor(((w / this.size) + 0.5) * this.segments))
  }
  private gridMax(w: number, max: number) {
    return Math.min(max, Math.ceil(((w / this.size) + 0.5) * this.segments))
  }

  private markDirty(j0: number, j1: number) {
    this.dirtyMinJ = Math.min(this.dirtyMinJ, j0)
    this.dirtyMaxJ = Math.max(this.dirtyMaxJ, j1)
  }

  /** envia à GPU apenas as linhas alteradas (chamado 1x por frame) */
  flush() {
    if (this.dirtyMinJ > this.dirtyMaxJ) return
    const j0 = Math.max(0, this.dirtyMinJ - 1)
    const j1 = Math.min(this.segments, this.dirtyMaxJ + 1)

    // talude: material solto escorre se o ângulo passar de ~36°
    this.slump(j0, j1)
    this.writeRows(j0, j1)

    const n = this.segments + 1
    const offset = j0 * n * 3
    const count = (j1 - j0 + 1) * n * 3
    for (const attr of [this.posAttr, this.colAttr, this.maskAttr]) {
      attr.clearUpdateRanges()
      attr.addUpdateRange(offset, count)
      attr.needsUpdate = true
    }
    this.geometry.computeBoundingSphere()

    this.dirtyMinJ = Infinity
    this.dirtyMaxJ = -Infinity
  }

  /** inclinação máxima antes de escorregar (1 passo por frame, barato) */
  private slump(j0: number, j1: number) {
    const n = this.segments + 1
    const maxDiff = this.cellSize * 2.1
    const jStart = Math.max(1, j0)
    const jEnd = Math.min(n - 2, j1)

    for (let j = jStart; j <= jEnd; j++) {
      for (let i = 1; i < n - 1; i++) {
        const idx = j * n + i
        const h = this.heights[idx]
        for (let k = 0; k < 2; k++) {
          const nIdx = k === 0 ? idx + 1 : idx + n
          const diff = h - this.heights[nIdx]
          if (Math.abs(diff) > maxDiff) {
            const move = (Math.abs(diff) - maxDiff) * 0.2
            if (diff > 0) {
              this.heights[idx] -= move
              this.heights[nIdx] += move
            } else {
              this.heights[idx] += move
              this.heights[nIdx] -= move
            }
          }
        }
      }
    }
  }

  /**
   * Sulco de esteira: afunda um pouco o solo, com limite total,
   * e devolve a profundidade aplicada (m).
   */
  rut(wx: number, wz: number, radius: number, depth: number, berm = 0): number {
    const n = this.segments + 1
    const cs = this.cellSize
    const r2 = radius * radius
    const i0 = this.gridMin(wx - radius, this.segments)
    const i1 = this.gridMax(wx + radius, this.segments)
    const j0 = this.gridMin(wz - radius, this.segments)
    const j1 = this.gridMax(wz + radius, this.segments)

    let applied = 0
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const cx = (i / this.segments - 0.5) * this.size
        const cz = (j / this.segments - 0.5) * this.size
        const d2 = (cx - wx) * (cx - wx) + (cz - wz) * (cz - wz)
        if (d2 > r2) continue
        const t = 1 - Math.sqrt(d2) / radius
        const idx = j * n + i
        const dug = this.original[idx] - this.heights[idx]
        if (dug > 0.32) continue // já afundou o bastante
        const d = depth * t * (1 - dug / 0.32)
        if (d > 0) {
          this.heights[idx] -= d
          applied += d * cs * cs
        }
        // borda levantada: a esteira empurra terra para os lados
        if (berm > 0 && t < 0.42) {
          const rim = berm * Math.sin((1 - t / 0.42) * Math.PI * 0.5) * ((t < 0.2) ? 0 : 1)
          if (rim > 0 && dug < 0.4) {
            this.heights[idx] += rim * 0.012
            applied += rim * 0.001
          }
        }
      }
    }
    // compactação: onde a esteira passa, a terra solta alisa (vira chão firme)
    if (applied > 0) {
      for (let j = Math.max(1, j0); j <= Math.min(this.segments - 1, j1); j++) {
        for (let i = Math.max(1, i0); i <= Math.min(this.segments - 1, i1); i++) {
          const cx = (i / this.segments - 0.5) * this.size
          const cz = (j / this.segments - 0.5) * this.size
          const d2 = (cx - wx) * (cx - wx) + (cz - wz) * (cz - wz)
          if (d2 > r2) continue
          const t = 1 - Math.sqrt(d2) / radius
          const k = j * n + i
          const avg =
            (this.heights[k - 1] + this.heights[k + 1] + this.heights[k - n] + this.heights[k + n]) * 0.25
          this.heights[k] += (avg - this.heights[k]) * 0.3 * t
        }
      }
      this.markDirty(j0, j1)
    }
    return applied
  }

  /** peso de grama (0..1) em coordenadas de mundo — usado pela vegetação rasteira */
  grassWeightAt(wx: number, wz: number): number {
    const n = this.segments + 1
    const gx = Math.max(0, Math.min(this.segments, Math.round((wx / this.size + 0.5) * this.segments)))
    const gz = Math.max(0, Math.min(this.segments, Math.round((wz / this.size + 0.5) * this.segments)))
    return this.masks[(gz * n + gx) * 3]
  }

  /** 0 seco … 1 encharcado (a chuva molha; afeta aderência e sulcos) */
  wetness = 0
  /** tipos de solo e umidade por célula (ver `solo.ts`) */
  readonly solo: SoloField

  /** 0 = topsoil, 1 = cascalho, 2 = argila */
  layerAt(wx: number, wz: number): number {
    const n = this.segments + 1
    const gx = Math.round((wx / this.size + 0.5) * this.segments)
    const gz = Math.round((wz / this.size + 0.5) * this.segments)
    const i = Math.max(0, Math.min(this.segments, gx))
    const j = Math.max(0, Math.min(this.segments, gz))
    const idx = j * n + i
    const dug = this.original[idx] - this.heights[idx]
    return dug > 1.9 ? 2 : dug > 0.6 ? 1 : 0
  }

  // ------------------------------------------------------------- cenário
  /** reenvia tudo para a GPU (usado depois de moldar o cenário) */
  refresh() {
    this.writeRows(0, this.segments)
    this.posAttr.needsUpdate = true
    this.colAttr.needsUpdate = true
    this.maskAttr.needsUpdate = true
    this.geometry.computeBoundingSphere()
  }

  private eachVertex(cx: number, cz: number, radius: number, fn: (idx: number, d: number, x: number, z: number) => void) {
    const n = this.segments + 1
    const half = this.size / 2
    const i0 = Math.max(0, Math.floor(((cx - radius) / this.size + 0.5) * this.segments))
    const i1 = Math.min(this.segments, Math.ceil(((cx + radius) / this.size + 0.5) * this.segments))
    const j0 = Math.max(0, Math.floor(((cz - radius) / this.size + 0.5) * this.segments))
    const j1 = Math.min(this.segments, Math.ceil(((cz + radius) / this.size + 0.5) * this.segments))
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const x = (i / this.segments) * this.size - half
        const z = (j / this.segments) * this.size - half
        const d = Math.hypot(x - cx, z - cz)
        if (d > radius) continue
        fn(j * n + i, d, x, z)
      }
    }
  }

  /** achata uma área (pátio, acampamento) com borda suave */
  flattenArea(cx: number, cz: number, radius: number, targetH: number, soil = 0.9) {
    const blend = radius * 0.45
    this.eachVertex(cx, cz, radius + blend, (idx, d, _x, _z) => {
      const t = 1 - THREE.MathUtils.smoothstep(d, radius * 0.55, radius + blend)
      const h = THREE.MathUtils.lerp(this.heights[idx], targetH, t)
      this.heights[idx] = h
      this.original[idx] = h
      this.soil[idx] = THREE.MathUtils.lerp(this.soil[idx], soil, t)
    })
    this.refresh()
  }

  /**
   * Abre uma bacia suave (lago raso / cava da pedreira).
   * O fundo desce até `floorLimit` no centro e volta suavemente à borda.
   */
  carveBowl(cx: number, cz: number, radius: number, depth: number, floorLimit = -Infinity) {
    this.eachVertex(cx, cz, radius, (idx, d) => {
      const h0 = this.heights[idx]
      const target = Math.max(floorLimit, h0 - depth)
      const k = Math.pow(1 - Math.min(1, d / radius) ** 2, 1.4)
      const h = THREE.MathUtils.lerp(h0, target, k)
      this.heights[idx] = h
      this.original[idx] = h
      this.soil[idx] = Math.min(this.soil[idx], 0.2)
    })
    this.refresh()
  }

  /** pinta uma área de um solo (cascalho claro, por exemplo) */
  markSoil(cx: number, cz: number, radius: number, soil: number) {
    this.eachVertex(cx, cz, radius, (idx) => {
      this.soil[idx] = soil
    })
    this.refresh()
  }

  /** cor de um vértice da malha fina, em coordenadas de mundo */
  colorAtWorld(wx: number, wz: number): THREE.Color {
    const n = this.segments + 1
    const gx = Math.max(0, Math.min(this.segments, Math.round((wx / this.size + 0.5) * this.segments)))
    const gz = Math.max(0, Math.min(this.segments, Math.round((wz / this.size + 0.5) * this.segments)))
    const p = (gz * n + gx) * 3
    return new THREE.Color(this.colors[p], this.colors[p + 1], this.colors[p + 2])
  }

  private writeRows(j0: number, j1: number) {
    const n = this.segments + 1
    const half = this.size / 2
    for (let j = j0; j <= j1; j++) {
      for (let i = 0; i < n; i++) {
        const idx = j * n + i
        const p = idx * 3
        const h = this.heights[idx]
        this.positions[p] = (i / this.segments) * this.size - half
        this.positions[p + 1] = h
        this.positions[p + 2] = (j / this.segments) * this.size - half

        const c = this.colorAt(i, j, h)
        this.colors[p] = c.r
        this.colors[p + 1] = c.g
        this.colors[p + 2] = c.b

        const [mg, md, ms] = this.maskAt(i, j, h)
        this.masks[p] = mg
        this.masks[p + 1] = md
        this.masks[p + 2] = ms
      }
    }
  }

  /** pesos de grama / terra / areia por vértice (para o splat) */
  private maskAt(i: number, j: number, h: number): [number, number, number] {
    const n = this.segments + 1
    const idx = j * n + i
    const hR = this.heights[j * n + Math.min(n - 1, i + 1)]
    const hD = this.heights[Math.min(n - 1, j + 1) * n + i]
    const slope = Math.hypot(hR - h, hD - h) / this.cellSize
    const beach = 1 - THREE.MathUtils.smoothstep(h, this.waterLevel + 0.25, this.waterLevel + 1.35)

    const dug = this.original[idx] - h

    let sand = THREE.MathUtils.clamp(beach, 0, 1)
    let dirt = THREE.MathUtils.clamp((slope - 0.35) * 2.2, 0, 1)
    let grass = Math.max(0, 1 - sand - dirt)

    if (dug > 0.28) {
      // chão escavado: transição suave entre camadas (sem zebra)
      const mid = THREE.MathUtils.smoothstep(dug, 0.8, 1.7)
      const deep = THREE.MathUtils.smoothstep(dug, 2.3, 3.4)
      sand = 0.15 + mid * 0.7 - deep * 0.55
      dirt = 0.85 - mid * 0.55 + deep * 0.5
      grass = 0
    } else if (dug < -0.22) {
      // pilha despejada: areia creme com manchas de terra
      sand = THREE.MathUtils.clamp(0.55 + patchMask(i, j) * 0.35, 0, 1)
      dirt = 1 - sand
      grass = 0
    } else if (this.soil[idx] < 0.35) {
      dirt = Math.max(dirt, 0.9) // solo revolvido
      grass = Math.max(0, 1 - sand - dirt)
    }
    const sum = sand + dirt + grass
    return [grass / sum, dirt / sum, sand / sum]
  }

  private colorAt(i: number, j: number, h: number): THREE.Color {
    const n = this.segments + 1
    const idx = j * n + i
    const hR = this.heights[j * n + Math.min(n - 1, i + 1)]
    const hD = this.heights[Math.min(n - 1, j + 1) * n + i]
    const slope = Math.hypot(hR - h, hD - h) / this.cellSize

    const tint = fbm(i * 0.14, j * 0.14, 2)
    const patch = fbm(i * 0.035 + 17, j * 0.035 - 9, 3)

    // praia: faixa estreita junto à água (não o vale inteiro)
    const beach = 1 - THREE.MathUtils.smoothstep(h, this.waterLevel + 0.25, this.waterLevel + 1.35)

    const dug = this.original[idx] - h

    let c: THREE.Color
    if (dug > 0.28) {
      // parede/buraco: camadas (terra → areia creme → argila vermelha), em degradê
      const mid = THREE.MathUtils.smoothstep(dug, 0.8, 1.7)
      const deep = THREE.MathUtils.smoothstep(dug, 2.3, 3.4)
      c = tmp.copy(PALETTE.dirt).lerp(PALETTE.sand, mid).lerp(PALETTE.dirtRich, deep * 0.85)
      c.lerp(PALETTE.sand, patch * 0.1)
    } else if (dug < -0.22) {
      // pilha despejada
      c = tmp.copy(PALETTE.sand).lerp(PALETTE.dirt, 0.18 + patchMask(i, j) * 0.3)
    } else if (slope > 1.15) c = tmp.copy(PALETTE.rockHigh)
    else if (slope > 0.82) c = tmp.copy(PALETTE.rock)
    else if (this.soil[idx] < 0.35) c = tmp.copy(PALETTE.dirtRich)
    else if (patch > 0.62) c = tmp.copy(PALETTE.dirt)
    else c = tmp.copy(tint > 0.52 ? PALETTE.grass : PALETTE.grassDark)

    if (beach > 0.001) c.lerp(PALETTE.sand, beach * 0.9)

    return c.multiplyScalar(0.9 + tint * 0.2)
  }
}
