import * as THREE from 'three'
import type { Terrain } from '../world/terrain'
import { Fisica, RAPIER } from './fisica'

/**
 * Objetos rígidos do mundo: pedras e toras.
 *
 * A terra solta continua no solver próprio (`granular.ts`), que é leve e dorme
 * bem. O que ele nunca fez direito é objeto **rígido**: pedra não se deforma,
 * não se funde com a vizinha e precisa de atrito e tombamento de verdade — e,
 * principalmente, precisa ser EMPURRADA pela lâmina/pá sem atravessar.
 *
 * Aqui cada pedra/tora é um corpo Rapier com colisor convex hull, e cada
 * ferramenta de máquina (caçamba, concha, lâmina) é um corpo **cinemático**
 * com o colisor convexo gerado da própria malha dela: anda pelo desenho, empurra
 * tudo que encosta e não é empurrada (é uma máquina de 20 toneladas).
 *
 * Visual: uma malha instanciada por família (pedra, tora), sincronizada com os
 * corpos a cada quadro. Nada de malha por corpo — o custo é 1 draw call por
 * família.
 */

export type OpcoesObjetos = {
  /** quantas pedras (padrão 26) */
  pedras?: number
  /** quantas toras (padrão 6) */
  toras?: number
  /** raio máximo das pedras (m) */
  raioPedra?: number
  /** centro e raio da área onde nascem */
  centro?: THREE.Vector3
  raioArea?: number
}

type Item = {
  corpo: RAPIER.RigidBody
  malha: THREE.InstancedMesh
  vaga: number
  raio: number
  /** quadros seguidos parado (para dormir) */
  parado: number
  /** posição no quadro anterior (detecta quem empilhou e ficou imóvel) */
  px: number
  py: number
  pz: number
}

export class ObjetosRigidos {
  private itens: Item[] = []
  private ferramentas: {
    corpo: RAPIER.RigidBody
    obj: THREE.Object3D
    pos: THREE.Vector3
    qua: THREE.Quaternion
    escala: THREE.Vector3
  }[] = []
  private grupo = new THREE.Group()
  /** ms do último `update` (diagnóstico) */
  ultimoCusto = 0

  constructor(
    private readonly fisica: Fisica,
    private readonly terrain: Terrain,
    cena: THREE.Object3D,
    private readonly opts: OpcoesObjetos = {},
  ) {
    this.grupo.name = 'objetos_rigidos'
    cena.add(this.grupo)
  }

  /**
   * Chão das pedras. O heightfield do Rapier não bateu com a grade do terreno
   * (os testes de raio deram superfície só na origem), então o apoio no chão é
   * feito como no resto do jogo: consulta ao campo de altura do terreno e
   * reação do corpo. Rapier fica com o que ele faz melhor — pedra contra
   * pedra e pedra contra a ferramenta da máquina.
   */
  preparaChao() {
    this.chaoProprio = true
  }

  private chaoProprio = false

  /**
   * Apoio no campo de altura: assenta quem está penetrando, freia pelo atrito e
   * **deixa dormir** quem já parou. Corpo dormindo custa ~0 e não é tocado aqui;
   * quem o acorda é o Rapier, quando a ferramenta da máquina o atinge.
   */
  private assentaNoChao() {
    for (const it of this.itens) {
      const b = it.corpo
      if (b.isSleeping()) continue
      const t = b.translation()
      const h = this.terrain.heightAt(t.x, t.z) + it.raio * 0.82
      const v = b.linvel()
      const w = b.angvel()
      const vel = Math.hypot(v.x, v.y, v.z)
      void vel
      const noChao = t.y <= h
      // velocidade DEPOIS do atrito: a gravidade deixa 0,22 m/s para baixo em
      // todo passo, então medir a velocidade crua nunca daria "parado".
      const nvx = v.x * 0.82
      const nvy = noChao ? 0 : Math.max(0, -v.y * 0.12)
      const nvz = v.z * 0.82
      const paradoAgora = Math.hypot(nvx, nvy, nvz) < 0.06 && Math.hypot(w.x, w.y, w.z) * 0.7 < 0.15
      if (noChao) {
        // `acordar = false` quando já está parado: tocar o corpo com wake=true
        // o mantinha acordado para sempre (era o bug do teste anterior).
        const acordar = !paradoAgora
        // só corrige penetração de verdade, não a folga de milímetros
        if (t.y < h - 0.004) b.setTranslation({ x: t.x, y: h, z: t.z }, acordar)
        b.setLinvel({ x: nvx, y: nvy, z: nvz }, acordar)
        b.setAngvel({ x: w.x * 0.7, y: w.y * 0.7, z: w.z * 0.7 }, acordar)
      }
      // quem empilhou em cima de outra pedra não toca o chão: dorme por
      // imobilidade medida (menos de 2 mm no quadro)
      const andou = Math.hypot(t.x - it.px, t.y - it.py, t.z - it.pz)
      it.px = t.x
      it.py = t.y
      it.pz = t.z
      const imovel = andou < 0.002 && Math.hypot(v.x, v.y, v.z) < 0.3
      // dorme quem está parado há ~0,5 s
      if (paradoAgora || (imovel && noChao === false)) {
        if (++it.parado > 30) {
          b.sleep()
          it.parado = 0
        }
      } else if (it.parado > 0) {
        it.parado = 0
      }
    }
  }

  /** cria pedras e toras espalhadas na área indicada */
  popular() {
    const centro = this.opts.centro ?? new THREE.Vector3()
    const area = this.opts.raioArea ?? 22
    const quantasPedras = this.opts.pedras ?? 26
    const quantasToras = this.opts.toras ?? 6
    const rMax = this.opts.raioPedra ?? 0.55

    // ---- pedras: dodecaedro irregular, um InstancedMesh para todas
    const geoPedra = new THREE.DodecahedronGeometry(1, 0)
    const pos = geoPedra.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < pos.count; i++) {
      const s = 0.82 + Math.random() * 0.36
      pos.setXYZ(i, pos.getX(i) * s, pos.getY(i) * s * 0.86, pos.getZ(i) * s)
    }
    geoPedra.computeVertexNormals()
    const malhaPedra = new THREE.InstancedMesh(
      geoPedra,
      new THREE.MeshLambertMaterial({ color: 0x8d8a83, flatShading: true }),
      quantasPedras,
    )
    malhaPedra.castShadow = true
    malhaPedra.receiveShadow = true
    malhaPedra.frustumCulled = false
    this.grupo.add(malhaPedra)

    const pontosBase = new Float32Array(geoPedra.attributes.position.array as Float32Array)

    for (let i = 0; i < quantasPedras; i++) {
      const r = rMax * (0.55 + Math.random() * 0.45)
      const a = Math.random() * Math.PI * 2
      const d = Math.sqrt(Math.random()) * area
      const x = centro.x + Math.cos(a) * d
      const z = centro.z + Math.sin(a) * d
      const y = this.terrain.heightAt(x, z) + r + 0.05
      const pts = new Float32Array(pontosBase.length)
      for (let k = 0; k < pontosBase.length; k++) pts[k] = pontosBase[k] * r
      const corpo = this.fisica.corpoConvexo(
        pts,
        { x, y, z },
        {
          atrito: 1.25,
          restituicao: 0.12,
          densidade: 2600,
          linearDamping: 0.08,
          angularDamping: 0.5,
        },
      )
      if (!corpo) continue
      this.itens.push({ corpo, malha: malhaPedra, vaga: i, raio: r, parado: 0, px: 0, py: -1e9, pz: 0 })
      corpo.setTranslation({ x, y, z }, true)
    }

    // ---- toras: cilindro deitado (convex hull do cilindro)
    if (quantasToras > 0) {
      const geoTora = new THREE.CylinderGeometry(0.28, 0.3, 3.2, 8, 1)
      geoTora.rotateZ(Math.PI / 2)
      const malhaTora = new THREE.InstancedMesh(
        geoTora,
        new THREE.MeshLambertMaterial({ color: 0x6b4a2f, flatShading: true }),
        quantasToras,
      )
      malhaTora.castShadow = true
      malhaTora.frustumCulled = false
      this.grupo.add(malhaTora)
      const ptsTora = new Float32Array(geoTora.attributes.position.array as Float32Array)
      for (let i = 0; i < quantasToras; i++) {
        const a = Math.random() * Math.PI * 2
        const d = Math.sqrt(Math.random()) * area * 0.8
        const x = centro.x + Math.cos(a) * d
        const z = centro.z + Math.sin(a) * d
        const y = this.terrain.heightAt(x, z) + 0.35
        const corpo = this.fisica.corpoConvexo(
          ptsTora,
          { x, y, z },
          {
            atrito: 1.1,
            restituicao: 0.05,
            densidade: 700,
            linearDamping: 0.1,
            angularDamping: 0.6,
          },
        )
        if (!corpo) continue
        this.itens.push({ corpo, malha: malhaTora, vaga: i, raio: 0.3, parado: 0, px: 0, py: -1e9, pz: 0 })
      }
    }
    this.escrever()
  }

  /**
   * Registra uma ferramenta de máquina (caçamba, concha, lâmina) como corpo
   * cinemático. O colisor é o **convex hull da própria malha** dela.
   */
  registraFerramenta(obj: THREE.Object3D): boolean {
    obj.updateWorldMatrix(true, true)
    const corpo = this.fisica.corpoCinemático({ x: 0, y: 0, z: 0 })
    // pontos das malhas da ferramenta, no espaço LOCAL dela
    const inv = new THREE.Matrix4().copy(obj.matrixWorld).invert()
    const pontos: number[] = []
    const m = new THREE.Matrix4()
    obj.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (!(mesh as unknown as { isMesh?: boolean }).isMesh) return
      const attr = mesh.geometry.getAttribute('position')
      if (!attr) return
      m.multiplyMatrices(inv, mesh.matrixWorld)
      // amostra: hull com todos os vértices de uma malha densa é desperdício
      const passo = Math.max(1, Math.floor(attr.count / 400))
      const v = new THREE.Vector3()
      for (let i = 0; i < attr.count; i += passo) {
        v.fromBufferAttribute(attr as THREE.BufferAttribute, i).applyMatrix4(m)
        pontos.push(v.x, v.y, v.z)
      }
    })
    if (pontos.length < 12) {
      this.fisica.mundo.removeRigidBody(corpo)
      return false
    }
    const col = this.fisica.pecaConvexa(corpo, new Float32Array(pontos), {
      atrito: 1.3,
      restituicao: 0.02,
    })
    if (!col) {
      this.fisica.mundo.removeRigidBody(corpo)
      return false
    }
    this.ferramentas.push({
      corpo,
      obj,
      pos: new THREE.Vector3(),
      qua: new THREE.Quaternion(),
      escala: new THREE.Vector3(),
    })
    return true
  }

  /**
   * Versão detalhada: um colisor convexo por MALHA da ferramenta (cada dente da
   * caçamba, cada chapa da lâmina, cada sapata), em vez de um hull único da
   * peça inteira. É o que deixa a terra entrar entre os dentes.
   */
  registraFerramentaDetalhada(obj: THREE.Object3D, minPontos = 8): number {
    obj.updateWorldMatrix(true, true)
    const corpo = this.fisica.corpoCinemático({ x: 0, y: 0, z: 0 })
    const inv = new THREE.Matrix4().copy(obj.matrixWorld).invert()
    const m = new THREE.Matrix4()
    const v = new THREE.Vector3()
    let colisores = 0
    obj.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (!(mesh as unknown as { isMesh?: boolean }).isMesh) return
      const attr = mesh.geometry.getAttribute('position')
      if (!attr) return
      m.multiplyMatrices(inv, mesh.matrixWorld)
      const passo = Math.max(1, Math.floor(attr.count / 200))
      const pts: number[] = []
      for (let i = 0; i < attr.count; i += passo) {
        v.fromBufferAttribute(attr as THREE.BufferAttribute, i).applyMatrix4(m)
        pts.push(v.x, v.y, v.z)
      }
      if (pts.length < 12) return
      const col = this.fisica.pecaConvexa(corpo, new Float32Array(pts), {
        atrito: 1.35,
        restituicao: 0.02,
      })
      if (col) colisores++
    })
    void minPontos
    if (colisores === 0) {
      this.fisica.mundo.removeRigidBody(corpo)
      return 0
    }
    this.ferramentas.push({
      corpo,
      obj,
      pos: new THREE.Vector3(),
      qua: new THREE.Quaternion(),
      escala: new THREE.Vector3(),
    })
    return colisores
  }

  /** número de pedras/toras vivas e de ferramentas registradas */
  get resumo() {
    return { objetos: this.itens.length, ferramentas: this.ferramentas.length }
  }

  /** quantas pedras estão acordadas (o resto dorme e custa quase nada) */
  get acordadas() {
    let n = 0
    for (const it of this.itens) if (!it.corpo.isSleeping()) n++
    return n
  }

  update(dt: number) {
    const t0 = performance.now()
    // ferramentas: o corpo cinemático segue a peça da máquina
    for (const f of this.ferramentas) {
      f.obj.updateWorldMatrix(true, false)
      f.obj.matrixWorld.decompose(f.pos, f.qua, f.escala)
      f.corpo.setNextKinematicTranslation({ x: f.pos.x, y: f.pos.y, z: f.pos.z })
      f.corpo.setNextKinematicRotation({ x: f.qua.x, y: f.qua.y, z: f.qua.z, w: f.qua.w })
    }
    this.fisica.update(dt)
    if (this.chaoProprio) this.assentaNoChao()
    this.escrever()
    this.ultimoCusto = performance.now() - t0
  }

  /** joga a posição/rotação dos corpos para as malhas instanciadas */
  private escrever() {
    const m = new THREE.Matrix4()
    const p = new THREE.Vector3()
    const q = new THREE.Quaternion()
    const s = new THREE.Vector3(1, 1, 1)
    for (const it of this.itens) {
      const t = it.corpo.translation()
      const r = it.corpo.rotation()
      p.set(t.x, t.y, t.z)
      q.set(r.x, r.y, r.z, r.w)
      const esc = it.raio
      s.set(esc, esc, esc)
      m.compose(p, q, s)
      it.malha.setMatrixAt(it.vaga, m)
    }
    for (const it of this.itens) it.malha.instanceMatrix.needsUpdate = true
  }
}
