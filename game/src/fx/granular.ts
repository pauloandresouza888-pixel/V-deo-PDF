import * as THREE from 'three'
import type { Terrain } from '../world/terrain'

/**
 * Terra granular de verdade: cada torrão é um corpo independente.
 * - Na caçamba eles se empilham em camadas (enchem de baixo para cima).
 * - Ao despejar/derramar, saem com velocidade própria, caem, quicam,
 *   rolam e se acomodam no terreno, virando monte.
 * - Tudo em um único InstancedMesh (1 draw call), com pool fixo.
 */

const GRAV = 19.5
const _m = new THREE.Matrix4()
const _p = new THREE.Vector3()
const _q = new THREE.Quaternion()
const _sc = new THREE.Vector3()
const _v = new THREE.Vector3()

const SOIL = [0x7d4a32, 0x86513a, 0x74432c, 0x8f5a3f, 0x6e4029, 0x8a563c]

type Clod = {
  idx: number
  on: boolean
  held: boolean
  slot: number
  p: THREE.Vector3
  v: THREE.Vector3
  q: THREE.Quaternion
  axis: THREE.Vector3
  spin: number
  s: THREE.Vector3
  r: number
  rest: number
  life: number
  settled: boolean
  vol: number
}

export interface Pocket {
  c: THREE.Vector3
  r: THREE.Vector3
}

export class GranularLoad {
  readonly group = new THREE.Group()
  private mesh: THREE.InstancedMesh
  private mound: THREE.Mesh
  private clods: Clod[] = []
  private slots: THREE.Vector3[] = []
  private slotUsed: boolean[] = []
  private held = 0
  private bucket: THREE.Object3D | null = null
  private pocket: Pocket = { c: new THREE.Vector3(), r: new THREE.Vector3(1, 1, 1) }
  private perBucket = 96
  private cap = 200
  private addBudget = 0

  constructor(
    parent: THREE.Object3D,
    private terrain: Terrain,
    opts: { cap?: number; perBucket?: number; mobile?: boolean } = {},
  ) {
    this.cap = opts.cap ?? (opts.mobile ? 150 : 260)
    this.perBucket = opts.perBucket ?? (opts.mobile ? 70 : 100)

    const geo = lumpy(new THREE.IcosahedronGeometry(1, 1), 0.34)
    const mat = new THREE.MeshLambertMaterial({ flatShading: true })
    this.mesh = new THREE.InstancedMesh(geo, mat, this.cap)
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.castShadow = true
    this.mesh.receiveShadow = true
    this.mesh.frustumCulled = false
    this.mesh.count = this.cap
    this.group.add(this.mesh)

    // massa de terra sob os torrões: tapa os vãos entre eles
    this.mound = new THREE.Mesh(
      lumpy(new THREE.IcosahedronGeometry(1, 1), 0.22),
      new THREE.MeshLambertMaterial({ color: 0x7d4a32, flatShading: true }),
    )
    this.mound.visible = false
    this.mound.castShadow = true

    for (let i = 0; i < this.cap; i++) {
      const c: Clod = {
        idx: i,
        on: false,
        held: false,
        slot: -1,
        p: new THREE.Vector3(),
        v: new THREE.Vector3(),
        q: new THREE.Quaternion(),
        axis: new THREE.Vector3(),
        spin: 0,
        s: new THREE.Vector3(1, 1, 1),
        r: 0.1,
        rest: 0,
        life: 0,
        settled: false,
        vol: 0,
      }
      this.clods.push(c)
      _m.compose(_p.set(0, 0, 0), _q.identity(), _sc.set(0, 0, 0))
      this.mesh.setMatrixAt(i, _m)
      this.mesh.setColorAt(i, new THREE.Color(SOIL[i % SOIL.length]))
    }
    this.mesh.instanceMatrix.needsUpdate = true
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true

    parent.add(this.group)
    this.group.add(this.mound)
  }

  // ------------------------------------------------------------- acoplamento
  bind(bucket: THREE.Object3D, pocket: Pocket) {
    if (this.bucket === bucket) return
    this.reset()
    this.bucket = bucket
    this.pocket = pocket
    if (this.mound.parent !== bucket) {
      bucket.add(this.mound)
      this.mound.position.copy(pocket.c)
      this.mound.scale.set(pocket.r.x * 0.62, pocket.r.y * 0.5, pocket.r.z * 0.62)
    }
    this.buildSlots()
  }

  private buildSlots() {
    this.slots.length = 0
    this.slotUsed.length = 0
    const layers = 6
    const per = Math.max(4, Math.round(this.perBucket / layers))
    for (let l = 0; l < layers; l++) {
      const t = l / (layers - 1)
      const y = -0.72 + t * 1.4
      const shrink = Math.sqrt(Math.max(0.06, 1 - t * t * 0.88))
      for (let i = 0; i < per; i++) {
        const a = Math.random() * Math.PI * 2
        const rr = Math.sqrt(Math.random()) * shrink * 0.96
        this.slots.push(
          new THREE.Vector3(
            this.pocket.c.x + Math.cos(a) * rr * this.pocket.r.x,
            this.pocket.c.y + y * this.pocket.r.y * 0.72,
            this.pocket.c.z + Math.sin(a) * rr * this.pocket.r.z,
          ),
        )
        this.slotUsed.push(false)
      }
    }
    this.perBucket = this.slots.length
  }

  /** fração 0..1 de caçamba cheia (chamado pela máquina) */
  setFill(frac: number, owner: THREE.Object3D) {
    if (this.bucket !== owner) return
    const want = Math.round(THREE.MathUtils.clamp(frac, 0, 1) * this.perBucket)
    if (want > this.held) {
      for (let i = this.held; i < want; i++) this.holdNext()
    } else if (want < this.held) {
      for (let i = this.held; i > want; i--) this.dropTop(0.6)
    }
    this.held = want
    this.mound.visible = frac > 0.03
    if (this.mound.visible) {
      const k = 0.35 + frac * 0.65
      this.mound.scale.set(
        this.pocket.r.x * 0.64 * k,
        this.pocket.r.y * 0.52 * k,
        this.pocket.r.z * 0.66 * k,
      )
      this.mound.position.y = this.pocket.c.y - this.pocket.r.y * 0.42 + frac * this.pocket.r.y * 0.55
    }
  }

  private holdNext() {
    let slot = -1
    for (let i = 0; i < this.slotUsed.length; i++) {
      if (!this.slotUsed[i]) {
        slot = i
        break
      }
    }
    if (slot < 0) return
    const c = this.take()
    if (!c) return
    this.slotUsed[slot] = true
    c.slot = slot
    c.on = true
    c.held = true
    c.settled = false
    c.rest = 0
    c.life = 0
    c.vol = 0.003 + Math.random() * 0.004
    c.r = 0.052 + Math.random() * 0.046
    c.s.set(c.r * (0.85 + Math.random() * 0.45), c.r * (0.62 + Math.random() * 0.36), c.r * (0.85 + Math.random() * 0.45))
    c.q.setFromEuler(new THREE.Euler(Math.random() * 3, Math.random() * 3, Math.random() * 3))
    c.axis.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize()
    c.spin = 0
    c.p.copy(this.slots[slot])
    if (this.mesh.instanceColor) {
      const col = new THREE.Color(SOIL[(Math.random() * SOIL.length) | 0])
      col.offsetHSL(0, (Math.random() - 0.5) * 0.04, (Math.random() - 0.5) * 0.035)
      this.mesh.setColorAt(c.idx, col)
      this.mesh.instanceColor.needsUpdate = true
    }
  }

  private dropTop(push: number) {
    let best = -1
    let bestSlot = -1
    for (let i = 0; i < this.clods.length; i++) {
      const c = this.clods[i]
      if (c.held && c.slot > bestSlot) {
        bestSlot = c.slot
        best = i
      }
    }
    if (best < 0) return
    const c = this.clods[best]
    this.detach(c, push)
  }

  private detach(c: Clod, push: number) {
    if (c.slot >= 0) this.slotUsed[c.slot] = false
    c.slot = -1
    c.held = false
    c.settled = false
    c.rest = 0
    c.life = 0
    c.vol = 0.004 + Math.random() * 0.006
    c.v.set(
      (Math.random() - 0.5) * 1.1,
      push * (0.4 + Math.random() * 0.7),
      (Math.random() - 0.5) * 1.1,
    )
    c.spin = (Math.random() - 0.5) * 9
    c.axis.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize()
    this.lastDetached = c
  }

  /** despejo / derramamento: solta torrões na boca da caçamba */
  release(volume: number, at: THREE.Vector3, push: THREE.Vector3, owner: THREE.Object3D) {
    if (this.bucket !== owner) return
    const n = THREE.MathUtils.clamp(Math.round((volume / 0.024) * 1.1), 1, 12)
    for (let i = 0; i < n; i++) {
      if (this.held <= 0) break
      this.dropTop(0)
      const c = this.lastDetached
      if (!c) continue
      c.p.copy(at).add(
        _v.set((Math.random() - 0.5) * 0.5, (Math.random() - 0.3) * 0.3, (Math.random() - 0.5) * 0.5),
      )
      c.v.copy(push).multiplyScalar(0.6).add(
        _v.set((Math.random() - 0.5) * 1.6, -0.6 - Math.random() * 1.4, (Math.random() - 0.5) * 1.6),
      )
    }
    this.held = Math.max(0, this.held - Math.min(n, this.held))
  }

  private lastDetached: Clod | null = null

  /** terra voando no dente da caçamba ao escavar */
  burst(at: THREE.Vector3, count = 4, power = 1.6) {
    for (let i = 0; i < count; i++) {
      const c = this.take()
      if (!c) break
      c.on = true
      c.held = false
      c.settled = false
      c.rest = 0
      c.life = 0
      c.vol = 0.003 + Math.random() * 0.004
      c.r = 0.06 + Math.random() * 0.05
      c.s.set(c.r, c.r * 0.8, c.r)
      c.q.setFromEuler(new THREE.Euler(Math.random() * 3, Math.random() * 3, Math.random() * 3))
      c.p.copy(at)
      c.v.set(Math.random() - 0.5, 0.3 + Math.random(), Math.random() - 0.5).multiplyScalar(power)
      c.spin = (Math.random() - 0.5) * 10
      c.axis.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize()
    }
  }

  private take(): Clod | null {
    for (let i = 0; i < this.clods.length; i++) {
      const c = this.clods[i]
      if (!c.on) {
        c.on = true
        return c
      }
    }
    // sem vaga: recicla o mais velho já assentado
    let oldest: Clod | null = null
    let best = -1
    for (const c of this.clods) {
      if (!c.held && c.settled && c.life > best) {
        best = c.life
        oldest = c
      }
    }
    if (oldest) {
      oldest.life = 0
      oldest.settled = false
      return oldest
    }
    return null
  }

  reset() {
    for (const c of this.clods) {
      c.on = false
      c.held = false
      c.settled = false
      c.slot = -1
      c.life = 0
    }
    this.slotUsed.fill(false)
    this.held = 0
    this.mound.visible = false
    for (let i = 0; i < this.cap; i++) {
      _m.compose(_p.set(0, 0, 0), _q.identity(), _sc.set(0, 0, 0))
      this.mesh.setMatrixAt(i, _m)
    }
    this.mesh.instanceMatrix.needsUpdate = true
  }

  // ------------------------------------------------------------------ física
  update(dt: number) {
    const step = Math.min(dt, 1 / 40)
    this.addBudget = 3
    const bucket = this.bucket
    if (bucket) bucket.updateMatrixWorld()

    for (let i = 0; i < this.clods.length; i++) {
      const c = this.clods[i]
      if (!c.on) continue

      if (c.held && bucket) {
        // segue a caçamba, com micro-assentamento
        _p.copy(this.slots[c.slot]).applyMatrix4(bucket.matrixWorld)
        c.p.lerp(_p, Math.min(1, step * 18))
        bucket.getWorldQuaternion(_q)
        c.q.copy(_q)
        c.q.multiply(_qc(c.slot))
      } else if (!c.settled) {
        c.v.y -= GRAV * step
        c.p.addScaledVector(c.v, step)
        if (c.spin) {
          _q.setFromAxisAngle(c.axis, c.spin * step)
          c.q.premultiply(_q)
        }
        const h = this.terrain.heightAt(c.p.x, c.p.z) + c.r * 0.55
        if (c.p.y < h) {
          c.p.y = h
          if (c.v.y < 0) c.v.y *= -0.24
          c.v.x *= 0.52
          c.v.z *= 0.52
          c.spin *= 0.62
          if (Math.abs(c.v.y) < 0.55 && c.v.lengthSq() < 0.5) {
            c.rest += step
            if (c.rest > 0.16) {
              c.settled = true
              c.life = 0
              c.q.setFromEuler(
                new THREE.Euler((Math.random() - 0.5) * 0.5, Math.random() * 3, (Math.random() - 0.5) * 0.5),
              )
              c.p.y -= c.r * 0.22
              if (this.addBudget-- > 0) {
                this.terrain.addMaterial(c.p.x, c.p.z, Math.max(0.15, c.r * 1.6), c.vol * 3)
              }
            }
          }
        }
        if (c.p.y < -6) c.on = false
      } else {
        // assentado: fica no monte e depois some (a terra já foi somada ao terreno)
        c.life += step
        if (c.life > 9) c.on = false
        const h = this.terrain.heightAt(c.p.x, c.p.z)
        if (c.p.y < h + c.r * 0.3) c.p.y = h + c.r * 0.3
      }

      const fade = c.settled && c.life > 7 ? Math.max(0, 1 - (c.life - 7) / 2) : 1
      _m.compose(c.p, c.q, _sc.copy(c.s).multiplyScalar(fade))
      this.mesh.setMatrixAt(i, _m)
    }
    this.mesh.instanceMatrix.needsUpdate = true
  }
}

// cache de quaternion por slot (giro fixo, para não tremer)
const slotQ: THREE.Quaternion[] = []
function _qc(slot: number) {
  if (!slotQ[slot]) {
    slotQ[slot] = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(Math.random() * 3, Math.random() * 3, Math.random() * 3),
    )
  }
  return slotQ[slot]
}

/** deforma a esfera em torrão (hash pela posição: vértices compartilhados não rasgam) */
export function lumpy(geo: THREE.BufferGeometry, amt: number) {
  const pos = geo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    const z = pos.getZ(i)
    const h = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453
    const f = 1 + (h - Math.floor(h) - 0.5) * amt
    pos.setXYZ(i, x * f, y * f, z * f)
  }
  pos.needsUpdate = true
  geo.computeVertexNormals()
  return geo
}
