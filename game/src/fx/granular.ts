import * as THREE from 'three'
import type { Terrain } from '../world/terrain'
import { SOLOS } from '../world/solo'

/**
 * Terra granular de verdade: **cada torrão é um corpo independente** com
 * posição, velocidade, rotação própria e colisão contra o terreno e contra os
 * outros torrões.
 *
 * - Contato torrão↔torrão com restituição baixa e atrito de Coulomb: o monte
 *   abre em talude sozinho, sem "campo de altura" artificial.
 * - Contato com o terreno pelo campo de altura, com normal estimada: a terra
 *   rola, desliza e para na inclinação em que a gravidade vence o atrito.
 * - Cada torrão dorme quando para (sleep) e acorda quando é tocado.
 * - Só **compacta** quando a esteira/pneu passa por cima (ou a pá varre):
 *   aí a terra é espremida, esparramada e, depois de algumas passadas, vira
 *   chão de verdade (volume somado ao terreno).
 * - Tudo em um único InstancedMesh (1 draw call), com pool fixo.
 */

const GRAV = 13
const DENSITY = 1600 // kg/m³ — massa por volume de cada torrão
const _m = new THREE.Matrix4()
const _m2 = new THREE.Matrix4()
const _p = new THREE.Vector3()
const _q = new THREE.Quaternion()
const _sc = new THREE.Vector3()
const _v = new THREE.Vector3()
const _n = new THREE.Vector3()
const _t = new THREE.Vector3()
const _cor = new THREE.Color()

const SOIL = [0x7d4a32, 0x86513a, 0x74432c, 0x8f5a3f, 0x6e4029, 0x8a563c, 0x7a4530, 0x94603f]

/**
 * Desenhos de torrão. Um só formato para todos (mesmo esticado por instância)
 * fazia a terra parecer um monte de pedrinhas iguais. São cinco sólidos
 * diferentes, cada um deformado com um "chiado" próprio, e cada torrão nasce
 * com um deles.
 */
const VARIANTES = 5

function torrao(i: number): THREE.BufferGeometry {
  const base =
    i === 0
      ? new THREE.IcosahedronGeometry(1, 1)
      : i === 1
        ? new THREE.DodecahedronGeometry(1, 0)
        : i === 2
          ? new THREE.OctahedronGeometry(1, 1)
          : i === 3
            ? new THREE.BoxGeometry(1.55, 1, 1.25, 2, 1, 2)
            : new THREE.TetrahedronGeometry(1.25, 1)
  return lumpy(base, [0.5, 0.62, 0.46, 0.42, 0.58][i] ?? 0.5)
}

type Clod = {
  idx: number
  /** qual dos cinco formatos ele usa (e em que vaga daquele InstancedMesh) */
  mv: number
  sv: number
  /** tipo de solo de onde ele nasceu (0..4) */
  tipo: number
  /** quique dele no chão (vem do tipo) */
  rest: number
  on: boolean
  held: boolean
  slot: number
  p: THREE.Vector3
  v: THREE.Vector3
  q: THREE.Quaternion
  w: THREE.Vector3
  s: THREE.Vector3
  r: number
  vol: number
  invMass: number
  life: number
  sleepT: number
  sleeping: boolean
  grounded: boolean
  squeeze: number
  pack: number
  /** atrito próprio: torrão argiloso agarra mais que torrão arenoso */
  mu: number
  merged: boolean
}

export interface Pocket {
  c: THREE.Vector3
  r: THREE.Vector3
  /** normal da boca apontando para FORA da caçamba (frame do pino) */
  n?: THREE.Vector3
  /** um ponto no plano da boca (frame do pino) */
  o?: THREE.Vector3
}

export class GranularLoad {
  readonly group = new THREE.Group()
  /** um InstancedMesh por família de formato de torrão (5 desenhos diferentes) */
  private meshes: THREE.InstancedMesh[] = []
  private capPorVariante = 0
  private clods: Clod[] = []
  private slots: THREE.Vector3[] = []
  private slotUsed: boolean[] = []
  private held = 0
  /** volume que saiu da caçamba pela boca (a máquina desconta) */
  escaped = 0
  private bucket: THREE.Object3D | null = null
  private pocket: Pocket = { c: new THREE.Vector3(), r: new THREE.Vector3(1, 1, 1) }
  private perBucket = 96
  private mobile = false
  /** raio de cada torrão: o que cabe de verdade no volume da caçamba */
  private clodR = 0.07
  private cap = 200
  private lastDetached: Clod | null = null
  /** aceleração da caçamba (m/s², mundo) — a terra dentro dela sente a inércia */
  private bucketAcc = new THREE.Vector3()
  private prevBucketPos = new THREE.Vector3()
  private prevBucketVel = new THREE.Vector3()
  private temAnterior = false

  // malha de vizinhança (hash uniforme) reutilizada a cada passo
  private grid = new Map<number, number[]>()
  private gridPool: number[][] = []
  private readonly cell = 0.24

  // volume que já compactou e vai virar terreno (agrupado para não virar espeto)
  private mergePending = new Map<number, { x: number; z: number; vol: number }>()
  private mergeTimer = 0

  constructor(
    parent: THREE.Object3D,
    private terrain: Terrain,
    opts: { cap?: number; perBucket?: number; mobile?: boolean } = {},
  ) {
    this.cap = opts.cap ?? (opts.mobile ? 760 : 1500)
    this.perBucket = opts.perBucket ?? (opts.mobile ? 120 : 190)
    this.mobile = !!opts.mobile

    // torrões: cinco formatos irregulares, cada um com o seu InstancedMesh
    // (5 draw calls no total, em vez de 1 — e a terra para de parecer
    // repetida)
    this.capPorVariante = Math.ceil(this.cap / VARIANTES)
    const mat = new THREE.MeshLambertMaterial({ flatShading: true })
    for (let v = 0; v < VARIANTES; v++) {
      const mesh = new THREE.InstancedMesh(torrao(v), mat, this.capPorVariante)
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      mesh.castShadow = true
      mesh.receiveShadow = true
      mesh.frustumCulled = false
      mesh.count = this.capPorVariante
      mesh.name = `torroes_${v}`
      this.group.add(mesh)
      this.meshes.push(mesh)
      for (let k = 0; k < this.capPorVariante; k++) {
        _m.compose(_p.set(0, 0, 0), _q.identity(), _sc.set(0, 0, 0))
        mesh.setMatrixAt(k, _m)
        mesh.setColorAt(k, new THREE.Color(SOIL[k % SOIL.length]))
      }
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }

    for (let i = 0; i < this.cap; i++) {
      const c: Clod = {
        idx: i,
        mv: i % VARIANTES,
        sv: Math.floor(i / VARIANTES),
        tipo: 0,
        rest: 0.1,
        on: false,
        held: false,
        slot: -1,
        p: new THREE.Vector3(),
        v: new THREE.Vector3(),
        q: new THREE.Quaternion(),
        w: new THREE.Vector3(),
        s: new THREE.Vector3(1, 1, 1),
        r: 0.1,
        vol: 0.003,
        invMass: 1,
        life: 0,
        sleepT: 0,
        sleeping: false,
        grounded: false,
        squeeze: 0,
        pack: 0,
        mu: 1.15,
        merged: false,
      }
      this.clods.push(c)
    }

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

  /**
   * Tamanho do grão e quantos cabem na caçamba, a partir do volume do leito.
   * Terra fina: ~2000 grãos por m³ (raio ≈ 4 cm), que é o que dá a leitura de
   * terra solta em vez de pedra.
   */
  private buildSlots() {
    this.slots.length = 0
    this.slotUsed.length = 0
    const { r } = this.pocket
    const ell = (4 / 3) * Math.PI * Math.abs(r.x * r.y * r.z)
    const dens = this.mobile ? 760 : 1150
    this.perBucket = THREE.MathUtils.clamp(Math.round(ell * dens), 110, 640)
    this.clodR = Math.cbrt((3 * 0.62 * ell) / (4 * Math.PI * this.perBucket))
    this.perBucket = Math.min(this.perBucket, this.clods.length)
  }

  /** fração 0..1 de caçamba cheia (chamado pela máquina) */
  setFill(frac: number, owner: THREE.Object3D) {
    if (this.bucket !== owner) return
    const want = Math.round(THREE.MathUtils.clamp(frac, 0, 1) * this.perBucket)
    // com a boca virada para baixo a caçamba está despejando: não captura
    if (want > this.held && this.mouthDown(owner) > 0.35) return
    if (want > this.held) {
      for (let i = this.held; i < want; i++) this.holdNext()
    } else if (want < this.held) {
      for (let i = this.held; i > want; i--) this.dropTop(0.6)
    }
    this.held = Math.min(want, this.perBucket)
  }

  /** 0 = boca para cima, 1 = boca virada para baixo */
  private mouthDown(owner: THREE.Object3D): number {
    const n = this.pocket.n
    if (!n) return 0
    _v.copy(n).transformDirection(owner.matrixWorld)
    return Math.max(0, -_v.y)
  }

  /** centro da boca da caçamba em mundo (para capturar terra da pilha) */
  private pocketWorld(out: THREE.Vector3) {
    return out.copy(this.pocket.c).applyMatrix4(this.bucket!.matrixWorld)
  }

  private holdNext() {
    // o torrão que entra é o que estava na pilha ali perto da boca
    let c: Clod | null = null
    if (this.bucket) {
      const center = this.pocketWorld(_v)
      let best = 3.4
      for (const o of this.clods) {
        if (!o.on || o.held) continue
        const d = o.p.distanceTo(center)
        if (d < best) {
          best = d
          c = o
        }
      }
    }
    if (!c) c = this.take()
    if (!c) return

    c.v.set(0, 0, 0)
    c.w.set(0, 0, 0)
    c.slot = -1
    c.on = true
    c.held = true
    c.sleeping = false
    c.sleepT = 0
    c.life = 0
    c.squeeze = 0
    c.grounded = false
    // tamanho sai SEMPRE do volume real da caçamba (o tipo de solo só ajusta)
    c.r = this.clodR * (0.86 + Math.random() * 0.3)
    c.q.setFromEuler(new THREE.Euler(Math.random() * 3, Math.random() * 3, Math.random() * 3))
    // nasce no fundo do leito, espalhado
    const { c: pc, r } = this.pocket
    let lx = 0
    let ly = 0
    let lz = 0
    for (let t = 0; t < 12; t++) {
      lx = (Math.random() - 0.5) * 1.5
      ly = -0.25 - Math.random() * 0.75
      lz = (Math.random() - 0.5) * 1.5
      if (lx * lx + ly * ly + lz * lz < 1) break
    }
    _p.set(pc.x + lx * r.x * 0.85, pc.y + ly * r.y * 0.9, pc.z + lz * r.z * 0.85)
    c.p.copy(_p).applyMatrix4(this.bucket!.matrixWorld)
    this.aplicaSolo(c)
  }

  /**
   * Aplica o solo do lugar onde o torrão nasceu: tamanho, atrito, quique,
   * massa (densidade do tipo) e cor. É o que faz areia ser leve e clara,
   * barro pesado e escuro, cascalho grande e bicudo.
   */
  private aplicaSolo(c: Clod) {
    const { def, umidade } = this.terrain.solo.defAt(c.p.x, c.p.z)
    c.tipo = SOLOS.indexOf(def)
    // molhado pesa e agarra mais que seco
    c.mu = def.mu * (1 + 0.45 * umidade)
    c.rest = def.restituicao * (1 - 0.5 * umidade)
    c.r *= def.escala
    const dens = def.densidade * (1 + 0.08 * umidade)
    c.vol = (4 / 3) * Math.PI * c.r * c.r * c.r * 1.5
    c.invMass = 1 / (c.vol * dens)
    const achatado = 0.74 + 0.1 * def.coesao
    c.s.set(c.r * (0.96 + Math.random() * 0.2), c.r * achatado, c.r * (0.96 + Math.random() * 0.2))
    const mesh = this.meshes[c.mv]
    if (mesh?.instanceColor) {
      this.terrain.solo.cor(c.p.x, c.p.z, _cor)
      mesh.setColorAt(c.sv, _cor)
      mesh.instanceColor.needsUpdate = true
    }
  }

  /**
   * Aceleração da caçamba por diferença de posição (duas derivadas). É o que
   * faz a terra "ficar para trás" quando a máquina arranca, gira ou freia.
   */
  private medeAceleracao(dt: number) {
    const b = this.bucket
    if (!b) {
      this.temAnterior = false
      return
    }
    const passo = Math.max(1e-3, Math.min(dt, 0.1))
    _p.setFromMatrixPosition(b.matrixWorld)
    if (!this.temAnterior) {
      this.prevBucketPos.copy(_p)
      this.prevBucketVel.set(0, 0, 0)
      this.temAnterior = true
      return
    }
    _v.copy(_p).sub(this.prevBucketPos).divideScalar(passo)
    _t.copy(_v).sub(this.prevBucketVel).divideScalar(passo)
    // limite: número grande aqui é batida de matriz, não movimento real
    if (_t.lengthSq() > 900) _t.setLength(30)
    this.bucketAcc.lerp(_t, 0.5)
    this.prevBucketPos.copy(_p)
    this.prevBucketVel.copy(_v)
  }

  private dropTop(push: number) {
    // com a terra viva dentro da caçamba, "o de cima" é o que está mais perto
    // da boca — é ele que transborda primeiro
    let best: Clod | null = null
    let bestD = -Infinity
    const bucket = this.bucket
    if (bucket) {
      const n = this.pocket.n || _n.set(0, 1, 0)
      _m.copy(bucket.matrixWorld).invert()
      for (const c of this.clods) {
        if (!c.held) continue
        const l = _p.copy(c.p).applyMatrix4(_m)
        const d = l.x * n.x + l.y * n.y + l.z * n.z
        if (d > bestD) {
          bestD = d
          best = c
        }
      }
    }
    if (best) this.detach(best, push)
  }

  private detach(c: Clod, push: number) {
    if (c.slot >= 0) this.slotUsed[c.slot] = false
    c.slot = -1
    c.held = false
    c.sleeping = false
    c.sleepT = 0
    c.life = 0
    // volta a ter massa: preso na caçamba ele é cinemático (invMass 0), e sem
    // isso a terra despejada ficava "infinita" e atravessava as outras
    c.invMass = 1 / (c.vol * DENSITY)
    c.v.set(
      (c.v.x + (Math.random() - 0.5) * 0.9) * 0.5,
      push * (0.4 + Math.random() * 0.7),
      (c.v.z + (Math.random() - 0.5) * 0.9) * 0.5,
    )
    // herda no máximo um restinho do movimento da caçamba (senão a terra é
    // arremessada a 3 m do monte e a pilha vira uma camada espalhada)
    c.v.clampLength(0, 0.55)
    c.w.set((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8)
    this.lastDetached = c
  }

  /** despejo / derramamento: solta torrões na boca da caçamba */
  release(volume: number, at: THREE.Vector3, push: THREE.Vector3, owner: THREE.Object3D) {
    if (this.bucket !== owner) return
    // o torrão mantém o tamanho que tinha na caçamba (nada de inchar no despejo)
    const n = THREE.MathUtils.clamp(Math.round(volume / 0.0045), 1, 12)
    for (let i = 0; i < n; i++) {
      if (this.held <= 0) break
      this.dropTop(0)
      const c = this.lastDetached
      if (!c) continue
      this.scatterOut(c, at, 0.3, 0.16)
      c.v
        .copy(push)
        .multiplyScalar(0.18)
        .add(_v.set((Math.random() - 0.5) * 0.5, -0.2 - Math.random() * 0.4, (Math.random() - 0.5) * 0.5))
    }
    this.held = Math.max(0, this.held - Math.min(n, this.held))
  }

  /** acha um ponto livre perto de `at` para o torrão nascer (sem sobrepor outro) */
  private scatterOut(c: Clod, at: THREE.Vector3, spread: number, up: number) {
    for (let tries = 0; tries < 6; tries++) {
      _p.set(at.x + (Math.random() - 0.5) * spread, at.y + Math.random() * up, at.z + (Math.random() - 0.5) * spread)
      let free = true
      for (const o of this.clods) {
        if (o === c || !o.on) continue
        const dd = o.p.distanceToSquared(_p)
        if (dd < (o.r + c.r) * (o.r + c.r)) {
          free = false
          break
        }
      }
      if (free) break
    }
    c.p.copy(_p)
  }

  /** terra voando no dente da caçamba ao escavar */
  burst(at: THREE.Vector3, count = 4, power = 1.6) {
    for (let i = 0; i < count; i++) {
      const c = this.take()
      if (!c) break
      c.on = true
      c.held = false
      c.sleeping = false
      c.sleepT = 0
      c.life = 0
      c.squeeze = 0
      c.r = this.clodR * (0.86 + Math.random() * 0.3)
      c.q.setFromEuler(new THREE.Euler(Math.random() * 3, Math.random() * 3, Math.random() * 3))
      this.scatterOut(c, at, 0.34, 0.2)
      this.aplicaSolo(c)
      c.v.set(Math.random() - 0.5, 0.3 + Math.random(), Math.random() - 0.5).multiplyScalar(power)
      c.w.set((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12)
    }
  }

  /**
   * Esteira/pneu passou por cima. A terra **não desaparece**: é espremida e
   * esparramada. Depois de algumas passadas no mesmo ponto ela compacta de
   * vez e o volume passa para o terreno (vira chão firme).
   */
  compactAt(x: number, z: number, r: number) {
    const r2 = r * r
    for (const c of this.clods) {
      if (!c.on || c.held) continue
      const dx = c.p.x - x
      const dz = c.p.z - z
      const d2 = dx * dx + dz * dz
      if (d2 > r2) continue
      c.sleeping = false
      c.sleepT = 0
      c.grounded = false
      const d = Math.sqrt(d2) || 0.001
      // compacta devagar: precisa de mais de 1 s com a esteira em cima
      if (d < r * 0.85) c.pack = Math.min(1, c.pack + 0.12)
      // empurra para fora e para baixo: o monte abre sob a esteira
      const push = 0.22 + 0.3 * (1 - d / r)
      c.v.x += (dx / d) * push
      c.v.z += (dz / d) * push
      c.v.y -= push * 0.4
      c.v.clampLength(0, 2.4) // nunca catapulta: a esteira espreme, não arremessa
      c.squeeze++
    }
  }

  /** varredura da pá: empurra a terra para a frente e em baixo */
  pushAt(x: number, z: number, r: number, dx: number, dz: number, power = 1) {
    for (const c of this.clods) {
      if (!c.on || c.held) continue
      const ex = c.p.x - x
      const ez = c.p.z - z
      if (ex * ex + ez * ez > r * r) continue
      c.sleeping = false
      c.sleepT = 0
      c.v.x += dx * power
      c.v.z += dz * power
      c.v.y += 0.15 * power
    }
  }

  private take(): Clod | null {
    for (let i = 0; i < this.clods.length; i++) {
      const c = this.clods[i]
      if (!c.on) {
        c.on = true
        c.merged = false
        return c
      }
    }
    // sem vaga: recicla o mais antigo já parado
    let oldest: Clod | null = null
    let best = -1
    for (const c of this.clods) {
      if (!c.held && c.sleeping && c.life > best) {
        best = c.life
        oldest = c
      }
    }
    if (oldest) {
      oldest.life = 0
      oldest.sleeping = false
      return oldest
    }
    return null
  }

  reset() {
    for (const c of this.clods) {
      c.on = false
      c.held = false
      c.slot = -1
      c.life = 0
      c.sleeping = false
      c.squeeze = 0
    }
    this.slotUsed.fill(false)
    this.mergePending.clear()
    this.held = 0
    _m.compose(_p.set(0, 0, 0), _q.identity(), _sc.set(0, 0, 0))
    for (const mesh of this.meshes) {
      for (let k = 0; k < this.capPorVariante; k++) mesh.setMatrixAt(k, _m)
      mesh.instanceMatrix.needsUpdate = true
    }
  }

  // ------------------------------------------------------------------ física
  update(dt: number) {
    dt = Math.min(dt, 1 / 20)
    /**
     * Passo fixo de 1/180 s. Com 1/60 o torrão caía 5 cm por passo — metade do
     * próprio diâmetro — e atravessava o que estava embaixo (tunneling): por
     * isso a pilha virava uma camada só, com todo mundo enterrado no mesmo
     * nível. Em 180 Hz o deslocamento por passo é menor que o raio.
     */
    const H = 1 / 180
    this.acc += dt
    this.medeAceleracao(dt)
    this.hCache.clear()
    this.trackBucketStill()
    let n = 0
    if (this.bucket) this.bucket.updateMatrixWorld()
    while (this.acc >= H && n < 4) {
      this.step(H)
      this.acc -= H
      n++
    }
    if (n === 0) this.acc = Math.min(this.acc, H)
    this.flushMerged(dt)
    this.render()
  }

  private acc = 0
  private hCache = new Map<number, number>()
  private prevBucket = new Float32Array(16)
  private prevM = new THREE.Matrix4()
  private deltaM = new THREE.Matrix4()
  /** true quando a caçamba não se mexeu: a carga fica congelada */
  private bucketStill = false

  private trackBucketStill() {
    if (!this.bucket) return
    const m = this.bucket.matrixWorld
    const e = m.elements
    let d = 0
    for (let i = 0; i < 16; i++) d += Math.abs(e[i] - this.prevBucket[i])
    this.bucketStill = d < 0.0045
    // deslocamento da caçamba desde o último frame: a carga "congelada"
    // acompanha a caçamba sem simular nada
    _m2.copy(this.prevM).invert().premultiply(m)
    this.deltaM.copy(_m2)
    for (let i = 0; i < 16; i++) this.prevBucket[i] = e[i]
    this.prevM.copy(m)
  }

  /** altura do terreno quantizada em 0,25 m, com cache por frame */
  private gh(x: number, z: number): number {
    const qx = Math.round(x * 4)
    const qz = Math.round(z * 4)
    const key = (qx + 8192) * 16384 + (qz + 8192)
    let h = this.hCache.get(key)
    if (h === undefined) {
      h = this.terrain.heightAt(qx / 4, qz / 4)
      this.hCache.set(key, h)
    }
    return h
  }

  private step(h: number) {
    const cls = this.clods
    const bucket = this.bucket

    // 1) a terra de dentro da caçamba é DINÂMICA: cai, escorre e se ajeita
    //    sozinha (antes ela era cinemática num slot e ficava grudada).
    //    Com a caçamba praticamente parada, a carga só acompanha o movimento.
    if (this.bucketStill && bucket) {
      for (const c of cls) {
        if (!c.on || !c.held) continue
        c.p.applyMatrix4(this.deltaM)
      }
    }
    // 2) integra todo mundo (livre ou dentro da caçamba)
    const still = this.bucketStill
    for (const c of cls) {
      if (!c.on) continue
      if (c.held && still) continue
      c.life += h
      if (c.sleeping) continue
      c.grounded = false
      c.v.y -= GRAV * h
      // arrasto do ar/terra (torrão pequeno não voa longe)
      c.v.multiplyScalar(1 - Math.min(0.4, 0.9 * h))
      c.p.addScaledVector(c.v, h)
      const spin = c.w.length()
      if (spin > 0.001) {
        _q.setFromAxisAngle(_v.copy(c.w).divideScalar(spin), spin * h)
        c.q.premultiply(_q)
      }
      c.w.multiplyScalar(1 - Math.min(0.5, 1.1 * h))
      if (c.p.y < -40) c.on = false
    }

    // 3) contato com o terreno
    const terrain = this.terrain
    for (const c of cls) {
      if (!c.on || c.sleeping) continue
      const gh = this.gh(c.p.x, c.p.z)
      const pen = gh + c.r * 0.86 - c.p.y
      if (pen <= 0) continue
      this.groundNormal(c.p.x, c.p.z, _n)
      c.grounded = true
      c.p.y += pen
      const vn = c.v.dot(_n)
      if (vn < 0) {
        // quique baixinho e atrito forte: terra não pula
        _v.copy(_n).multiplyScalar(vn)
        c.v.sub(_v) // agora só tangencial
        c.v.addScaledVector(_n, -vn * c.rest)
        // atrito de Coulomb na superfície
        c.v.multiplyScalar(1 - Math.min(0.9, 3.4 * h))
        // rolagem: velocidade angular do deslizamento
        _t.copy(c.v).addScaledVector(_n, -c.v.dot(_n))
        c.w.crossVectors(_n, _t).divideScalar(Math.max(0.04, c.r))
      }
    }

    // 4) contato torrão↔torrão (hash uniforme), 3 iterações por passo
    this.buildGrid()
    for (let it = 0; it < 2; it++) this.solvePairs(h)

    // 4b) contenção: a caçamba é um recipiente de paredes planas — fundo,
    //     traseira e as duas laterais fechadas, boca aberta. A terra escorre
    //     pelas paredes, sente a inércia do braço e cai pela boca quando ela
    //     vira (ou quando o operador sacode)
    if (bucket) {
      const pk = this.pocket
      _m.copy(bucket.matrixWorld).invert()
      const n = pk.n
      const o = pk.o
      const mouthDown = this.mouthDown(bucket)
      const hx = pk.r.x
      const hy = pk.r.y
      const hz = pk.r.z
      const acel = this.bucketAcc.length()
      // sacudida: acima de 6 m/s² já derruba o que está na boca
      const sacode = Math.min(1, Math.max(0, (acel - 6) / 16))
      for (const c of cls) {
        if (!c.on || !c.held) continue
        if (this.bucketStill) continue
        // inércia primeiro: a terra é empurrada contra a parede oposta
        if (acel > 0.6) c.v.addScaledVector(this.bucketAcc, -h * 0.55)
        _p.copy(c.p).applyMatrix4(_m)
        // prende na caixa (paredes planas)
        let bx = _p.x
        let by = _p.y
        let bz = _p.z
        if (bx < pk.c.x - hx) bx = pk.c.x - hx
        else if (bx > pk.c.x + hx) bx = pk.c.x + hx
        if (by < pk.c.y - hy) by = pk.c.y - hy
        else if (by > pk.c.y + hy) by = pk.c.y + hy
        if (bz < pk.c.z - hz) bz = pk.c.z - hz
        else if (bz > pk.c.z + hz) bz = pk.c.z + hz
        // quem chegou na face da boca cai — mas só com a boca virada para
        // baixo (despejo) ou com tranco forte. Com a caçamba de pé, a terra
        // fica encostada na borda, como na máquina de verdade.
        let out = false
        if (n && o) {
          const d = (bx - o.x) * n.x + (by - o.y) * n.y + (bz - o.z) * n.z
          const naBoca = d > -0.08
          if (naBoca && (mouthDown > 0.25 || sacode > 0.45)) out = true
        }
        if (out) {
          // sai pela boca com a velocidade que já tinha (nada de teleporte)
          this.detach(c, 0.25 + sacode * 0.9)
          this.held = Math.max(0, this.held - 1)
          this.escaped += c.vol
          continue
        }
        // encostou em parede? devolve para dentro e mata a velocidade normal
        const bateu =
          bx !== _p.x || by !== _p.y || bz !== _p.z
        if (bateu) {
          _n.set(bx, by, bz)
          c.p.copy(_n).applyMatrix4(bucket.matrixWorld)
          // normal da parede atingida (a de maior desvio)
          _v.set(_p.x - bx, _p.y - by, _p.z - bz)
          if (_v.lengthSq() > 1e-8) {
            _v.normalize().transformDirection(bucket.matrixWorld)
            const vn = c.v.dot(_v)
            if (vn < 0) c.v.addScaledVector(_v, -vn * 1.15)
            c.v.multiplyScalar(0.985)
            c.w.multiplyScalar(0.92)
          }
        }
      }
    }

    // 5) sono: quem para de verdade dorme e não consome mais física
    for (const c of cls) {
      if (!c.on || c.held || c.sleeping) continue
      const slow = c.v.lengthSq() < 0.0045 && c.w.lengthSq() < 2.2
      if (slow && (c.grounded || c.p.y - this.gh(c.p.x, c.p.z) < c.r * 2.5)) {
        c.sleepT += h
        if (c.sleepT > 0.4) {
          c.sleeping = true
          c.v.set(0, 0, 0)
          c.w.set(0, 0, 0)
          // compactou o bastante sob a máquina: vira chão
          const above = c.p.y - this.gh(c.p.x, c.p.z)
          if (c.pack >= 1 && above < c.r * 1.5) this.queueMerge(c)
        }
      } else {
        c.sleepT = 0
      }
    }
  }

  private groundNormal(x: number, z: number, out: THREE.Vector3) {
    const d = 0.25
    const hx = this.gh(x + d, z) - this.gh(x - d, z)
    const hz = this.gh(x, z + d) - this.gh(x, z - d)
    return out.set(-hx / (2 * d), 1, -hz / (2 * d)).normalize()
  }

  private key(i: number, j: number) {
    return (i + 4096) * 8192 + (j + 4096)
  }

  private buildGrid() {
    for (const arr of this.gridPool) arr.length = 0
    this.grid.clear()
    let used = 0
    const cs = this.cell
    for (let i = 0; i < this.clods.length; i++) {
      const c = this.clods[i]
      if (!c.on) continue
      const kx = Math.floor(c.p.x / cs)
      const kz = Math.floor(c.p.z / cs)
      const k = this.key(kx, kz)
      let arr = this.grid.get(k)
      if (!arr) {
        arr = this.gridPool[used] ?? []
        used++
        arr.length = 0
        this.grid.set(k, arr)
      }
      arr.push(i)
    }
  }

  private solvePairs(h: number) {
    const cls = this.clods
    const cs = this.cell
    const HALF: Array<[number, number]> = [
      [0, 0],
      [1, 0],
      [-1, 1],
      [0, 1],
      [1, 1],
    ]
    for (const [k, cellArr] of this.grid) {
      const i = Math.floor(k / 8192) - 4096
      const j = (k % 8192) - 4096
      for (let oi = 0; oi < HALF.length; oi++) {
        const [di, dj] = HALF[oi]
        const other = oi === 0 ? cellArr : this.grid.get(this.key(i + di, j + dj))
        if (!other) continue
        for (let ai = 0; ai < cellArr.length; ai++) {
          const a = cls[cellArr[ai]]
          if (a.held && this.bucketStill) continue
          const startB = oi === 0 ? ai + 1 : 0
          for (let bi = startB; bi < other.length; bi++) {
            const b = cls[other[bi]]
            if (b === a) continue
            if (b.held && this.bucketStill) continue
            if (a.sleeping && (b.sleeping || b.held)) continue
            this.resolve(a, b, h)
          }
        }
      }
    }
  }

  private resolve(a: Clod, b: Clod, h: number) {
    const dx = b.p.x - a.p.x
    const dy = b.p.y - a.p.y
    const dz = b.p.z - a.p.z
    const minD = (a.r + b.r) * 0.92
    const d2 = dx * dx + dy * dy + dz * dz
    if (d2 >= minD * minD || d2 < 1e-9) return
    const d = Math.sqrt(d2)
    const nx = dx / d
    const ny = dy / d
    const nz = dz / d
    const overlap = minD - d

    // corpo dormindo age como estático: dá apoio sem deixar a pilha rastejar
    const ia = a.sleeping ? 0 : a.invMass
    const ib = b.sleeping ? 0 : b.invMass
    const isum = ia + ib
    if (isum <= 0) return

    // correção de posição (80% por passo evita "explosão")
    const corr = overlap * 0.42
    a.p.x -= nx * corr * (ia / isum)
    a.p.y -= ny * corr * (ia / isum)
    a.p.z -= nz * corr * (ia / isum)
    b.p.x += nx * corr * (ib / isum)
    b.p.y += ny * corr * (ib / isum)
    b.p.z += nz * corr * (ib / isum)

    // impulso normal
    const rvx = b.v.x - a.v.x
    const rvy = b.v.y - a.v.y
    const rvz = b.v.z - a.v.z
    let jn = 0
    const vn = rvx * nx + rvy * ny + rvz * nz
    if (vn < 0) {
      const e = 0.02
      jn = (-(1 + e) * vn) / isum
      a.v.x -= nx * jn * ia
      a.v.y -= ny * jn * ia
      a.v.z -= nz * jn * ia
      b.v.x += nx * jn * ib
      b.v.y += ny * jn * ib
      b.v.z += nz * jn * ib
      // acorda quem estava dormindo e levou tranco
      if (a.sleeping && vn < -0.25) {
        a.sleeping = false
        a.sleepT = 0
      }
      if (b.sleeping && vn < -0.25) {
        b.sleeping = false
        b.sleepT = 0
      }
    }

    // Atrito de Coulomb **sempre**, não só no impacto: num contato apoiado o
    // impulso normal do passo é ~zero, e sem essa parcela o monte escorria e
    // virava uma camada só em vez de empilhar.
    const tvx = rvx - nx * vn
    const tvy = rvy - ny * vn
    const tvz = rvz - nz * vn
    const tl = Math.hypot(tvx, tvy, tvz)
    if (tl > 1e-6) {
      const jnEff = Math.max(jn, isum * GRAV * h * 1.4)
      // atrito médio dos dois torrões, reduzido quando o chão está molhado
      const mu = ((a.mu + b.mu) * 0.5 * (1 - 0.38 * this.terrain.wetness))
      const jt = Math.min(tl / isum, mu * jnEff)
      const ux = (tvx / tl) * jt
      const uy = (tvy / tl) * jt
      const uz = (tvz / tl) * jt
      a.v.x += ux * ia
      a.v.y += uy * ia
      a.v.z += uz * ia
      b.v.x -= ux * ib
      b.v.y -= uy * ib
      b.v.z -= uz * ib
    }
    if (ny > 0.2 && !a.sleeping) a.grounded = true
    if (ny < -0.2 && !b.sleeping) b.grounded = true
  }

  /** compactado sob a máquina: sai da simulação e vira altura no terreno */
  private queueMerge(c: Clod) {
    if (c.merged) return
    c.merged = true
    c.on = false
    c.held = false
    const cellK = this.key(Math.floor(c.p.x / 1.5), Math.floor(c.p.z / 1.5))
    const slot = this.mergePending.get(cellK)
    if (slot) {
      slot.vol += c.vol
      slot.x = (slot.x + c.p.x) * 0.5
      slot.z = (slot.z + c.p.z) * 0.5
    } else {
      this.mergePending.set(cellK, { x: c.p.x, z: c.p.z, vol: c.vol })
    }
  }

  private flushMerged(dt: number) {
    this.mergeTimer += dt
    if (this.mergeTimer < 0.4) return
    this.mergeTimer = 0
    if (this.mergePending.size === 0) return
    for (const [, m] of this.mergePending) {
      // a terra compactada ocupa menos vazio: o volume depositado some ao chão
      this.terrain.addMaterial(m.x, m.z, 1.5, m.vol * 1.55)
    }
    this.mergePending.clear()
  }

  private render() {
    for (let i = 0; i < this.clods.length; i++) {
      const c = this.clods[i]
      if (!c.on) {
        _m.compose(_p.set(0, 0, 0), _q.identity(), _sc.set(0, 0, 0))
      } else if (!c.held && c.sleeping) {
        // deitado no chão: encosta no piso (meia altura) e não treme
        _m.compose(c.p, c.q, c.s)
      } else {
        _m.compose(c.p, c.q, c.s)
      }
      this.meshes[c.mv].setMatrixAt(c.sv, _m)
    }
    for (const mesh of this.meshes) mesh.instanceMatrix.needsUpdate = true
  }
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
