import * as THREE from 'three'
import RAPIER from '@dimforge/rapier3d-compat'

/**
 * Base da física de corpos rígidos (Rapier).
 *
 * O jogo tem hoje um solver próprio para a TERRA (`granular.ts`), afinado para
 * dormir, compactar e fundir torrões — isso continua. O Rapier entra no que o
 * solver próprio nunca vai fazer bem: colisão **exata** entre torrões,
 * veículos e objetos rígidos (pedras, toras), com `convex hull` gerado da
 * própria malha.
 *
 * Por que convex hull e não a malha crua: numa engine de corpos rígidos, a
 * malha só pode ser colisor ESTÁTICO. Veículo se move, então cada peça dele
 * vira um `ConvexPolyhedron` (ou um conjunto deles) — a silhueta que a terra
 * sente é a do desenho, com erro de milímetros nas quinas.
 *
 * Unidades: metros, segundos, quilos. Gravidade 13 m/s² (a mesma do solo, que é
 * estilizada de propósito: cai rápido e dá peso à simulação).
 */

export type OpcoesFisica = {
  /** gravidade (m/s², positiva para baixo) */
  gravidade?: number
  /** passo fixo pretendido; o mundo é avançado com acumulador */
  passo?: number
  /** iterações do solver: mais = pilhas mais estáveis, mais caro */
  iteracoes?: number
  /**
   * Perfil de qualidade. `alta` liga o que o Rapier tem de melhor: mais
   * iterações de atrito (a terra não escorrega como gelo), CCD nos torrões
   * rápidos (nada atravessa a caçamba) e passo menor.
   */
  qualidade?: 'leve' | 'media' | 'alta'
}

/** mundo Rapier com passo fixo e acumulador (independente do quadro) */
export class Fisica {
  private static carregado = false
  readonly mundo: RAPIER.World
  readonly passo: number
  readonly qualidade: 'leve' | 'media' | 'alta' = 'media'
  private acc = 0
  /** ms gastos no último `update()` (diagnóstico/HUD) */
  ultimoCusto = 0
  passosNoUltimoQuadro = 0

  /** carrega o WASM uma vez. Toda a API é async só na primeira chamada. */
  static async iniciar() {
    if (Fisica.carregado) return
    await RAPIER.init()
    Fisica.carregado = true
  }

  static get pronto() {
    return Fisica.carregado
  }

  constructor(opts: OpcoesFisica = {}) {
    if (!Fisica.carregado) throw new Error('Fisica.iniciar() precisa ser aguardado antes')
    const g = opts.gravidade ?? 13
    this.mundo = new RAPIER.World({ x: 0, y: -g, z: 0 })
    this.passo = opts.passo ?? 1 / 60
    // mais iterações = pilha de torrão menos "borrachuda"
    const q = opts.qualidade ?? 'media'
    this.mundo.numSolverIterations = opts.iteracoes ?? (q === 'alta' ? 10 : q === 'media' ? 6 : 4)
    if (q === 'alta') {
      // atrito extra: é o que impede a pilha de torrão de "escorregar" e o
      // monte de desabar sozinho
      const m = this.mundo as unknown as {
        numAdditionalFrictionIterations?: number
        numInternalPgsIterations?: number
      }
      m.numAdditionalFrictionIterations = 6
      m.numInternalPgsIterations = 2
      this.mundo.maxCcdSubsteps = 4
      this.passo = opts.passo ?? 1 / 90
      this.qualidade = 'alta'
    } else {
      this.qualidade = q
    }
  }

  /** avança o mundo com passo fixo; devolve quantos passos rodaram */
  update(dt: number): number {
    const t0 = performance.now()
    this.acc += Math.min(dt, 0.1)
    let n = 0
    while (this.acc >= this.passo && n < 4) {
      this.mundo.step()
      this.acc -= this.passo
      n++
    }
    this.passosNoUltimoQuadro = n
    this.ultimoCusto = performance.now() - t0
    return n
  }

  // ------------------------------------------------------------------ peças
  /** corpo dinâmico com colisor convexo a partir de pontos (malha do torrão) */
  corpoConvexo(
    pontos: Float32Array,
    pos: { x: number; y: number; z: number },
    opcoes: {
      raio?: number
      atrito?: number
      restituicao?: number
      densidade?: number
      quaterniao?: { x: number; y: number; z: number; w: number }
      linearDamping?: number
      angularDamping?: number
      /** detecção contínua: torrão lançado não atravessa a caçamba */
      ccd?: boolean
    } = {},
  ): RAPIER.RigidBody | null {
    const q = opcoes.quaterniao ?? { x: 0, y: 0, z: 0, w: 1 }
    const ccd = opcoes.ccd ?? this.qualidade === 'alta'
    const corpo = this.mundo.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(pos.x, pos.y, pos.z)
        .setRotation(q)
        .setLinearDamping(opcoes.linearDamping ?? 0.12)
        .setAngularDamping(opcoes.angularDamping ?? 0.35)
        .setCcdEnabled(ccd),
    )
    const desc = RAPIER.ColliderDesc.convexHull(pontos)
    if (!desc) {
      this.mundo.removeRigidBody(corpo)
      return null
    }
    desc
      .setFriction(opcoes.atrito ?? 1)
      .setRestitution(opcoes.restituicao ?? 0.1)
      .setDensity(opcoes.densidade ?? 1600)
    this.mundo.createCollider(desc, corpo)
    return corpo
  }

  /** corpo cinemático (veículo): anda pelo desenho, empurra tudo, não é empurrado */
  corpoCinemático(pos: { x: number; y: number; z: number }): RAPIER.RigidBody {
    return this.mundo.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(pos.x, pos.y, pos.z),
    )
  }

  /** colisor convexo preso a um corpo (uma peça da máquina) */
  pecaConvexa(
    corpo: RAPIER.RigidBody,
    pontos: Float32Array,
    opcoes: { atrito?: number; restituicao?: number } = {},
  ): RAPIER.Collider | null {
    const desc = RAPIER.ColliderDesc.convexHull(pontos)
    if (!desc) return null
    desc.setFriction(opcoes.atrito ?? 1.1).setRestitution(opcoes.restituicao ?? 0.05)
    return this.mundo.createCollider(desc, corpo)
  }

  /** chão a partir do campo de altura do terreno (colisor estático) */
  chaoDoTerreno(
    alturas: Float32Array,
    n: number,
    tamanho: number,
    opcoes: { centroY?: number; atrito?: number } = {},
  ): RAPIER.Collider {
    const escala = { x: tamanho / (n - 1), y: 1, z: tamanho / (n - 1) }
    const desc = RAPIER.ColliderDesc.heightfield(n - 1, n - 1, alturas, escala)
      .setFriction(opcoes.atrito ?? 1.05)
      .setTranslation(-tamanho / 2, opcoes.centroY ?? 0, -tamanho / 2)
    return this.mundo.createCollider(desc)
  }

  /** quantos corpos estão acordados agora (custo real da simulação) */
  get acordados(): number {
    let n = 0
    this.mundo.forEachRigidBody((b) => {
      if (!b.isSleeping()) n++
    })
    return n
  }

  get totalCorpos(): number {
    return this.mundo.bodies.len()
  }
}

export { RAPIER }

/**
 * Convex hull de um objeto 3D (uma peça da máquina), em coordenadas locais
 * dele. Amostra até `maxPontos` vértices por malha — a caçamba tem milhares de
 * vértices e o hull não precisa de todos.
 */
export function hullDeObjeto(obj: THREE.Object3D, maxPontos = 400): Float32Array | null {
  obj.updateWorldMatrix(true, true)
  const inv = new THREE.Matrix4().copy(obj.matrixWorld).invert()
  const m = new THREE.Matrix4()
  const v = new THREE.Vector3()
  const pontos: number[] = []
  obj.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!(mesh as unknown as { isMesh?: boolean }).isMesh) return
    const attr = mesh.geometry.getAttribute('position')
    if (!attr) return
    m.multiplyMatrices(inv, mesh.matrixWorld)
    const passo = Math.max(1, Math.floor(attr.count / maxPontos))
    for (let i = 0; i < attr.count; i += passo) {
      v.fromBufferAttribute(attr as THREE.BufferAttribute, i).applyMatrix4(m)
      pontos.push(v.x, v.y, v.z)
    }
  })
  if (pontos.length < 12) return null
  return new Float32Array(pontos)
}
