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
    this.cap = opts.cap ?? (opts.mobile ? 520 : 980)
    this.perBucket = opts.perBucket ?? (opts.mobile ? 66 : 108)

    const geo = lumpy(new THREE.IcosahedronGeometry(1, 1), 0.46)
    const mat = new THREE.MeshLambertMaterial({ flatShading: true })
    this.mesh = new THREE.InstancedMesh(geo, mat, this.cap)
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.castShadow = true
    this.mesh.receiveShadow = true
    this.mesh.frustumCulled = false
    this.mesh.count = this.cap
    this.group.add(this.mesh)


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
  }

  // ------------------------------------------------------------- acoplamento
  bind(bucket: THREE.Object3D, pocket: Pocket) {
    if (this.bucket === bucket) return
    this.reset()
    this.bucket = bucket
    this.pocket = pocket
    this.buildSlots()
  }

  private buildSlots() {
    this.slots.length = 0
    this.slotUsed.length = 0
    // o número de torrões sai do volume real da caçamba (~8 dm³ por torrão)
    const vol = 8 * this.pocket.r.x * this.pocket.r.y * this.pocket.r.z
    this.perBucket = THREE.MathUtils.clamp(Math.round(vol / 0.0036), 60, 460)
    const layers = 8
    const per = Math.max(5, Math.round(this.perBucket / layers))
    for (let l = 0; l < layers; l++) {
      const t = l / (layers - 1)
      const y = -0.78 + t * 1.5
      // enchimento cilíndrico (bem cheio no meio, afinando só nas pontas)
      const shrink = t < 0.14 ? 0.6 + (t / 0.14) * 0.4 : t > 0.88 ? 0.6 + ((1 - t) / 0.12) * 0.4 : 1
      for (let i = 0; i < per; i++) {
        // espiral de Vogel: distribui sem buraco nem aglomerado
        const k = (i + 0.5) / per
        const a = k * Math.PI * 2 * 2.39996 + l * 1.7
        const rr = Math.sqrt(k) * shrink * 0.94
        this.slots.push(
          new THREE.Vector3(
            this.pocket.c.x + Math.cos(a) * rr * this.pocket.r.x,
            this.pocket.c.y + y * this.pocket.r.y * 0.7 + (Math.random() - 0.5) * 0.02,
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
    c.vol = 0.0024 + Math.random() * 0.0026
    c.r = 0.058 + Math.random() * 0.042
    c.s.set(c.r * (0.9 + Math.random() * 0.4), c.r * (0.68 + Math.random() * 0.34), c.r * (0.9 + Math.random() * 0.4))
    c.q.setFromEuler(new THREE.Euler(Math.random() * 3, Math.random() * 3, Math.random() * 3))
    c.axis.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize()
    c.spin = 0
    // entra pela boca: começa na frente da caçamba e desliza até o lugar
    c.p.copy(this.slots[slot])
    if (this.bucket) {
      _p.copy(this.slots[slot]).applyMatrix4(this.bucket.matrixWorld)
      _v.set((Math.random() - 0.5) * 0.4, 0.12 + Math.random() * 0.2, 0.42 + Math.random() * 0.2)
      this.bucket.localToWorld(_v)
      c.p.copy(_v)
      c.p.lerp(_p, 0.15)
    }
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
    // cada torrão representa ~3 dm³ de terra: o despejo sai em fio contínuo
    const n = THREE.MathUtils.clamp(Math.round(volume / 0.003), 1, 26)
    // volume do lote dividido por igual: o despejo fecha a conta exata
    const per = volume / n
    const rr = Math.cbrt((3 * per) / (4 * Math.PI))
    for (let i = 0; i < n; i++) {
      if (this.held <= 0) break
      this.dropTop(0)
      const c = this.lastDetached
      if (!c) continue
      c.vol = per * 0.85
      c.r = Math.max(0.045, Math.min(0.13, rr))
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
      c.vol = 0.0018 + Math.random() * 0.002
      c.r = 0.05 + Math.random() * 0.04
      c.s.set(c.r, c.r * 0.8, c.r)
      c.q.setFromEuler(new THREE.Euler(Math.random() * 3, Math.random() * 3, Math.random() * 3))
      c.p.copy(at)
      c.v.set(Math.random() - 0.5, 0.3 + Math.random(), Math.random() - 0.5).multiplyScalar(power)
      c.spin = (Math.random() - 0.5) * 10
      c.axis.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize()
    }
  }

  // ------------------------------------------------------- campo da leira
  /**
   * Memória de empilhamento em células de 0,4 m. Cada torrão que assenta
   * levanta a célula; o campo é relaxado com **ângulo de repouso** (~40°),
   * então a leira abre em talude em vez de fazer torre.
   */
  private field = new Map<number, number>()
  private readonly fCell = 0.4
  private fKey(i: number, j: number) {
    return (i + 4096) * 8192 + (j + 4096)
  }
  private fCellOf(x: number, z: number): [number, number] {
    return [Math.floor(x / this.fCell), Math.floor(z / this.fCell)]
  }
  private fieldAt(x: number, z: number) {
    const [i, j] = this.fCellOf(x, z)
    return this.field.get(this.fKey(i, j)) ?? 0
  }
  private raiseField(x: number, z: number, vol: number) {
    const [i, j] = this.fCellOf(x, z)
    const k = this.fKey(i, j)
    const area = this.fCell * this.fCell
    this.field.set(k, (this.field.get(k) ?? 0) + vol / area)
  }
  private fieldTimer = 0
  /** relaxa a leira para o ângulo de repouso (empurra terra para o vizinho baixo) */
  private relaxField(dt: number) {
    this.fieldTimer += dt
    if (this.fieldTimer < 0.1) return
    this.fieldTimer = 0
    const slope = this.fCell * 0.9
    for (let pass = 0; pass < 3; pass++) {
      const moves: Array<[number, number, number]> = []
      for (const [k, h] of this.field) {
        const i = Math.floor(k / 8192) - 4096
        const j = (k % 8192) - 4096
        // escoa para o vizinho MAIS BAIXO: escolher o mais alto fazia dois
        // picos trocarem terra entre si e o monte nunca abria (ficava um espeto)
        let minN = 1e9
        let nk = 0
        for (const [di, dj] of NEIGH) {
          const cand = this.fKey(i + di, j + dj)
          const nh = this.field.get(cand) ?? 0
          if (nh < minN) {
            minN = nh
            nk = cand
          }
        }
        const drop = h - minN - slope
        if (drop > 0.0005 && nk) moves.push([k, drop * 0.45, nk])
      }
      for (const [k, dv, nk] of moves) {
        this.field.set(k, (this.field.get(k) ?? 0) - dv)
        this.field.set(nk, (this.field.get(nk) ?? 0) + dv)
      }
    }
  }

  /** altura em que o torrão pousa: solo + leira acumulada */
  private support(p: THREE.Vector3, r: number): number {
    return this.terrain.heightAt(p.x, p.z) + this.fieldAt(p.x, p.z) + r * 0.35
  }

  /** empurrão lateral para o torrão rolar para fora do monte (não empilhar) */
  private rollOff(c: Clod) {
    let bestD = 1e9
    let bx = 0
    let bz = 0
    for (let i = 0; i < this.clods.length; i++) {
      const s = this.clods[i]
      if (!s.on || s.held || !s.settled || s === c) continue
      const dx = c.p.x - s.p.x
      const dz = c.p.z - s.p.z
      const d = dx * dx + dz * dz
      if (d < bestD) {
        bestD = d
        bx = dx
        bz = dz
      }
    }
    const d = Math.sqrt(bestD)
    if (d < 0.001 || d > 1.2) return
    c.v.x += (bx / d) * 1.1
    c.v.z += (bz / d) * 1.1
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

  /**
   * Esteira/pneu passou por cima: a terra solta **junta** (compacta).
   * Torrões assentados dentro do raio somem na hora e o volume vai para o
   * terreno — é o "só se junta depois que a máquina passa".
   */
  compactAt(x: number, z: number, r: number) {
    const r2 = r * r
    let vol = 0
    for (const c of this.clods) {
      if (!c.on || c.held || !c.settled) continue
      const dx = c.p.x - x
      const dz = c.p.z - z
      if (dx * dx + dz * dz > r2) continue
      vol += c.vol
      c.on = false
      this.settledCount = Math.max(0, this.settledCount - 1)
    }
    if (vol > 0) {
      this.terrain.addMaterial(x, z, Math.max(1.1, r * 1.3), vol * 0.85)
      // baixa o campo da leira nesse ponto (a terra virou chão)
      const [i, j] = this.fCellOf(x, z)
      const k = this.fKey(i, j)
      const cur = this.field.get(k) ?? 0
      if (cur > 0) this.field.set(k, Math.max(0, cur - vol / (this.fCell * this.fCell)))
    }
  }

  private settledCount = 0

  reset() {
    for (const c of this.clods) {
      c.on = false
      c.held = false
      c.settled = false
      c.slot = -1
      c.life = 0
    }
    this.slotUsed.fill(false)
    this.field.clear()
    this.held = 0
    for (let i = 0; i < this.cap; i++) {
      _m.compose(_p.set(0, 0, 0), _q.identity(), _sc.set(0, 0, 0))
      this.mesh.setMatrixAt(i, _m)
    }
    this.mesh.instanceMatrix.needsUpdate = true
  }

  // ------------------------------------------------------------------ física
  update(dt: number) {
    this.relaxField(dt)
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
        const h = this.support(c.p, c.r) + c.r * 0.5
        if (c.p.y < h) {
          c.p.y = h
          if (c.v.y < 0) c.v.y *= -0.24
          c.v.x *= 0.52
          c.v.z *= 0.52
          c.spin *= 0.62
          const onHeap = c.p.y > this.terrain.heightAt(c.p.x, c.p.z) + c.r * 0.9
          if (onHeap) this.rollOff(c)
          if (Math.abs(c.v.y) < 0.55 && c.v.lengthSq() < 0.5) {
            c.rest += step
            if (c.rest > 0.16) {
              c.settled = true
              c.life = 0
              this.settledCount++
              c.q.setFromEuler(
                new THREE.Euler((Math.random() - 0.5) * 0.5, Math.random() * 3, (Math.random() - 0.5) * 0.5),
              )
              c.p.y -= c.r * 0.22
              // a leira é o próprio campo: NÃO joga o volume em addMaterial agora
              // (raio menor que a célula do terreno criava um espeto de 3 m)
              this.raiseField(c.p.x, c.p.z, c.vol * 1.25)
            }
          }
        }
        if (c.p.y < -6) c.on = false
      } else {
        // assentado: FICA no monte (é a leira). Só é reciclado quando a
        // reserva acaba — aí o torrão mais antigo vira terreno e sai de cena.
        c.life += step
        if (c.life > 55) c.on = false
        const h = this.support(c.p, c.r)
        if (c.p.y < h + c.r * 0.3) c.p.y = h + c.r * 0.3
      }

      const fade = c.settled && c.life > 53 ? Math.max(0, 1 - (c.life - 53) / 2) : 1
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

const NEIGH: Array<[number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
]
