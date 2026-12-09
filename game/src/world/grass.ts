import * as THREE from 'three'
import type { Terrain } from './terrain'

/**
 * Tufos de grama em billboard cruzado, instanciados e com vento no shader.
 * 1 draw call para milhares de tufos; alphaTest em vez de transparência.
 */

function bladeTexture(): THREE.Texture | null {
  if (typeof document === 'undefined') return null
  const w = 64
  const h = 64
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')
  if (!g) return null
  g.clearRect(0, 0, w, h)
  // 7 folhas por tufo
  for (let i = 0; i < 7; i++) {
    const x = 6 + Math.random() * (w - 12)
    const hgt = h * (0.55 + Math.random() * 0.45)
    const wdt = 2.2 + Math.random() * 2.4
    const grd = g.createLinearGradient(0, h, 0, h - hgt)
    const shade = 0.75 + Math.random() * 0.4
    grd.addColorStop(0, `rgba(${Math.round(120 * shade)},${Math.round(150 * shade)},${Math.round(80 * shade)},1)`)
    grd.addColorStop(1, `rgba(${Math.round(170 * shade)},${Math.round(200 * shade)},${Math.round(110 * shade)},1)`)
    g.fillStyle = grd
    g.beginPath()
    g.moveTo(x - wdt / 2, h)
    g.quadraticCurveTo(x + (Math.random() - 0.5) * 6, h - hgt * 0.6, x + (Math.random() - 0.5) * 10, h - hgt)
    g.lineTo(x + wdt / 2, h)
    g.closePath()
    g.fill()
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function crossGeometry(h = 0.75, w = 0.9) {
  const half = w / 2
  const pos: number[] = []
  const uv: number[] = []
  const pushQuad = (pts: number[][]) => {
    const [a, b, c, d] = pts
    pos.push(...a, ...b, ...c, ...a, ...c, ...d)
    uv.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1)
  }
  pushQuad([
    [-half, 0, 0],
    [half, 0, 0],
    [half, h, 0],
    [-half, h, 0],
  ])
  pushQuad([
    [0, 0, -half],
    [0, 0, half],
    [0, h, half],
    [0, h, -half],
  ])

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geo.computeVertexNormals()
  return geo
}

export class GrassField {
  mesh: THREE.InstancedMesh
  private material: THREE.MeshLambertMaterial
  private timeUniform = { value: 0 }
  count: number
  // estado por tufo (para reagir à escavação)
  private gx: Float32Array
  private gz: Float32Array
  private gh: Float32Array
  private gsc: Float32Array
  private grot: Float32Array
  private galive: Uint8Array

  constructor(
    private terrain: Terrain,
    count: number,
    avoid: { x: number; z: number; radius: number } = { x: 0, z: 0, radius: 0 },
  ) {
    const geo = crossGeometry()
    this.material = new THREE.MeshLambertMaterial({
      map: bladeTexture(),
      alphaTest: 0.45,
      side: THREE.DoubleSide,
      color: '#ffffff',
    })

    // vento: desloca em X/Z proporcional ao quadrado da altura
    this.material.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.timeUniform
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;\nattribute float aPhase;')
        .replace(
          '#include <begin_vertex>',
          `vec3 transformed = vec3( position );
           float bend = clamp( position.y / 0.75, 0.0, 1.0 );
           float sway = sin( uTime * 1.9 + aPhase + ( instanceMatrix[3].x + instanceMatrix[3].z ) * 0.22 );
           transformed.x += sway * 0.16 * bend * bend;
           transformed.z += sway * 0.1 * bend * bend;`,
        )
    }

    this.mesh = new THREE.InstancedMesh(geo, this.material, count)

    this.gx = new Float32Array(count)
    this.gz = new Float32Array(count)
    this.gh = new Float32Array(count)
    this.gsc = new Float32Array(count)
    this.grot = new Float32Array(count)
    this.galive = new Uint8Array(count)

    const phases = new Float32Array(count)
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const p = new THREE.Vector3()
    const s = new THREE.Vector3()
    const col = new THREE.Color()
    const up = new THREE.Vector3(0, 1, 0)

    let placed = 0
    let guard = 0
    while (placed < count && guard < count * 30) {
      guard++
      const x = (Math.random() - 0.5) * 236
      const z = (Math.random() - 0.5) * 236
      if (avoid.radius > 0 && Math.hypot(x - avoid.x, z - avoid.z) < avoid.radius) continue
      if (this.terrain.grassWeightAt(x, z) < 0.55) continue
      if (this.terrain.slopeAt(x, z) > 0.5) continue
      const h = this.terrain.heightAt(x, z)
      if (h < this.terrain.waterLevel + 0.6) continue

      const sc = 0.7 + Math.random() * 0.85
      const rot = Math.random() * Math.PI
      q.setFromAxisAngle(up, rot)
      p.set(x, h - 0.02, z)
      s.set(sc, sc * (0.85 + Math.random() * 0.4), sc)
      m.compose(p, q, s)
      this.mesh.setMatrixAt(placed, m)
      this.gx[placed] = x
      this.gz[placed] = z
      this.gh[placed] = h
      this.gsc[placed] = sc
      this.grot[placed] = rot
      this.galive[placed] = 1

      const v = 0.82 + Math.random() * 0.3
      col.setRGB(0.72 * v, 0.9 * v, 0.55 * v)
      this.mesh.setColorAt(placed, col)
      phases[placed] = Math.random() * Math.PI * 2
      placed++
    }

    this.count = placed
    this.mesh.count = placed
    this.mesh.instanceMatrix.needsUpdate = true
    geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1))
    this.mesh.frustumCulled = false
  }

  update(time: number) {
    this.timeUniform.value = time
  }

  /**
   * Reacomoda os tufos perto de uma área mexida: a grama desce junto com o
   * terreno e desaparece onde o chão foi comido (nada de grama flutuando).
   */
  refreshAround(cx: number, cz: number, radius: number) {
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const p = new THREE.Vector3()
    const s = new THREE.Vector3()
    const up = new THREE.Vector3(0, 1, 0)
    const r2 = radius * radius
    let touched = false

    for (let i = 0; i < this.count; i++) {
      if (!this.galive[i]) continue
      const dx = this.gx[i] - cx
      const dz = this.gz[i] - cz
      if (dx * dx + dz * dz > r2) continue
      const h = this.terrain.heightAt(this.gx[i], this.gz[i])
      if (h < this.gh[i] - 0.22) {
        // soterrada/arrancada: some
        this.galive[i] = 0
        m.makeScale(0, 0, 0)
        this.mesh.setMatrixAt(i, m)
        touched = true
        continue
      }
      const sc = this.gsc[i]
      q.setFromAxisAngle(up, this.grot[i])
      p.set(this.gx[i], h - 0.02, this.gz[i])
      s.set(sc, sc, sc)
      m.compose(p, q, s)
      this.mesh.setMatrixAt(i, m)
      touched = true
    }
    if (touched) this.mesh.instanceMatrix.needsUpdate = true
  }
}
