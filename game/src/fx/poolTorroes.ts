import * as THREE from 'three'
import type { Terrain } from '../world/terrain'
import { Fisica, RAPIER } from './fisica'

/**
 * Torrões no Rapier com **pool e ativação por proximidade**.
 *
 * A medição mandou o desenho: 4.000 corpos ACORDADOS custam ~34 ms por quadro,
 * 1.000 custam ~9 ms — não cabe em 30 fps no celular. Mas corpo dormindo custa
 * quase nada. Então: o mundo tem milhares de torrões, e só os que estão perto
 * da máquina que está trabalhando ficam acordados. Longe dela, dormem.
 *
 * Visual: um `InstancedMesh` para todos, sincronizado só com quem está
 * acordado (quem dorme não se moveu).
 */
export type OpcoesPool = {
  total?: number
  /** raio (m) em volta da máquina onde os torrões ficam acordados */
  raioAtivo?: number
  /** raio (m) da área semeada */
  raioArea?: number
  centro?: THREE.Vector3
  raioTorrao?: number
}

type Torrao = {
  corpo: RAPIER.RigidBody
  raio: number
  ativo: boolean
}

export class PoolTorroes {
  private itens: Torrao[] = []
  private malha: THREE.InstancedMesh
  private grupo = new THREE.Group()
  private ultimoAlvo = new THREE.Vector3(Infinity, 0, 0)
  /** ms do último `update` */
  ultimoCusto = 0
  /** ms gastos criando o pool */
  custoCriacao = 0

  constructor(
    private readonly fisica: Fisica,
    private readonly terrain: Terrain,
    cena: THREE.Object3D,
    private readonly opts: OpcoesPool = {},
  ) {
    const total = opts.total ?? 1200
    const geo = new THREE.IcosahedronGeometry(1, 1)
    const pos = geo.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < pos.count; i++) {
      const s = 0.8 + ((i * 37) % 23) / 90
      pos.setXYZ(i, pos.getX(i) * s, pos.getY(i) * s * 0.85, pos.getZ(i) * s)
    }
    geo.computeVertexNormals()
    this.malha = new THREE.InstancedMesh(
      geo,
      new THREE.MeshLambertMaterial({ color: 0x6f5a3c, flatShading: true }),
      total,
    )
    this.malha.frustumCulled = false
    this.malha.count = 0
    this.grupo.name = 'pool_torroes'
    this.grupo.add(this.malha)
    cena.add(this.grupo)
  }

  /** cria os corpos (todos dormindo) e a malha; chamar uma vez */
  popular() {
    const t0 = performance.now()
    const total = this.opts.total ?? 1200
    const area = this.opts.raioArea ?? 40
    const centro = this.opts.centro ?? new THREE.Vector3()
    const r0 = this.opts.raioTorrao ?? 0.09
    const base = new Float32Array(this.malha.geometry.attributes.position.array as Float32Array)
    // um hull só para todos: o Rapier guarda a forma compartilhada por valor,
    // e o custo de memória de 1 hull por corpo é o que inviabiliza o pool
    const pts = new Float32Array(base.length)
    for (let k = 0; k < base.length; k++) pts[k] = base[k] * r0
    for (let i = 0; i < total; i++) {
      const a = Math.random() * Math.PI * 2
      const d = Math.sqrt(Math.random()) * area
      const x = centro.x + Math.cos(a) * d
      const z = centro.z + Math.sin(a) * d
      const y = this.terrain.heightAt(x, z) + r0 + Math.random() * 0.3
      const corpo = this.fisica.corpoConvexo(pts, { x, y, z }, {
        atrito: 1.4,
        restituicao: 0.05,
        densidade: 1650,
        linearDamping: 0.2,
        angularDamping: 0.6,
      })
      if (!corpo) continue
      corpo.sleep()
      this.itens.push({ corpo, raio: r0, ativo: false })
    }
    this.malha.count = this.itens.length
    this.escreverTodos()
    this.custoCriacao = performance.now() - t0
    return this.itens.length
  }

  get total() {
    return this.itens.length
  }

  get acordados() {
    let n = 0
    for (const it of this.itens) if (it.ativo) n++
    return n
  }

  /**
   * Ativa quem está dentro do raio da máquina, dorme quem saiu. A troca só
   * acontece quando a máquina andou — varrer 1.200 torrões por quadro é
   * barato, mas não precisa acontecer 60× por segundo parado.
   */
  update(dt: number, alvo: THREE.Vector3) {
    const t0 = performance.now()
    const raio = this.opts.raioAtivo ?? 14
    const mudou = alvo.distanceToSquared(this.ultimoAlvo) > 1.5 * 1.5
    if (mudou) {
      this.ultimoAlvo.copy(alvo)
      const r2 = raio * raio
      for (const it of this.itens) {
        const t = it.corpo.translation()
        const dx = t.x - alvo.x
        const dz = t.z - alvo.z
        const dentro = dx * dx + dz * dz < r2
        if (dentro && !it.ativo) {
          it.ativo = true
          it.corpo.wakeUp()
        } else if (!dentro && it.ativo) {
          it.ativo = false
          it.corpo.sleep()
        }
      }
    }
    this.fisica.update(dt)
    // apoio só em quem acordou: quem dorme está parado no chão
    for (const it of this.itens) {
      if (!it.ativo) continue
      const b = it.corpo
      const t = b.translation()
      const h = this.terrain.heightAt(t.x, t.z) + it.raio * 0.85
      if (t.y > h) continue
      const v = b.linvel()
      const parado = Math.abs(v.y) < 0.35 && Math.hypot(v.x, v.z) < 0.2
      if (t.y < h - 0.004) b.setTranslation({ x: t.x, y: h, z: t.z }, !parado)
      b.setLinvel({ x: v.x * 0.85, y: 0, z: v.z * 0.85 }, !parado)
    }
    this.escreverAcordados()
    this.ultimoCusto = performance.now() - t0
  }

  private escreverTodos() {
    const m = new THREE.Matrix4()
    const p = new THREE.Vector3()
    const q = new THREE.Quaternion()
    const s = new THREE.Vector3()
    this.itens.forEach((it, i) => {
      const t = it.corpo.translation()
      const r = it.corpo.rotation()
      p.set(t.x, t.y, t.z)
      q.set(r.x, r.y, r.z, r.w)
      s.setScalar(it.raio)
      m.compose(p, q, s)
      this.malha.setMatrixAt(i, m)
    })
    this.malha.instanceMatrix.needsUpdate = true
  }

  private escreverAcordados() {
    const m = new THREE.Matrix4()
    const p = new THREE.Vector3()
    const q = new THREE.Quaternion()
    const s = new THREE.Vector3()
    let mexeu = false
    this.itens.forEach((it, i) => {
      if (!it.ativo) return
      const t = it.corpo.translation()
      const r = it.corpo.rotation()
      p.set(t.x, t.y, t.z)
      q.set(r.x, r.y, r.z, r.w)
      s.setScalar(it.raio)
      m.compose(p, q, s)
      this.malha.setMatrixAt(i, m)
      mexeu = true
    })
    if (mexeu) this.malha.instanceMatrix.needsUpdate = true
  }
}
