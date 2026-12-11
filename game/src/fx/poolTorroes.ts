import * as THREE from 'three'
import type { Terrain } from '../world/terrain'
import { Fisica, RAPIER, hullDeObjeto } from './fisica'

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
  /** atrito herdado da mistura de solo do lugar (para rastro e som) */
  mu: number
}

export class PoolTorroes {
  private itens: Torrao[] = []
  private malha: THREE.InstancedMesh
  private grupo = new THREE.Group()
  private ultimoAlvo = new THREE.Vector3(Infinity, 0, 0)
  /** ferramenta (caçamba) como corpo cinemático + caixa de captura local */
  private ferramenta: {
    corpo: RAPIER.RigidBody
    obj: THREE.Object3D
    caixa: THREE.Vector3
    inv: THREE.Matrix4
    qua: THREE.Quaternion
    pos: THREE.Vector3
  } | null = null
  /** torrões presos na ferramenta (offset local dentro dela) */
  private seguros: { it: Torrao; local: THREE.Vector3 }[] = []
  /** ms por quadro da ferramenta (diagnóstico) */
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
      // mistura de camadas: o torrão nasce da terra em volta dele, não só do
      // ponto exato — quem é arrancado na divisa barro/areia é mistura, e a
      // física dele é a média ponderada (barro agarra, areia escorrega).
      const m = this.misturaDeSolo(x, z)
      const corpo = this.fisica.corpoConvexo(pts, { x, y, z }, {
        atrito: m.mu,
        restituicao: m.restituicao,
        densidade: m.densidade,
        linearDamping: 0.2,
        angularDamping: 0.6,
      })
      if (!corpo) continue
      corpo.sleep()
      this.itens.push({ corpo, raio: r0, ativo: false, mu: m.mu })
    }
    this.malha.count = this.itens.length
    this.escreverTodos()
    this.custoCriacao = performance.now() - t0
    return this.itens.length
  }

  /** prende a caçamba no mundo físico e liga a captura de torrão */
  registraFerramenta(obj: THREE.Object3D, caixa = new THREE.Vector3(0.55, 0.42, 0.5)): boolean {
    const pts = hullDeObjeto(obj)
    if (!pts) return false
    const corpo = this.fisica.corpoCinemático({ x: 0, y: 0, z: 0 })
    if (!this.fisica.pecaConvexa(corpo, pts, { atrito: 1.4, restituicao: 0.02 })) return false
    this.ferramenta = {
      corpo,
      obj,
      caixa,
      inv: new THREE.Matrix4(),
      qua: new THREE.Quaternion(),
      pos: new THREE.Vector3(),
    }
    return true
  }

  /** quantos torrões estão presos na ferramenta */
  get segurando() {
    return this.seguros.length
  }

  /** volume (m³) preso na ferramenta */
  get volumePreso() {
    let v = 0
    for (const sg of this.seguros) v += (4 / 3) * Math.PI * Math.pow(sg.it.raio, 3)
    return v
  }

  /**
   * Enche a ferramenta por VOLUME, não por "quantos couberam na caixa".
   * `pedido` é o volume que a máquina acabou de arrancar do terreno (m³);
   * para no teto da caçamba (`capacidade`) — o mesmo `CAPACITY_M3` do
   * `excavator.ts`. Devolve o volume realmente preso.
   *
   * Isto é o elo com o `granular.ts`: o monte continua sendo dele, mas o que a
   * pá arranca vira torrão físico aqui, e o que não cabe fica para trás.
   */
  enchePorVolume(pedido: number, capacidade = 2.2): number {
    const f = this.ferramenta
    if (!f || pedido <= 0) return 0
    const alvo = Math.min(pedido, capacidade)
    const vol = (r: number) => (4 / 3) * Math.PI * r * r * r
    // ordena por distância à ferramenta: pega o que está mais à mão
    const livres = this.itens
      .filter((it) => it.ativo && !this.seguros.some((s) => s.it === it))
      .map((it) => {
        const t = it.corpo.translation()
        const d = Math.hypot(t.x - f.pos.x, t.y - f.pos.y, t.z - f.pos.z)
        return { it, d }
      })
      .sort((a, b) => a.d - b.d)
    for (const { it } of livres) {
      if (this.volumePreso + vol(it.raio) > alvo) break
      const t = it.corpo.translation()
      const local = new THREE.Vector3(t.x, t.y, t.z).applyMatrix4(f.inv)
      // espalha dentro da caixa para não empilhar tudo no mesmo ponto
      local.x = THREE.MathUtils.clamp(local.x, -f.caixa.x * 0.8, f.caixa.x * 0.8)
      local.z = THREE.MathUtils.clamp(local.z, -f.caixa.z * 0.8, f.caixa.z * 0.8)
      it.corpo.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, false)
      this.seguros.push({ it, local })
    }
    return this.volumePreso
  }

  /** solta tudo (despejo): volta a ser corpo dinâmico com a velocidade da máquina */
  liberaTudo() {
    for (const sg of this.seguros) {
      const b = sg.it.corpo
      b.setBodyType(RAPIER.RigidBodyType.Dynamic, true)
      b.setLinvel({ x: 0, y: -0.5, z: 0 }, true)
      b.setAngvel({ x: 0, y: 0, z: 0 }, true)
    }
    this.seguros = []
  }

  /**
   * Mistura de solo numa posição: amostra o centro e quatro vizinhos a 0,6 m e
   * pondera `mu`, restituição e densidade. A umidade da célula corrige o
   * atrito (molhado agarra mais), como já acontece no `granular.ts`.
   */
  misturaDeSolo(x: number, z: number) {
    const solo = this.terrain.solo
    const amostras: [number, number][] = [
      [0, 0],
      [0.6, 0],
      [-0.6, 0],
      [0, 0.6],
      [0, -0.6],
    ]
    let mu = 0
    let rest = 0
    let dens = 0
    let pesoTotal = 0
    for (let i = 0; i < amostras.length; i++) {
      const [ox, oz] = amostras[i]
      const peso = i === 0 ? 2 : 1 // o centro manda mais
      const { def, umidade } = solo.defAt(x + ox, z + oz)
      mu += peso * def.mu * (1 + 0.45 * umidade)
      rest += peso * def.restituicao * (1 - 0.5 * umidade)
      dens += peso * (def.densidade ?? 1600)
      pesoTotal += peso
    }
    return { mu: mu / pesoTotal, restituicao: rest / pesoTotal, densidade: dens / pesoTotal }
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
    this.captura(dt)
    this.escreverAcordados()
    this.ultimoCusto = performance.now() - t0
  }

  /**
   * Captura por contato: torrão dentro da caixa da ferramenta fica preso a ela
   * (corpo cinemático, anda junto). Quando a caçamba emborca (eixo "para cima"
   * dela aponta para baixo), tudo é solto — é o DESPEJAR.
   */
  private captura(dt: number) {
    const f = this.ferramenta
    if (!f) return
    f.obj.updateWorldMatrix(true, false)
    f.obj.matrixWorld.decompose(f.pos, f.qua, new THREE.Vector3())
    f.corpo.setNextKinematicTranslation({ x: f.pos.x, y: f.pos.y, z: f.pos.z })
    f.corpo.setNextKinematicRotation({ x: f.qua.x, y: f.qua.y, z: f.qua.z, w: f.qua.w })
    f.inv.copy(f.obj.matrixWorld).invert()

    // emborcou? solta
    const cima = new THREE.Vector3(0, 1, 0).applyQuaternion(f.qua)
    if (this.seguros.length > 0 && cima.y < 0.15) {
      this.liberaTudo()
      return
    }

    const local = new THREE.Vector3()
    // presos: seguem a ferramenta
    for (const sg of this.seguros) {
      local.copy(sg.local).applyMatrix4(f.obj.matrixWorld)
      sg.it.corpo.setNextKinematicTranslation({ x: local.x, y: local.y, z: local.z })
      sg.it.corpo.setNextKinematicRotation({ x: f.qua.x, y: f.qua.y, z: f.qua.z, w: f.qua.w })
    }
    // livres que entraram na caixa: prende
    for (const it of this.itens) {
      if (!it.ativo) continue
      if (this.seguros.some((s) => s.it === it)) continue
      const t = it.corpo.translation()
      local.set(t.x, t.y, t.z).applyMatrix4(f.inv)
      if (
        Math.abs(local.x) < f.caixa.x &&
        Math.abs(local.y) < f.caixa.y &&
        Math.abs(local.z) < f.caixa.z
      ) {
        it.corpo.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, false)
        this.seguros.push({ it, local: local.clone() })
      }
    }
    void dt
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
