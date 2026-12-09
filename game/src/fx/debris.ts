import * as THREE from 'three'
import type { Terrain } from '../world/terrain'

/**
 * Terra voando: torrões que saem da caçamba, caem com gravidade,
 * batem no chão e somem. Puro visual (a massa já é contabilizada no terreno).
 *
 * Tudo em um único InstancedMesh → 1 draw call.
 */

const GRAVITY = 15

export class Debris {
  mesh: THREE.InstancedMesh
  private capacity: number
  private pos: Float32Array
  private vel: Float32Array
  private spin: Float32Array
  private life: Float32Array
  private maxLife: Float32Array
  private size: Float32Array
  private cursor = 0

  private m = new THREE.Matrix4()
  private q = new THREE.Quaternion()
  private e = new THREE.Euler()
  private v = new THREE.Vector3()
  private s = new THREE.Vector3()
  private col = new THREE.Color()

  constructor(
    private terrain: Terrain,
    capacity = 260,
  ) {
    this.capacity = capacity
    this.pos = new Float32Array(capacity * 3)
    this.vel = new Float32Array(capacity * 3)
    this.spin = new Float32Array(capacity * 3)
    this.life = new Float32Array(capacity)
    this.maxLife = new Float32Array(capacity)
    this.size = new Float32Array(capacity)

    const geo = new THREE.DodecahedronGeometry(0.16, 0)
    const mat = new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true })
    this.mesh = new THREE.InstancedMesh(geo, mat, capacity)
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.frustumCulled = false

    for (let i = 0; i < capacity; i++) {
      this.m.makeScale(0, 0, 0)
      this.mesh.setMatrixAt(i, this.m)
      this.mesh.setColorAt(i, new THREE.Color('#6d5335'))
    }
    this.mesh.instanceMatrix.needsUpdate = true
  }

  /** cospe `count` torrões a partir de um ponto, com direção e energia */
  spawn(
    x: number,
    y: number,
    z: number,
    count: number,
    dirX = 0,
    dirZ = 0,
    energy = 1,
    sandy = false,
  ) {
    for (let k = 0; k < count; k++) {
      const i = this.cursor
      this.cursor = (this.cursor + 1) % this.capacity

      const spread = 0.9 * energy
      this.pos[i * 3] = x + (Math.random() - 0.5) * 0.45
      this.pos[i * 3 + 1] = y + (Math.random() - 0.5) * 0.2
      this.pos[i * 3 + 2] = z + (Math.random() - 0.5) * 0.45

      this.vel[i * 3] = dirX * (0.8 + Math.random() * 1.6) * energy + (Math.random() - 0.5) * spread
      this.vel[i * 3 + 1] = 1.2 + Math.random() * 2.2 * energy
      this.vel[i * 3 + 2] = dirZ * (0.8 + Math.random() * 1.6) * energy + (Math.random() - 0.5) * spread

      this.spin[i * 3] = (Math.random() - 0.5) * 8
      this.spin[i * 3 + 1] = (Math.random() - 0.5) * 8
      this.spin[i * 3 + 2] = (Math.random() - 0.5) * 8

      const life = 1.6 + Math.random() * 1.8
      this.life[i] = life
      this.maxLife[i] = life
      // torrões grandes o bastante para ler como "terra em pedaços"
      this.size[i] = sandy ? 0.7 + Math.random() * 0.55 : 1.0 + Math.random() * 0.85

      const shade = 0.78 + Math.random() * 0.42
      if (sandy) this.col.setRGB(0.86 * shade, 0.78 * shade, 0.58 * shade)
      else this.col.setRGB(0.6 * shade, 0.45 * shade, 0.29 * shade)
      this.mesh.setColorAt(i, this.col)
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true
  }

  update(dt: number) {
    let any = false
    for (let i = 0; i < this.capacity; i++) {
      if (this.life[i] <= 0) continue
      any = true
      this.life[i] -= dt

      this.vel[i * 3 + 1] -= GRAVITY * dt
      this.pos[i * 3] += this.vel[i * 3] * dt
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt

      this.spin[i * 3] += dt * 3
      this.spin[i * 3 + 1] += dt * 2

      const ground = this.terrain.heightAt(this.pos[i * 3], this.pos[i * 3 + 2])
      if (this.pos[i * 3 + 1] < ground + 0.08) {
        // assentou: para de quicar e some devagar
        this.pos[i * 3 + 1] = ground + 0.08
        this.vel[i * 3] *= 0.25
        this.vel[i * 3 + 1] = 0
        this.vel[i * 3 + 2] *= 0.25
        this.spin[i * 3] *= 0.4
        this.life[i] = Math.min(this.life[i], 0.8)
      }

      const t = Math.max(0, Math.min(1, this.life[i] / 0.8))
      const sc = this.size[i] * (0.35 + 0.65 * t)
      this.e.set(this.spin[i * 3], this.spin[i * 3 + 1], this.spin[i * 3 + 2])
      this.q.setFromEuler(this.e)
      this.v.set(this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2])
      this.s.set(sc, sc, sc)
      this.m.compose(this.v, this.q, this.s)
      this.mesh.setMatrixAt(i, this.m)

      if (this.life[i] <= 0) {
        this.m.makeScale(0, 0, 0)
        this.mesh.setMatrixAt(i, this.m)
      }
    }
    if (any) this.mesh.instanceMatrix.needsUpdate = true
  }
}
