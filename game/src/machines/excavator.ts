import * as THREE from 'three'
import type { Terrain } from '../world/terrain'
import type { GranularLoad } from '../fx/granular'
import { SoilPile } from '../fx/soilPile'
import { Escapamento } from './escapamento'
import type { Input } from '../core/input'
import type { JointLimits, ExcavatorRig } from './excavatorRig'
import {
  HydraulicCylinder,
  boltRing,
  extrudedProfile,
  louverPanel,
  treadPlate,
  workLight,
  TrackBelt,
  bucketShell,
  addOutlines,
  chamferBox,
  cylinder,
  decalPlate,
  wearBlob,
  applyWear,
  type WearBlob,
  operatorCab,
  plate,
  taperedBox,
  trackBelt,
  tube,
} from './parts'

/**
 * Escavadeira hidráulica de esteira — protótipo 3.
 *
 * Física:
 *  - esteiras independentes (esquerda/direita), com aderência por tipo de solo,
 *    inclinação, proximidade da água e atolamento progressivo;
 *  - esteira afunda e deixa sulco no terreno (deformação permanente);
 *  - carga tem peso e coesão por tipo de material (topsoil/cascalho/argila);
 *  - derrama por inclinação da caçamba e por giro brusco;
 *  - combustível, horas de uso e condição da máquina afetam a hidráulica.
 */

const TRACK_LEN = 4.9
const TRACK_HALF_W = 1.24
const CAPACITY_M3 = 2.2
const BOOM_LEN = 5.7
const STICK_LEN = 3.05

type Layer = { name: string; density: number; friction: number; cohesion: number }
const LAYERS: Layer[] = [
  { name: 'topsoil', density: 1.6, friction: 1.0, cohesion: 0.6 },
  { name: 'cascalho', density: 2.05, friction: 0.92, cohesion: 0.32 },
  { name: 'argila', density: 1.9, friction: 0.62, cohesion: 0.85 },
]

export const M = {
  paint: new THREE.MeshLambertMaterial({ color: '#f0b016', flatShading: true }),
  paintDark: new THREE.MeshLambertMaterial({ color: '#bd8410', flatShading: true }),
  accent: new THREE.MeshLambertMaterial({ color: '#2b2b28', flatShading: true }),
  cream: new THREE.MeshLambertMaterial({ color: '#efe6cd', flatShading: true }),
  steel: new THREE.MeshLambertMaterial({ color: '#8d8677', flatShading: true }),
  steelLight: new THREE.MeshLambertMaterial({ color: '#c9c3b4', flatShading: true }),
  dark: new THREE.MeshLambertMaterial({ color: '#33332f', flatShading: true }),
  glass: new THREE.MeshLambertMaterial({
    color: '#3a6a86',
    flatShading: true,
    transparent: true,
    opacity: 0.82,
  }),
  bucket: new THREE.MeshLambertMaterial({ color: '#c98f13', flatShading: true }),
  under: new THREE.MeshLambertMaterial({ color: '#4a4a45', flatShading: true }),
  walk: new THREE.MeshLambertMaterial({ color: '#3a3a37', flatShading: true }),
  dirt: new THREE.MeshLambertMaterial({ color: '#6d5335', flatShading: true }),
  seat: new THREE.MeshLambertMaterial({ color: '#2a2f33', flatShading: true }),
  lamp: new THREE.MeshLambertMaterial({ color: '#ffe9b0', emissive: '#7a6320', flatShading: true }),

}

// As superfícies são empurradas 1 unidade de profundidade para trás: assim as
// linhas de contorno (desenhadas na face exata) não somem por z-fighting.
for (const mat of Object.values(M)) {
  mat.polygonOffset = true
  mat.polygonOffsetFactor = 1
  mat.polygonOffsetUnits = 1
}

function box(w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m)
  mesh.position.set(x, y, z)
  mesh.castShadow = true
  return mesh
}

const UP = new THREE.Vector3(0, 1, 0)

export class Excavator {
  root = new THREE.Group()
  /** linhas de contorno (podem ser desligadas no HUD) */
  outlines: THREE.LineSegments[] = []
  setOutlines(on: boolean) {
    for (const l of this.outlines) l.visible = on
  }


  private house = new THREE.Group()
  /** modelo 3D vindo do GLB (quando existe, ele desenha a máquina) */
  private rig: ExcavatorRig | null = null
  // dimensões do braço/esteira: mudam quando a máquina vem do GLB
  private boomLen = BOOM_LEN
  private stickLen = STICK_LEN
  private trackLen = TRACK_LEN
  private trackHalfW = TRACK_HALF_W
  // offsets de repouso das juntas (0 no modelo de código; o GLB já vem dobrado)
  private boomOff = 0
  private stickOff = 0
  private bucketOff = 0
  /** pino da caçamba no frame do braço */
  private stickTip = new THREE.Vector3(0, 0, STICK_LEN)
  /** desgaste acumulado (0 = nova, 1 = usada de obra) */
  wear = 0
  private wearBlobs: WearBlob[] = []
  // ligação da caçamba (4 barras)
  private hlink = new THREE.Group()
  private hlinkEnd = new THREE.Object3D()
  private sideLinks: THREE.Group[] = []
  private hPivot = new THREE.Vector3(0, 0.2, 0)
  private readonly hLinkLen = 0.32
  private readonly sideLinkLen = 0.38
  /** última solução do 4-barras: evita o H-link "pular" de lado */
  private lastLink: { y: number; z: number } | null = null
  /** olhal da caçamba no frame da caçamba (onde o tirante encaixa) */
  private readonly lugLocal = new THREE.Vector3(0, 0.47, -0.34)
  private boomPivot = new THREE.Group()
  private stickPivot = new THREE.Group()
  bucketPivot = new THREE.Group()
  /**
   * Curso de cada junta, em relação à pose salva no arquivo (0 = como está no
   * Blender). O modelo de código usa os valores antigos; o GLB traz o dele.
   */
  private limits: JointLimits = { boom: [-0.45, 0.95], stick: [-2.15, 0.15], bucket: [-1.5, 1.4] }
  /** pontos do FUNDO da caçamba que mordem o chão (frame do pivô) */
  private bitePoints: THREE.Vector3[] = []

  /** terra granular (ligada pelo main) */
  grains: GranularLoad | null = null
  /**
   * Volume útil da caçamba, no frame do pino. Calibrado por raycast contra a
   * geometria real: o piso interno fica em y ≈ −0,93 e o teto em y ≈ +0,09,
   * então o leito de terra tem que encostar embaixo (senão parece flutuar).
   */
  readonly pocket = {
    c: new THREE.Vector3(0, -0.62, 0.46),
    r: new THREE.Vector3(0.56, 0.42, 0.44),
    /** plano da boca (normal para fora, em coordenadas do pino) */
    n: new THREE.Vector3(0, 0.738, 0.674).normalize(),
    o: new THREE.Vector3(0, -0.41, 0.48),
  }
  private pushVec = new THREE.Vector3()
  private burstAcc = 0
  private tipObj = new THREE.Object3D()
  private seatObj = new THREE.Object3D()
  private headlight!: THREE.SpotLight
  private cylinders: HydraulicCylinder[] = []
  /** fumaça saindo do escapamento do modelo (só quando o arquivo traz o cano) */
  private escapamento?: Escapamento
  private beltL!: TrackBelt
  private beltR!: TrackBelt

  // ---- estado de máquina
  x = 0
  z = 0
  yaw = 0
  speed = 0
  trackL = 0
  trackR = 0
  sink = 0
  slipping = false
  stuck = false
  private stuckTimer = 0

  swing = 0
  boom = 0.5
  stick = -1.1
  bucket = 0.35

  load = 0
  /** 1 = firme, < 0,35 = risco de tombar (HUD usa isso) */
  stability = 1
  /** velocidade angular real do giro (com inércia) */
  private swingVel = 0
  private leanX = 0
  private leanZ = 0
  private quadRoll = 0
  private quadPitch = 0
  readonly massT = 21.5
  readonly capacity = CAPACITY_M3
  private mix = [0, 0, 0]
  digging = false
  stalled = false

  fuel = 1
  condition = 1
  hours = 0

  /** volumes deste frame (para efeitos: terra voando, poeira) */
  readonly events = { cut: 0, dump: 0, spill: 0 }

  private cmdArm = { x: 0, y: 0 }
  private cmdBucket = 0
  /**
   * Sentido do comando da caçamba. A pá deste modelo (malha de IA) foi
   * desenhada com a boca virada para o motorista, então girar "para cavar"
   * jogava a terra para fora e "para despejar" fechava a pá. Com o sinal
   * trocado, o botão volta a fazer o que promete.
   */
  private bucketSign = 1
  private prevTipY = 0

  private prevSwing = 0
  private swingRate = 0
  private jointActivity = 0
  private rutTimer = 0
  /** terra empurrada à frente da caçamba (m³ soltos) */
  bulk = 0
  private bulkCap = 6.5
  private pile = new SoilPile({ width: 1.9, depth: 1.55 })
  private pileLayer = 0
  private pileTmp = new THREE.Vector3()
  private pushTimer = 0

  constructor(
    private terrain: Terrain,
    spawn = { x: 0, z: 10 },
    rig: ExcavatorRig | null = null,
  ) {
    this.rig = rig
    this.x = spawn.x
    this.z = spawn.z
    this.buildModel()
    // contorno de tinta nas peças grandes (estilo desenho técnico)
    this.root.add(this.pile.mesh)
    this.outlines = addOutlines(this.root, 0.5)
    this.root.rotation.order = 'YXZ'
    this.placeOnGround(true)
    // com a caçamba do modelo, a pose de repouso já vem calibrada no arquivo:
    // recalibrar aqui ele assume a caçamba procedural e estica o braço errado
    if (!this.rig?.bucket) this.calibratePose()
  }

  // --------------------------------------------------------------- modelo
  private anchor(parent: THREE.Object3D, x: number, y: number, z: number) {
    const o = new THREE.Object3D()
    o.position.set(x, y, z)
    parent.add(o)
    return o
  }

  private addCylinder(a: THREE.Object3D, b: THREE.Object3D, r: number) {
    this.cylinders.push(new HydraulicCylinder(this.root, a, b, r, M.paintDark, M.steelLight))
  }

  /** leva os ângulos do comando para as juntas (mesma convenção nos dois modelos) */
  private applyPose() {
    this.boomPivot.rotation.x = this.boomOff - this.boom
    this.stickPivot.rotation.x = this.stickOff - this.stick
    this.bucketPivot.rotation.x = this.bucketOff - this.bucket * this.bucketSign
  }

  /** pose inicial: braço recolhido com a caçamba encostada no chão */
  private calibratePose() {
    /**
     * Pose de repouso: caçamba encostada no chão com a BOCA PARA CIMA.
     * A orientação da caçamba depende de stick + bucket juntos, então a busca
     * é em duas etapas: varre (lança, braço) e depois refina o ângulo da
     * caçamba nos melhores candidatos. Sem isso a pá fica "de cabeça para
     * baixo" — que era a reclamação.
     */
    const probe = (boom: number, stick: number, bucket: number) => {
      this.boom = boom
      this.stick = stick
      this.bucket = bucket
      this.boomPivot.rotation.x = this.boomOff - boom
      this.stickPivot.rotation.x = this.stickOff - stick
      this.bucketPivot.rotation.x = this.bucketOff - bucket * this.bucketSign
      this.root.updateMatrixWorld(true)
      const p = this.tipObj.getWorldPosition(this.tmpV.clone())
      // orientação da BOCA (é ela que precisa olhar para cima e para trás)
      const up = this.v1
        .copy(this.pocket.n)
        .transformDirection(this.bucketPivot.matrixWorld)
      return {
        above: p.y - this.terrain.heightAt(p.x, p.z),
        dist: Math.hypot(p.x - this.x, p.z - this.z),
        upright: 1 - up.y,
        upY: up.y,
        back: up.z, // negativo = boca apontando para trás, para o motorista
      }
    }

    const cost = (r: { above: number; dist: number; upright: number; upY: number; back: number }) =>
      Math.abs(r.above - 0.08) * 5 +
      Math.abs(r.dist - 4.5) * 0.75 +
      r.upright * 3.4 +
      // boca tem que olhar para cima e para trás (para o motorista)
      Math.max(0, 0.82 - r.upY) * 6 +
      Math.max(0, r.back + 0.18) * 2.2

    // 1) varredura grossa de lança × braço com caçamba meia-aberta
    const cands: Array<{ boom: number; stick: number; c: number }> = []
    for (let b = -0.4; b <= 1.0; b += 0.07) {
      for (let st = -2.4; st <= -0.6; st += 0.07) {
        const r = probe(b, st, 0.5)
        if (!Number.isFinite(r.above) || r.dist < 3) continue
        cands.push({ boom: b, stick: st, c: cost(r) })
      }
    }
    cands.sort((a, b) => a.c - b.c)

    // 2) refina o ângulo da caçamba nos 8 melhores
    let best = { boom: 0.5, stick: -1.3, bucket: 0.5, c: Infinity }
    for (const cand of cands.slice(0, 8)) {
      for (let bk = -0.7; bk <= 1.45; bk += 0.05) {
        const r = probe(cand.boom, cand.stick, bk)
        // exige boca para cima de verdade
        const c = cost(r)
        if (c < best.c) best = { boom: cand.boom, stick: cand.stick, bucket: bk, c }
      }
    }

    this.boom = best.boom
    this.stick = best.stick
    this.bucket = best.bucket
    this.applyPose()
    this.root.updateMatrixWorld(true)
  }

  private buildModel() {
    if (this.rig) {
      this.buildRig(this.rig)
      return
    }
    this.buildProcedural()
  }

  /**
   * Máquina desenhada a partir do GLB: as peças já vêm separadas em casa,
   * lança e braço; aqui só entram a caçamba do jogo (com boca e fundo de
   * verdade), a ligação de 4 barras, os cilindros e os pontos de referência
   * (ponta, assento, farol).
   */
  private buildRig(rig: ExcavatorRig) {
    this.boomLen = rig.boomLen
    this.stickLen = rig.stickLen
    this.trackLen = rig.trackLen
    this.trackHalfW = rig.trackHalfW
    this.boomOff = rig.boomRest
    this.stickOff = rig.stickRest
    // com caçamba do modelo, o repouso é o ângulo que ele já tem no arquivo
    this.bucketOff = rig.bucket ? rig.bucket.rotation.x : -(rig.boomRest + rig.stickRest)
    this.stickTip.copy(rig.stickTip)

    // curso das juntas do próprio modelo: 0 = pose salva no Blender
    if (rig.limits) this.limits = rig.limits
    // a máquina começa exatamente na pose do arquivo (nada de "puxar" o braço
    // para uma pose de outro modelo)
    if (rig.bucket) {
      this.boom = 0
      this.stick = 0
      this.bucket = 0
    }

    this.house = rig.house
    this.boomPivot = rig.boom
    this.stickPivot = rig.stick
    this.root.add(rig.body)
    if (rig.belts) {
      this.beltL = rig.belts[0]
      this.beltR = rig.belts[1]
    }

    // caçamba de boca para trás (a deste modelo): o comando inverte
    if (rig.bucketFlip) this.bucketSign = -1

    this.seatObj.position.copy(rig.seat)
    this.house.add(this.seatObj)

    {
      const light = new THREE.SpotLight(0xfff1cb, 0, 60, 0.68, 0.5, 1.15)
      light.position.copy(rig.lamp)
      light.target.position.set(0, 0.2, 16)
      this.house.add(light)
      this.house.add(light.target)
      this.headlight = light
    }

    // fumaça do escapamento: só nos modelos que trazem o cano no arquivo
    if (rig.smoke) {
      this.escapamento = new Escapamento()
      this.escapamento.group.position.copy(rig.smoke)
      this.house.add(this.escapamento.group)
    }

    this.buildGear()
    for (const c of rig.cylinders) {
      const a = new THREE.Object3D()
      a.position.copy(c.pa)
      c.a.add(a)
      const b = new THREE.Object3D()
      b.position.copy(c.pb)
      c.b.add(b)
      this.addCylinder(a, b, c.r)
    }

    this.root.updateMatrixWorld(true)
    this.updateCylinders()
  }

  /**
   * Troca o modelo da máquina pelo GLB depois que ele chega (o jogo já está
   * rodando com o modelo de código enquanto o arquivo baixa). Reaproveita todo
   * o estado: posição, carga, combustível, horas.
   */
  useRig(rig: ExcavatorRig) {
    this.root.clear()
    this.house = new THREE.Group()
    this.boomPivot = new THREE.Group()
    this.stickPivot = new THREE.Group()
    this.bucketPivot = new THREE.Group()
    this.hlink = new THREE.Group()
    this.sideLinks = []
    this.lastLink = null
    this.outlines = []
    this.cylinders = []
    this.wearBlobs = []
    this.rig = rig
    this.buildModel()
    this.root.add(this.pile.mesh)
    this.outlines = addOutlines(this.root, 0.5)
    this.root.rotation.order = 'YXZ'
    this.placeOnGround(true)
    // com a caçamba do modelo, a pose do arquivo é a pose de partida
    if (!this.rig?.bucket) this.calibratePose()
    this.root.updateMatrixWorld(true)
  }

  private buildProcedural() {
    const U = M.under

    // ============================================ 1. TREM DE RODAGEM
    for (const side of [-1, 1]) {
      const x = side * TRACK_HALF_W

      const belt = trackBelt(TRACK_LEN, 0.62, 0.42, M.dark, M.under)
      belt.group.position.set(x, 0.46, 0)
      this.root.add(belt.group)
      if (side < 0) this.beltL = belt
      else this.beltR = belt

      // quadro da esteira em banana (mais baixo no meio, bojo nos extremos)
      const frameMid = chamferBox(0.38, 0.34, 2.3, U, 0.06)
      frameMid.position.set(x, 0.5, 0)
      this.root.add(frameMid)
      for (const zz of [-1.55, 1.55]) {
        const nose = chamferBox(0.38, 0.46, 0.8, U, 0.1)
        nose.position.set(x, 0.52, zz)
        this.root.add(nose)
      }
      const frameFoot = plate(0.42, 0.1, 2.9, U)
      frameFoot.position.set(x, 0.34, 0)
      this.root.add(frameFoot)

      // chapa triangular de reforço na face externa (marca registrada do trem CAT)
      {
        const tri = new THREE.Shape()
        tri.moveTo(-1.15, 0)
        tri.lineTo(1.15, 0)
        tri.lineTo(0, 0.3)
        tri.closePath()
        const triGeo = new THREE.ExtrudeGeometry(tri, {
          depth: 0.035,
          bevelEnabled: false,
          curveSegments: 1,
        })
        triGeo.rotateY(Math.PI / 2)
        const gus = new THREE.Mesh(triGeo, U)
        gus.position.set(x + side * 0.2, 0.36, 0)
        gus.castShadow = true
        this.root.add(gus)
        // parafusos do reforço
        for (const zz of [-0.8, 0, 0.8]) {
          const b = cylinder(0.024, 0.024, 0.05, M.steelLight, 6)
          b.rotation.z = Math.PI / 2
          b.position.set(x + side * 0.245, 0.42, zz)
          this.root.add(b)
        }
      }
      // coberta superior do quadro com parafusos (passarela do trem)
      {
        const cover = chamferBox(0.42, 0.05, 2.6, M.dark, 0.02)
        cover.position.set(x, 0.69, 0)
        this.root.add(cover)
        for (let i = 0; i < 7; i++) {
          const b = cylinder(0.022, 0.022, 0.03, M.steelLight, 6)
          b.position.set(x + side * 0.12, 0.72, -1.2 + i * 0.4)
          this.root.add(b)
        }
      }
      // protetor da roda-motriz (chapa sobre a coroa)
      {
        const guard = plate(0.44, 0.05, 0.62, U)
        guard.position.set(x, 0.79, -1.96)
        this.root.add(guard)
        const guardLip = plate(0.06, 0.16, 0.62, U)
        guardLip.position.set(x + side * 0.2, 0.72, -1.96)
        this.root.add(guardLip)
      }

      // roletes inferiores (4) — é o que aparece por baixo da sapata
      for (const zz of [-1.15, -0.45, 0.45, 1.15]) {
        const roller = cylinder(0.115, 0.115, 0.24, M.under, 10)
        roller.rotation.z = Math.PI / 2
        roller.position.set(x, 0.24, zz)
        this.root.add(roller)
        const axle = cylinder(0.04, 0.04, 0.3, M.dark, 6)
        axle.rotation.z = Math.PI / 2
        axle.position.set(x, 0.24, zz)
        this.root.add(axle)
      }
      // roletes superiores (2 por lado, como na referência)
      for (const zz of [-0.55, 0.55]) {
        const topRoller = cylinder(0.1, 0.1, 0.2, M.under, 10)
        topRoller.rotation.z = Math.PI / 2
        topRoller.position.set(x, 0.71, zz)
        this.root.add(topRoller)
        const trFlange = cylinder(0.055, 0.055, 0.26, M.dark, 8)
        trFlange.rotation.z = Math.PI / 2
        trFlange.position.set(x, 0.71, zz)
        this.root.add(trFlange)
      }

      // roda-guia (frente): disco liso com cubo, sem parafusos aparentes
      {
        const idler = cylinder(0.34, 0.34, 0.34, M.under, 18)
        idler.rotation.z = Math.PI / 2
        idler.position.set(x, 0.46, 1.99)
        this.root.add(idler)
        const idlerHub = cylinder(0.16, 0.16, 0.4, M.dark, 12)
        idlerHub.rotation.z = Math.PI / 2
        idlerHub.position.set(x, 0.46, 1.99)
        this.root.add(idlerHub)
        // tensor da esteira (cilindro com mola, atrás da roda-guia)
        const tensioner = cylinder(0.09, 0.09, 0.5, M.steel, 8)
        tensioner.rotation.x = Math.PI / 2
        tensioner.position.set(x, 0.5, 1.6)
        this.root.add(tensioner)
      }

      // roda-motriz (trás): dentada, como a coroa real
      {
        const sprocket = cylinder(0.3, 0.3, 0.28, M.under, 12)
        sprocket.rotation.z = Math.PI / 2
        sprocket.position.set(x, 0.46, -1.99)
        this.root.add(sprocket)
        for (let t = 0; t < 11; t++) {
          const a = (t / 11) * Math.PI * 2
          const tooth = chamferBox(0.26, 0.07, 0.09, M.under, 0.01)
          tooth.position.set(x, 0.46 + Math.cos(a) * 0.31, -1.99 + Math.sin(a) * 0.31)
          tooth.rotation.x = -a
          this.root.add(tooth)
        }
        const hub = cylinder(0.15, 0.15, 0.36, M.dark, 12)
        hub.rotation.z = Math.PI / 2
        hub.position.set(x, 0.46, -1.99)
        this.root.add(hub)
      }

      // motor de tração + engrenagem final (o "tambor" que aparece do lado de fora)
      const finalDrive = cylinder(0.24, 0.24, 0.16, M.under, 14)
      finalDrive.rotation.z = Math.PI / 2
      finalDrive.position.set(x + side * 0.24, 0.46, -1.99)
      this.root.add(finalDrive)
      const motor = cylinder(0.17, 0.17, 0.14, M.dark, 10)
      motor.rotation.z = Math.PI / 2
      motor.position.set(x - side * 0.22, 0.46, -1.99)
      this.root.add(motor)
      boltRing(this.root, 0.19, 8, 0.02, 0.34, M.dark, 'x', [x + side * 0.3, 0.46, -1.99])
      // tubo de graxa do tensor
      this.root.add(
        tube(
          [
            [x + side * 0.2, 0.56, 1.5],
            [x + side * 0.24, 0.66, 1.24],
            [x + side * 0.2, 0.7, 1.0],
          ],
          0.02,
          M.accent,
        ),
      )

      // protetor de esteira + limpador
      const guard = chamferBox(0.64, 0.07, 1.9, M.paintDark, 0.02)
      guard.position.set(x, 0.94, 0.1)
      this.root.add(guard)
      for (const zz of [-0.7, 0.9]) {
        const bracket = plate(0.54, 0.18, 0.06, U)
        bracket.position.set(x, 0.85, zz)
        this.root.add(bracket)
      }
      // barro acumulado em placas irregulares (não uma faixa reta)
      for (const [zz, len, yy] of [
        [-0.75, 0.5, 0.63],
        [-0.1, 0.62, 0.66],
        [0.62, 0.44, 0.62],
        [1.2, 0.34, 0.6],
      ] as Array<[number, number, number]>) {
        const mud = chamferBox(0.36, 0.06, len, M.dirt, 0.03)
        mud.position.set(x + side * 0.03, yy, zz)
        this.root.add(mud)
      }
      const cleaner = plate(0.34, 0.1, 0.4, U)
      cleaner.position.set(x, 0.3, 1.94)
      this.root.add(cleaner)
      const flap = plate(0.5, 0.34, 0.05, M.accent)
      flap.position.set(x, 0.62, -2.02)
      this.root.add(flap)
    }

    // ============================================ 2. CHASSI + GIRO
    const carBody = chamferBox(1.86, 0.44, 2.3, U, 0.07)
    carBody.position.set(0, 0.86, 0)
    this.root.add(carBody)
    for (const sx of [-1, 1]) {
      const beam = chamferBox(0.38, 0.34, 2.0, U, 0.04)
      beam.position.set(sx * 0.98, 0.78, 0)
      this.root.add(beam)
      boltRing(this.root, 0.13, 5, 0.026, 0.24, M.steelLight, 'y', [sx * 0.62, 1.09, 0])
    }
    const slew = cylinder(0.96, 0.96, 0.18, M.steel, 22)
    slew.position.y = 1.05
    this.root.add(slew)
    boltRing(this.root, 0.81, 16, 0.032, 0.24, M.steelLight, 'y', [0, 1.05, 0])
    const slewRing = cylinder(0.64, 0.64, 0.2, U, 18)
    slewRing.position.y = 1.02
    this.root.add(slewRing)

    // ============================================ 3. CASA GIRATÓRIA
    this.house.position.set(0, 1.14, 0)
    this.root.add(this.house)

    const deck = chamferBox(2.54, 0.72, 3.2, M.paint, 0.08)
    deck.position.set(0, 0.4, -0.24)
    this.house.add(deck)
    const deckTop = plate(2.48, 0.06, 3.14, M.paintDark)
    deckTop.position.set(0, 0.74, -0.24)
    this.house.add(deckTop)

    // contrapeso: corpo + saia inferior + nervuras
    // contrapeso de 20 t: topo bem abaixo do teto da cabine (é o erro mais
    // comum nos modelos) e traseira em meia-cana, como nas máquinas reais
    const cw = chamferBox(2.56, 0.94, 0.9, M.paint, 0.08)
    cw.position.set(0, 0.29, -1.74)
    this.house.add(cw)
    // cantos verticais arredondados (a traseira é PLANA, como na foto)
    for (const sx of [-1, 1]) {
      const corner = cylinder(0.14, 0.14, 0.92, M.paint, 10)
      corner.position.set(sx * 1.24, 0.3, -2.16)
      this.house.add(corner)
    }
    // emenda horizontal da chapa do contrapeso (friso fundo nas laterais)
    for (const sx of [-1, 1]) {
      const seam = plate(0.02, 0.035, 0.9, M.paintDark)
      seam.position.set(sx * 1.302, 0.52, -1.72)
      this.house.add(seam)
    }
    const seamBack = plate(2.5, 0.035, 0.02, M.paintDark)
    seamBack.position.set(0, 0.52, -2.2)
    this.house.add(seamBack)
    // saia inferior inclinada para dentro (não deixa barro em cima)
    const cwBevel = chamferBox(2.3, 0.22, 0.5, M.paintDark, 0.06)
    cwBevel.position.set(0, -0.1, -1.92)
    this.house.add(cwBevel)
    const cwSkirt = chamferBox(2.42, 0.3, 0.62, M.paintDark, 0.12)
    cwSkirt.position.set(0, -0.06, -1.74)
    this.house.add(cwSkirt)
    // nervuras de reforço só na parte reta, não na curva
    for (const y of [0.02, 0.26, 0.5]) {
      const rib = plate(2.5, 0.05, 0.05, M.paintDark)
      rib.position.set(0, y, -2.16)
      this.house.add(rib)
    }
    // grade fina do radiador na face frontal da casa (antes era um bloco preto)
    {
      const grilleFrame = chamferBox(1.12, 0.52, 0.05, M.paintDark, 0.02)
      grilleFrame.position.set(-0.6, 0.42, 1.35)
      this.house.add(grilleFrame)
      const grille = louverPanel(1.0, 0.42, 8, M.steel)
      grille.position.set(-0.6, 0.42, 1.39)
      this.house.add(grille)
    }
    const cwPlate = plate(0.56, 0.26, 0.03, M.accent)
    cwPlate.position.set(0, 0.34, -2.18)
    this.house.add(cwPlate)
    // faixa de perigo (amarelo/preto) na base do contrapeso
    for (let k = 0; k < 7; k++) {
      const stripe = plate(0.34, 0.16, 0.04, k % 2 ? M.accent : M.paint)
      stripe.position.set(-1.05 + k * 0.35, 0.64, -2.18)
      stripe.rotation.z = 0.5
      this.house.add(stripe)
    }
    const tow = cylinder(0.08, 0.08, 0.3, M.steel, 8)
    tow.rotation.x = Math.PI / 2
    tow.position.set(0, 0.0, -2.3)
    this.house.add(tow)

    // adesivo de frota no contrapeso (número + nome) e na traseira
    for (const side of [-1, 1]) {
      const d = decalPlate(0.78, 0.39, '07', 'GARIMPO')
      if (!d) break
      d.position.set(side * 1.287, 0.34, -1.72)
      d.rotation.y = side * Math.PI * 0.5
      this.house.add(d)
    }

    // capô do motor
    const hood = chamferBox(1.34, 0.42, 1.36, M.paint, 0.1)
    hood.position.set(0.46, 0.96, -1.02)
    this.house.add(hood)
    const hoodTop = plate(1.26, 0.05, 1.28, M.paintDark)
    hoodTop.position.set(0.46, 1.18, -1.02)
    this.house.add(hoodTop)
    for (const sx of [-1, 1]) {
      const lv = louverPanel(1.12, 0.34, 6, M.dark)
      lv.rotation.y = Math.PI / 2
      lv.position.set(0.46 + sx * 0.68, 0.96, -1.02)
      this.house.add(lv)
    }
    const rearLv = louverPanel(0.95, 0.3, 4, M.dark)
    rearLv.position.set(0.46, 0.96, -1.71)
    this.house.add(rearLv)

    // escapamento com escudo térmico
    this.house.add(
      tube(
        [
          [0.9, 1.1, -1.35],
          [0.91, 1.55, -1.34],
          [0.92, 1.9, -1.3],
        ],
        0.075,
        M.dark,
      ),
    )
    // flange de base (assenta no capô) + escudo térmico preso ao tubo
    const exBase = cylinder(0.13, 0.15, 0.05, M.dark, 10)
    exBase.position.set(0.9, 1.15, -1.35)
    this.house.add(exBase)
    const exShield = cylinder(0.13, 0.13, 0.2, M.steelLight, 10)
    exShield.position.set(0.915, 1.52, -1.33)
    this.house.add(exShield)
    // braçadeira ligando o escudo ao capô (antes parecia uma xícara flutuando)
    for (const sz of [-1, 1]) {
      const brace = plate(0.03, 0.18, 0.09, M.dark)
      brace.position.set(0.915, 1.33, -1.33 + sz * 0.1)
      this.house.add(brace)
    }
    const exCap = cylinder(0.095, 0.085, 0.07, M.dark, 8)
    exCap.position.set(0.92, 1.93, -1.3)
    this.house.add(exCap)

    // filtro de ar (ciclone) + mangueira
    const airBody = chamferBox(0.46, 0.44, 0.56, M.paint, 0.05)
    airBody.position.set(-0.6, 1.0, -1.32)
    this.house.add(airBody)
    const airCap = chamferBox(0.5, 0.07, 0.6, M.dark, 0.02)
    airCap.position.set(-0.6, 1.24, -1.32)
    this.house.add(airCap)
    const airBase = chamferBox(0.5, 0.06, 0.6, M.paintDark, 0.02)
    airBase.position.set(-0.6, 0.79, -1.32)
    this.house.add(airBase)
    for (const sx of [-1, 1]) {
      const lug = plate(0.04, 0.1, 0.5, M.dark)
      lug.position.set(-0.6 + sx * 0.235, 1.0, -1.32)
      this.house.add(lug)
    }
    this.house.add(
      tube(
        [
          [-0.66, 1.14, -1.12],
          [-0.44, 1.05, -0.99],
          [-0.24, 1.0, -0.94],
        ],
        0.07,
        M.dark,
      ),
    )

    // tanque hidráulico, visor de nível e bocal
    const hydTank = chamferBox(0.5, 0.5, 0.9, M.paintDark, 0.05)
    hydTank.position.set(-1.0, 0.62, -0.42)
    this.house.add(hydTank)
    const sight = cylinder(0.05, 0.05, 0.34, M.steelLight, 6)
    sight.position.set(-1.27, 0.66, -0.1)
    sight.rotation.x = Math.PI / 2
    this.house.add(sight)
    boltRing(this.house, 0.16, 4, 0.026, 0.06, M.steelLight, 'y', [-1.0, 0.88, -0.42])

    // costados: emendas de chapa + adesivos
    for (const sx of [-1, 1]) {
      for (const zz of [-1.35, -0.62, 0.1]) {
        const seam = plate(0.02, 0.72, 0.05, M.paintDark)
        seam.position.set(sx * 1.26, 0.5, zz)
        this.house.add(seam)
      }
      const stripe = plate(0.03, 0.1, 1.6, M.accent)
      stripe.position.set(sx * 1.27, 0.34, -0.7)
      this.house.add(stripe)
      const livery = plate(0.03, 0.09, 2.5, M.cream)
      livery.position.set(sx * 1.275, 0.86, -0.35)
      this.house.add(livery)
    }
    const fuelCap = cylinder(0.11, 0.11, 0.07, M.steel, 8)
    fuelCap.position.set(-1.02, 0.9, -0.72)
    this.house.add(fuelCap)

    // ---- desgaste progressivo: manchas que só aparecem com o serviço
    for (let i = 0; i < 7; i++) {
      const side = i % 2 ? 1 : -1
      const b = wearBlob(M.dirt, 0.5 + (i % 3) * 0.16, 0.1, 0.4 + (i % 2) * 0.22, 0.06 * i)
      b.mesh.position.set(side * (TRACK_HALF_W + 0.32), 0.18, -1.4 + i * 0.5)
      this.root.add(b.mesh)
      this.wearBlobs.push(b)
    }
    for (let i = 0; i < 4; i++) {
      const b = wearBlob(M.dirt, 0.34, 0.09, 0.26, 0.12 + 0.13 * i)
      b.mesh.position.set(-0.35 + i * 0.24, 0.05, -0.6 + i * 0.1)
      this.bucketPivot.add(b.mesh)
      this.wearBlobs.push(b)
    }
    // sujeira de obra: barro acumulado no rodapé da casa e no contrapeso
    for (const sx of [-1, 1]) {
      const mud = plate(0.03, 0.16, 2.4, M.dirt)
      mud.position.set(sx * 1.285, 0.12, -0.55)
      this.house.add(mud)
      const mud2 = plate(0.03, 0.1, 0.9, M.dirt)
      mud2.position.set(sx * 1.29, 0.26, 0.5)
      this.house.add(mud2)
    }
    const mudRear = plate(2.2, 0.2, 0.04, M.dirt)
    mudRear.position.set(0, 0.02, -2.19)
    this.house.add(mudRear)

    // painel de acesso (direita) com fecho e dobradiças
    const panel = plate(0.03, 0.9, 1.1, M.paint)
    panel.position.set(1.27, 0.56, 0.15)
    this.house.add(panel)
    for (const zz of [-0.3, 0.6]) {
      const hinge = cylinder(0.03, 0.03, 0.12, M.dark, 6)
      hinge.position.set(1.29, 0.9, zz)
      this.house.add(hinge)
    }
    const latch = plate(0.05, 0.12, 0.1, M.steelLight)
    latch.position.set(1.3, 0.6, 0.42)
    this.house.add(latch)
    // adesivo de identificação (faixa clara + número)
    const decalBg = plate(0.02, 0.26, 0.62, M.steelLight)
    decalBg.position.set(1.29, 0.72, -0.05)
    this.house.add(decalBg)
    const decalMark = plate(0.02, 0.14, 0.2, M.dark)
    decalMark.position.set(1.305, 0.72, 0.12)
    this.house.add(decalMark)

    // central hidráulica (bloco de válvulas) com engates e mangueiras
    const valveBlock = chamferBox(0.44, 0.3, 0.34, M.steel, 0.03)
    valveBlock.position.set(0.5, 0.42, 0.92)
    this.house.add(valveBlock)
    for (let i = 0; i < 6; i++) {
      const fit = cylinder(0.035, 0.035, 0.1, M.steelLight, 6)
      fit.position.set(0.36 + (i % 3) * 0.13, 0.6, 0.86 + Math.floor(i / 3) * 0.13)
      this.house.add(fit)
    }
    const filterCan = cylinder(0.11, 0.11, 0.3, M.paintDark, 10)
    filterCan.rotation.z = Math.PI / 2
    filterCan.position.set(0.78, 0.5, 1.02)
    this.house.add(filterCan)

    // para-choque frontal + olhais de reboque
    const bumper = chamferBox(1.5, 0.22, 0.16, M.under, 0.04)
    bumper.position.set(0.15, 0.2, 1.36)
    this.house.add(bumper)
    for (const dx of [-0.42, 0.42]) {
      const eye = chamferBox(0.14, 0.16, 0.1, M.dark, 0.02)
      eye.position.set(0.15 + dx, 0.2, 1.44)
      this.house.add(eye)
    }

    // corrimão da plataforma: montantes + travessão em volta do capô
    {
      const railY = 0.44 + 0.62
      const posts: Array<[number, number]> = [
        [1.2, -1.9],
        [1.2, -0.95],
        [1.2, 0.05],
      ]
      for (const [px, pz] of posts) {
        const post = cylinder(0.032, 0.032, 0.66, M.dark, 8)
        post.position.set(px, 0.44 + 0.33, pz)
        this.house.add(post)
        const foot = cylinder(0.05, 0.05, 0.03, M.dark, 8)
        foot.position.set(px, 0.45, pz)
        this.house.add(foot)
      }
      // alça curta do lado esquerdo (acesso à plataforma)
      this.house.add(
        tube(
          [
            [-1.18, 0.78, -1.05],
            [-1.18, 1.16, -1.05],
            [-1.18, 1.16, -1.45],
            [-1.18, 0.78, -1.45],
          ],
          0.03,
          M.dark,
        ),
      )
      // travessão direito (do contrapeso até a frente)
      this.house.add(
        tube(
          [
            [1.2, railY, -1.9],
            [1.2, railY, -0.95],
            [1.2, railY, 0.05],
          ],
          0.032,
          M.dark,
        ),
      )
      // alças verticais de apoio na passarela direita (como na foto)
      for (const zz of [-1.42, -0.72]) {
        this.house.add(
          tube(
            [
              [1.2, 0.78, zz],
              [1.2, 1.42, zz],
              [1.14, 1.48, zz - 0.06],
            ],
            0.032,
            M.dark,
          ),
        )
      }
      // travessão ligando as duas alças no alto
      this.house.add(
        tube(
          [
            [1.2, 1.4, -1.42],
            [1.2, 1.4, -0.72],
          ],
          0.028,
          M.dark,
        ),
      )
      // escadinha de 2 degraus na traseira (acesso à plataforma)
      for (let k = 0; k < 2; k++) {
        const step = plate(0.34, 0.035, 0.13, M.walk)
        step.position.set(0.62, 0.16 + k * 0.28, -2.06)
        this.house.add(step)
      }
      const ladderSide = plate(0.035, 0.62, 0.035, M.dark)
      ladderSide.position.set(0.44, 0.36, -2.1)
      this.house.add(ladderSide)
      const ladderSide2 = ladderSide.clone()
      ladderSide2.position.x = 0.8
      this.house.add(ladderSide2)
    }

    // passarela + degraus no canto frontal direito
    const walk = treadPlate(0.56, 1.3, M.walk, M.steelLight)
    walk.position.set(1.0, 0.79, 0.62)
    this.house.add(walk)
    for (const zz of [0.74, 1.06]) {
      const rail = plate(0.05, 0.86, 0.05, U)
      rail.position.set(1.34, 0.42, zz)
      this.house.add(rail)
    }
    for (let k = 0; k < 3; k++) {
      const st = treadPlate(0.36, 0.28, M.walk, M.steelLight)
      st.position.set(1.36, 0.16 + k * 0.3, 0.9)
      this.house.add(st)
    }

    // corrimãos (passarela + teto)
    this.house.add(
      tube(
        [
          [1.22, 0.98, 0.02],
          [1.24, 1.44, 0.02],
          [1.24, 1.44, 1.24],
          [1.18, 0.98, 1.3],
        ],
        0.033,
        M.steel,
      ),
    )
    for (const zz of [-0.02, 0.62, 1.24]) {
      const post = cylinder(0.03, 0.03, 0.48, M.steel, 6)
      post.position.set(1.24, 1.2, zz)
      this.house.add(post)
    }

    // ============================================ 4. CABINE
    const cabX = -0.74
    const cabZ = 0.72
    const cab = operatorCab(1.06, 1.4, 1.64, M.paint, M.dark, M.glass, M.seat)
    cab.group.position.set(cabX, 0.72, cabZ)
    this.house.add(cab.group)
    const cabSkirt = chamferBox(1.14, 0.16, 1.7, M.paintDark, 0.03)
    cabSkirt.position.set(cabX, 0.68, cabZ)
    this.house.add(cabSkirt)
    const cabRoofPlate = plate(1.1, 0.06, 1.66, M.paint)
    cabRoofPlate.position.set(cabX, 0.72 + 1.4 + 0.1, cabZ)
    this.house.add(cabRoofPlate)
    const cabGutter = plate(1.14, 0.035, 1.7, M.accent)
    cabGutter.position.set(cabX, 0.72 + 1.4 + 0.065, cabZ)
    this.house.add(cabGutter)
    this.seatObj.position.set(cabX, 0.72 + 0.95, cabZ)
    this.house.add(this.seatObj)

    // faróis de trabalho no teto + giroflex
    for (const sx of [-1, 1]) {
      const lamp = workLight(M.dark, M.lamp, 0.1)
      lamp.position.set(cabX + sx * 0.3, 0.72 + 1.4 + 0.18, cabZ + 0.72)
      this.house.add(lamp)
    }
    const beacon = cylinder(0.075, 0.075, 0.14, M.lamp, 10)
    beacon.position.set(cabX + 0.34, 0.72 + 1.4 + 0.2, cabZ - 0.6)
    this.house.add(beacon)
    const antenna = cylinder(0.012, 0.012, 0.7, M.dark, 5)
    antenna.position.set(cabX + 0.44, 0.72 + 1.4 + 0.55, cabZ - 0.62)
    this.house.add(antenna)

    // farol de trabalho (spot) preso no teto da cabine
    {
      const light = new THREE.SpotLight(0xfff1cb, 0, 60, 0.68, 0.5, 1.15)
      light.position.set(cabX, 0.72 + 1.4 + 0.2, cabZ + 0.86)
      light.target.position.set(0, 0.2, 16)
      this.house.add(light)
      this.house.add(light.target)
      this.headlight = light
    }

    // ============================================ 5. LANÇA
    this.boomPivot.position.set(0.18, 1.02, 1.16)
    this.house.add(this.boomPivot)
    // pedestal do pé da lança: duas chapas em pé sobre o deck + tubo do pino
    for (const sx of [-1, 1]) {
      const cheek = plate(0.09, 0.62, 0.5, M.paint)
      cheek.position.set(0.18 + sx * 0.24, 0.71, 1.14)
      cheek.rotation.x = 0.06
      this.house.add(cheek)
      const gus = taperedBox(0.06, 0.34, 0.06, 0.1, 0.34, M.paintDark)
      gus.position.set(0.18 + sx * 0.29, 0.52, 1.3)
      gus.rotation.x = 0.5
      this.house.add(gus)
      boltRing(this.house, 0.12, 5, 0.02, 0.1, M.steelLight, 'x', [
        0.18 + sx * 0.3,
        0.9,
        1.14,
      ])
    }
    const footTube2 = cylinder(0.13, 0.13, 0.56, M.steel, 12)
    footTube2.rotation.z = Math.PI / 2
    footTube2.position.set(0.18, 1.02, 1.16)
    this.house.add(footTube2)

    // pé da lança: GARFO — duas chapas em pé, tubo de pino e gusset — em vez
    // do caixote maciço que estava ali (era o que dava cara de bloco bruto)
    for (const sx of [-1, 1]) {
      const cheek = chamferBox(0.075, 0.78, 0.46, M.paint, 0.02)
      cheek.position.set(sx * 0.2, -0.02, 0.08)
      this.boomPivot.add(cheek)
      // nervura de reforço na frente do garfo
      const rib = plate(0.06, 0.34, 0.3, M.paintDark)
      rib.position.set(sx * 0.2, -0.18, 0.34)
      rib.rotation.x = 0.62
      this.boomPivot.add(rib)
    }
    // costela entre as chapas (é o que fecha o garfo por dentro)
    const saddleBox = chamferBox(0.3, 0.42, 0.3, M.paint, 0.03)
    saddleBox.position.set(0, 0.02, -0.02)
    this.boomPivot.add(saddleBox)
    const crossTube = cylinder(0.1, 0.1, 0.36, M.steelLight, 10)
    crossTube.rotation.z = Math.PI / 2
    crossTube.position.set(0, -0.26, 0.2)
    this.boomPivot.add(crossTube)
    for (const sx of [-1, 1]) {
      const ear = plate(0.07, 0.62, 0.52, M.paint)
      ear.position.set(sx * 0.36, 0.0, 0.04)
      this.boomPivot.add(ear)
      const pin = cylinder(0.15, 0.15, 0.22, M.steelLight, 10)
      pin.rotation.z = Math.PI / 2
      pin.position.set(sx * 0.4, 0, 0)
      this.boomPivot.add(pin)
      boltRing(this.boomPivot, 0.1, 6, 0.022, 0.2, M.dark, 'x', [sx * 0.47, 0, 0])
    }
    const footTube = cylinder(0.11, 0.11, 0.74, M.steel, 10)
    footTube.rotation.z = Math.PI / 2
    footTube.position.set(0, -0.24, 0.24)
    this.boomPivot.add(footTube)

    // logotipo na lateral da lança (como as máquinas de obra têm)
    {
      const d = decalPlate(0.62, 0.31, '07', 'GARIMPO')
      if (d) {
        d.position.set(0.302, 0.12, 2.5)
        d.rotation.y = Math.PI * 0.5
        this.boomPivot.add(d)
        const d2 = decalPlate(0.62, 0.31, '07', 'GARIMPO')
        if (d2) {
          d2.position.set(-0.302, 0.12, 2.5)
          d2.rotation.y = -Math.PI * 0.5
          this.boomPivot.add(d2)
        }
      }
    }
    this.boomPivot.add(
      // lança: caixa funda no pé, afinando até a ponta, com o dorso em arco
      extrudedProfile(
        [
          [0.0, -0.52],
          [0.9, -0.68],
          [2.0, -0.76],
          [3.1, -0.7],
          [4.3, -0.52],
          [BOOM_LEN, -0.22],
          [BOOM_LEN, 0.2],
          [4.95, 0.36],
          [3.75, 0.56],
          [2.5, 0.66],
          [1.35, 0.64],
          [0.45, 0.52],
          [0.0, 0.4],
        ],
        0.66,
        M.paint,
      ),
    )
    // EMENDAS DE CHAPA: friso onde a chapa do dorso encontra as laterais.
    // Sem isso a lança lê como um bloco maciço em vez de aço soldado.
    {
      const topo: Array<[number, number]> = [
        [0.0, 0.4],
        [0.45, 0.52],
        [1.35, 0.64],
        [2.5, 0.66],
        [3.75, 0.56],
        [4.95, 0.36],
        [BOOM_LEN, 0.2],
      ]
      const ventre: Array<[number, number]> = [
        [0.0, -0.52],
        [0.9, -0.68],
        [2.0, -0.76],
        [3.1, -0.7],
        [4.3, -0.52],
        [BOOM_LEN, -0.22],
      ]
      const seam = (pts: Array<[number, number]>, x: number, w: number) => {
        for (let i = 0; i < pts.length - 1; i++) {
          const [z0, y0] = pts[i]
          const [z1, y1] = pts[i + 1]
          const len = Math.hypot(z1 - z0, y1 - y0)
          const strip = plate(w, 0.022, len - 0.02, M.paintDark)
          strip.position.set(x, (y0 + y1) / 2, (z0 + z1) / 2)
          strip.rotation.x = Math.atan2(y1 - y0, z1 - z0)
          if (Math.abs(x) > 0) strip.rotation.x = -strip.rotation.x
          this.boomPivot.add(strip)
        }
      }
      for (const sx of [-1, 1]) {
        seam(topo, sx * 0.322, 0.05)
        seam(ventre, sx * 0.322, 0.05)
      }
    }
    // chapa de reforço rente ao perfil (leitura de lança de máquina real)
    for (const sx of [-1, 1]) {
      const gusset = taperedBox(0.03, 0.86, 0.03, 0.28, 1.5, M.paintDark)
      gusset.position.set(sx * 0.285, -0.14, 0.75)
      this.boomPivot.add(gusset)
    }
    // adesivo + faixa de segurança
    const decal = plate(0.68, 0.2, 0.28, M.accent)
    decal.position.set(0, 0.5, 1.55)
    this.boomPivot.add(decal)
    // faixa pintada rente ao costado (antes era um disco solto voando fora da lança)
    for (const sx of [-1, 1]) {
      const stripe = plate(0.012, 0.1, 1.5, M.paintDark)
      stripe.position.set(sx * 0.332, 0.16, 3.5)
      this.boomPivot.add(stripe)
    }
    const chevron = plate(0.6, 0.1, 0.16, M.paintDark)
    chevron.position.set(0, 0.4, 3.7)
    chevron.rotation.x = -0.3
    this.boomPivot.add(chevron)

    // engates hidráulicos no pé e na ponta da lança (conectores com porca)
    for (let i = 0; i < 3; i++) {
      const dx = 0.26 + i * 0.075
      const fit = cylinder(0.045, 0.045, 0.09, M.steelLight, 8)
      fit.rotation.z = Math.PI / 2
      fit.position.set(dx - 0.03, 0.3, 0.5)
      this.boomPivot.add(fit)
      const nut = cylinder(0.055, 0.055, 0.03, M.steel, 6)
      nut.rotation.z = Math.PI / 2
      nut.position.set(dx - 0.03, 0.3, 0.56)
      this.boomPivot.add(nut)
    }
    // bloco de graxa com 4 saídas no pé da lança
    {
      const manifold = chamferBox(0.16, 0.12, 0.1, M.steel, 0.01)
      manifold.position.set(-0.26, 0.26, 0.62)
      this.boomPivot.add(manifold)
      for (let i = 0; i < 4; i++) {
        const out = cylinder(0.014, 0.014, 0.06, M.steelLight, 5)
        out.position.set(-0.3 + i * 0.028, 0.33, 0.62)
        this.boomPivot.add(out)
      }
    }

    // mangueiras hidráulicas correndo SOBRE O DORSO da lança, em feixe,
    // com trechos de luva espiral (é o que se vê na foto de referência)
    const DORSO = (z: number) => 0.42 + Math.sin(Math.min(1, z / BOOM_LEN) * Math.PI) * 0.3
    for (let i = 0; i < 3; i++) {
      const dx = -0.12 + i * 0.12
      this.boomPivot.add(
        tube(
          [
            [dx, 0.2, 0.06],
            [dx, DORSO(0.8) + 0.02, 0.8],
            [dx, DORSO(1.9) + 0.03, 1.9],
            [dx, DORSO(3.1) + 0.03, 3.1],
            [dx, DORSO(4.2) + 0.02, 4.2],
            [dx, DORSO(5.2) + 0.01, 5.2],
            [dx, 0.26, BOOM_LEN - 0.04],
          ],
          0.028,
          M.accent,
        ),
      )
    }
    // luvas espirais do feixe (anel segmentado, lê como protetor de mangueira)
    for (const zz of [1.35, 2.55, 3.75]) {
      const yy = DORSO(zz) + 0.05
      for (let k = 0; k < 7; k++) {
        const ring = cylinder(0.085, 0.085, 0.03, M.dark, 8)
        ring.rotation.x = Math.PI / 2
        ring.position.set(0, yy, zz + k * 0.045)
        this.boomPivot.add(ring)
      }
    }
    // grampos do feixe (abraçadeiras com parafuso)
    for (const zz of [0.9, 2.1, 3.3, 4.5]) {
      const yy = DORSO(zz) + 0.03
      const clamp = chamferBox(0.42, 0.05, 0.07, M.steel, 0.012)
      clamp.position.set(0, yy, zz)
      this.boomPivot.add(clamp)
      for (const sx of [-1, 1]) {
        const bolt = cylinder(0.017, 0.017, 0.06, M.steelLight, 6)
        bolt.rotation.x = Math.PI / 2
        bolt.position.set(sx * 0.19, yy + 0.03, zz)
        this.boomPivot.add(bolt)
      }
    }
    // chapa hexagonal de reforço nas laterais (marca registrada da lança real)
    for (const sx of [-1, 1]) {
      const hex = new THREE.Shape()
      const rr = 1.05
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2 + Math.PI / 6
        const px = Math.cos(a) * rr * 0.62
        const py = Math.sin(a) * rr * 0.5
        if (k === 0) hex.moveTo(px, py)
        else hex.lineTo(px, py)
      }
      hex.closePath()
      const hexGeo = new THREE.ExtrudeGeometry(hex, {
        depth: 0.012,
        bevelEnabled: false,
        curveSegments: 1,
      })
      hexGeo.rotateY(Math.PI / 2)
      const hexMesh = new THREE.Mesh(hexGeo, M.paintDark)
      hexMesh.position.set(sx * 0.336, -0.1, 2.75)
      hexMesh.rotation.x = 0.06
      this.boomPivot.add(hexMesh)
    }
    // barriga de mangueira no pé da lança (onde elas dobram)
    for (let i = 0; i < 3; i++) {
      const dx = 0.26 + i * 0.075
      this.house.add(
        tube(
          [
            [0.44 + i * 0.05, 0.5, 1.02],
            [0.46 + i * 0.05, 0.42, 1.1],
            [0.44 + i * 0.05, 0.3, 1.22],
            [dx + 0.05, 0.24, 1.26],
          ],
          0.028,
          M.accent,
        ),
      )
    }
    const boomLamp = workLight(M.dark, M.lamp, 0.15)
    boomLamp.position.set(0.3, 0.44, 0.72)
    boomLamp.rotation.x = 0.5
    this.boomPivot.add(boomLamp)

    // orelhas dos dois cilindros de elevação, soldadas na barriga da lança
    for (const sx of [-1, 1]) {
      const earPlate = plate(0.06, 0.34, 0.5, M.paintDark)
      earPlate.position.set(sx * 0.3, -0.42, 2.1)
      earPlate.rotation.x = -0.28
      this.boomPivot.add(earPlate)
      const earPin = cylinder(0.06, 0.06, 0.16, M.steelLight, 8)
      earPin.rotation.z = Math.PI / 2
      earPin.position.set(sx * 0.3, -0.5, 2.2)
      this.boomPivot.add(earPin)
    }
    // chapa de reforço no pé da lança (onde a máquina sofre mais esforço)
    for (const sx of [-1, 1]) {
      const boot = plate(0.05, 0.5, 0.62, M.paintDark)
      boot.position.set(sx * 0.32, -0.18, 0.42)
      this.boomPivot.add(boot)
      for (const zz of [0.22, 0.62]) {
        const bolt = cylinder(0.022, 0.022, 0.07, M.steelLight, 6)
        bolt.rotation.z = Math.PI / 2
        bolt.position.set(sx * 0.35, -0.05, zz)
        this.boomPivot.add(bolt)
      }
    }

    // topo da lança: orelha do cilindro do braço
    const boomEar = chamferBox(0.38, 0.3, 0.46, M.paintDark, 0.04)
    boomEar.position.set(0, 0.4, BOOM_LEN - 0.7)
    this.boomPivot.add(boomEar)

    // ============================================ 6. BRAÇO
    this.stickPivot.position.set(0, 0, BOOM_LEN)
    this.boomPivot.add(this.stickPivot)
    const joint = cylinder(0.17, 0.17, 0.6, M.steel, 12)
    joint.rotation.z = Math.PI / 2
    this.stickPivot.add(joint)
    // flange do pino com parafusos aparentes
    for (const sx of [-1, 1]) {
      const flange = cylinder(0.21, 0.21, 0.035, M.steel, 14)
      flange.rotation.z = Math.PI / 2
      flange.position.x = sx * 0.3
      this.stickPivot.add(flange)
      boltRing(this.stickPivot, 0.16, 6, 0.016, 0.34, M.dark, 'x', [sx * 0.3, 0, 0])
    }
    boltRing(this.stickPivot, 0.12, 8, 0.022, 0.63, M.dark, 'x', [0, 0, 0])

    this.stickPivot.add(
      extrudedProfile(
        [
          [0.0, -0.34],
          [0.5, -0.46],
          [1.5, -0.38],
          [STICK_LEN, -0.2],
          [STICK_LEN, 0.14],
          [1.7, 0.3],
          [0.55, 0.4],
          [0.0, 0.34],
        ],
        0.6,
        M.paint,
      ),
    )
    // orelha do cilindro da caçamba (berço soldado no dorso do braço)
    const stickEar = chamferBox(0.36, 0.3, 0.5, M.paintDark, 0.03)
    stickEar.position.set(0, 0.26, STICK_LEN - 1.3)
    this.stickPivot.add(stickEar)
    for (const sx2 of [-1, 1]) {
      const earPlate = plate(0.05, 0.26, 0.34, M.paintDark)
      earPlate.position.set(sx2 * 0.16, 0.35, STICK_LEN - 1.3)
      this.stickPivot.add(earPlate)
    }
    const earPin = cylinder(0.05, 0.05, 0.4, M.steelLight, 8)
    earPin.rotation.z = Math.PI / 2
    earPin.position.set(0, 0.35, STICK_LEN - 1.3)
    this.stickPivot.add(earPin)
    for (let i = 0; i < 2; i++) {
      const dx = -0.24 - i * 0.07
      this.stickPivot.add(
        tube(
          [
            [dx, 0.06, -0.18],
            [dx, 0.28, 0.5],
            [dx - 0.02, 0.24, 1.5],
            [dx - 0.03, 0.18, STICK_LEN - 0.24],
          ],
          0.028,
          M.accent,
        ),
      )
    }
    for (const zz of [0.7, 1.7, 2.5]) {
      const clamp = chamferBox(0.06, 0.04, 0.07, M.accent, 0.01)
      clamp.position.set(-0.26, 0.26, zz)
      this.stickPivot.add(clamp)
    }

    // ============================================ 7. CAÇAMBA (equipamento de trabalho)
    this.buildGear()

    // ============================================ 8. HIDRÁULICA
    for (const side of [-1, 1]) {
      const foot = chamferBox(0.16, 0.3, 0.34, M.paintDark, 0.03)
      foot.position.set(side * 0.58, 0.2, 1.28)
      this.house.add(foot)
      this.addCylinder(
        this.anchor(this.house, side * 0.58, 0.34, 1.28),
        this.anchor(this.boomPivot, side * 0.34, 0.3, 2.32),
        0.17,
      )
    }
    // berço do cilindro do braço, soldado no dorso da lança
    for (const sx of [-1, 1]) {
      const saddle = plate(0.055, 0.3, 0.42, M.paintDark)
      saddle.position.set(sx * 0.16, 0.36, BOOM_LEN - 0.74)
      saddle.rotation.x = 0.18
      this.boomPivot.add(saddle)
    }
    const saddlePin = cylinder(0.055, 0.055, 0.4, M.steelLight, 8)
    saddlePin.rotation.z = Math.PI / 2
    saddlePin.position.set(0, 0.44, BOOM_LEN - 0.72)
    this.boomPivot.add(saddlePin)
    // laço de mangueira na ponta da lança (segue para o cilindro do braço)
    for (let i = 0; i < 3; i++) {
      const dx = -0.12 + i * 0.12
      this.boomPivot.add(
        tube(
          [
            [dx, 0.26, BOOM_LEN - 0.3],
            [dx * 1.4, 0.42, BOOM_LEN - 0.1],
            [dx * 1.5, 0.5, BOOM_LEN + 0.08],
          ],
          0.026,
          M.accent,
        ),
      )
    }
    this.addCylinder(
      this.anchor(this.boomPivot, 0, 0.44, BOOM_LEN - 0.72),
      this.anchor(this.stickPivot, 0, 0.4, 0.68),
      0.15,
    )
    this.addCylinder(
      this.anchor(this.stickPivot, 0, 0.35, STICK_LEN - 1.3),
      this.hlinkEnd,
      0.12,
    )

    this.root.updateMatrixWorld(true)
    this.updateCylinders()
  }

  /**
   * Equipamento de trabalho: caçamba, olhal, ponta e o 4-barras. É o mesmo no
   * modelo de código e no GLB — a caçamba é a peça que abre o chão e recebe a
   * terra granular, então ela não vem de fora.
   */
  private buildGear() {
    // pontos de mordida da pá de código; o GLB substitui pelos medidos da malha
    this.bitePoints = Excavator.BOTTOM.map(([x, y, z]) => new THREE.Vector3(x, y, z))
    // ============================================ 7. CAÇAMBA
    // a caçamba do modelo tem prioridade: é ela que tem a boca virada para o
    // motorista, do jeito que o modelo foi desenhado
    const doModelo = this.rig?.bucket
    if (doModelo) {
      this.bucketPivot = doModelo as THREE.Group
    } else {
      this.bucketPivot.position.copy(this.stickTip)
      this.stickPivot.add(this.bucketPivot)
      this.bucketPivot.add(bucketShell(1.3, M.bucket, M.steel, 5, M.steel))
    }


    // ================================= 7b. LIGAÇÃO DE 4 BARRAS (H-LINK)
    // É o mecanismo que toda escavadeira tem na ponta do braço: o cilindro da
    // caçamba empurra a ponta do H-link, o H-link gira no pino do braço e os
    // dois tirantes (dog bone) levam o movimento ao olhal da caçamba.
    // Sem isso a caçamba parece pendurada por um cabo.
    this.buildBucketLinkage()
    // olhal (duas orelhas) onde os tirantes pegam a caçamba — só na caçamba
    // procedural; a do modelo já tem as orelhas dela
    for (const dx of this.rig?.bucket ? [] : [-0.13, 0.13]) {
      const lug = plate(0.05, 0.34, 0.3, M.paintDark)
      lug.position.set(dx, 0.36, -0.3)
      lug.rotation.x = 0.5
      this.bucketPivot.add(lug)
      const boss = cylinder(0.062, 0.062, 0.05, M.steel, 10)
      boss.rotation.z = Math.PI / 2
      boss.position.set(dx, 0.47, -0.34)
      this.bucketPivot.add(boss)
    }
    if (!this.rig?.bucket) {
      const lugPin = cylinder(0.045, 0.045, 0.3, M.steelLight, 8)
      lugPin.rotation.z = Math.PI / 2
      lugPin.position.set(0, 0.47, -0.34)
      this.bucketPivot.add(lugPin)
    }
    // onde a pá encosta no chão: no modelo de código, o ponto fixo; no GLB, o
    // centro do fundo da caçamba medido da malha dele
    if (this.rig?.tip) {
      this.tipObj.position.copy(this.rig.tip)
      if (this.rig.bite?.length) this.bitePoints = this.rig.bite
      const pk = this.rig.pocket
      if (pk) {
        this.pocket.c.copy(pk.c)
        this.pocket.r.copy(pk.r)
        this.pocket.n.copy(pk.n)
        this.pocket.o.copy(pk.o)
      }
    } else {
      this.tipObj.position.set(0, -1.04, 0.94)
    }
    this.bucketPivot.add(this.tipObj)

    this.root.updateMatrixWorld(true)
  }

  // --------------------------------------------------------------- queries
  private tmpV = new THREE.Vector3()
  private v1 = new THREE.Vector3()
  private v2 = new THREE.Vector3()

  get tipWorld(): THREE.Vector3 {
    this.root.updateMatrixWorld(true)
    return this.tipObj.getWorldPosition(this.tmpV.clone())
  }

  get seatWorld(): THREE.Vector3 {
    this.root.updateMatrixWorld(true)
    return this.seatObj.getWorldPosition(this.tmpV.clone())
  }

  get cabWorld(): THREE.Vector3 {
    return this.seatWorld
  }

  get position(): THREE.Vector3 {
    return new THREE.Vector3(this.x, this.root.position.y, this.z)
  }

  get rpm(): number {
    const base = 0.16 + (Math.abs(this.trackL) + Math.abs(this.trackR)) / 6.4
    return Math.min(1, base + (this.digging ? 0.2 : 0) + this.load * 0.1)
  }

  get hydraulicIntensity(): number {
    return Math.min(1, this.jointActivity)
  }

  get loadWeight(): number {
    return this.load * CAPACITY_M3 * this.mixDensity
  }

  get mixDensity(): number {
    const total = this.mix[0] + this.mix[1] + this.mix[2]
    if (total <= 0.0001) return LAYERS[0].density
    return (
      (this.mix[0] * LAYERS[0].density +
        this.mix[1] * LAYERS[1].density +
        this.mix[2] * LAYERS[2].density) /
      total
    )
  }

  get mixCohesion(): number {
    const total = this.mix[0] + this.mix[1] + this.mix[2]
    if (total <= 0.0001) return LAYERS[0].cohesion
    return (
      (this.mix[0] * LAYERS[0].cohesion +
        this.mix[1] * LAYERS[1].cohesion +
        this.mix[2] * LAYERS[2].cohesion) /
      total
    )
  }

  refuel() {
    this.fuel = 1
  }

  /** farol de trabalho: forte à noite, suave na chuva, apagado de dia */
  setLights(night: boolean, rain = false) {
    this.headlight.intensity = night ? 350 : rain ? 60 : 0
  }

  // --------------------------------------------------------------- update
  update(dt: number, input: Input) {
    this.cmdArm = input.arm
    this.cmdBucket = input.bucketCmd
    this.events.cut = 0
    this.events.dump = 0
    this.events.spill = 0

    if (this.fuel <= 0.001) {
      dt = 0
    } else {
      this.fuel = Math.max(0, this.fuel - (0.00022 + this.rpm * 0.0011 + (this.digging ? 0.0004 : 0)) * dt)
    }
    this.hours += dt / 3600
    this.condition = Math.max(0.2, this.condition - 0.00002 * this.rpm * dt)

    this.updateTracks(dt, input)

    // ---- giro da casa
    const loadFactor = (1 - 0.4 * this.load) * (0.75 + 0.25 * this.condition)
    this.prevSwing = this.swing
    // giro com inércia: a casa de 21 t não para na hora
    const swingTarget = input.swing * 0.42 * loadFactor * (this.stability < 0.3 ? 0.5 : 1)
    this.swingVel += (swingTarget - this.swingVel) * Math.min(1, dt * 2.2)
    if (Math.abs(this.swingVel) > 0.002) this.swing += this.swingVel * dt
    this.house.rotation.y = this.swing
    this.swingRate = Math.abs(this.swing - this.prevSwing) / Math.max(dt, 1e-4)

    // ---- hidráulica
    const digging = this.isDigging()
    this.digging = digging
    const stall = digging ? 0.55 : 1

    const before = this.boom + this.stick + this.bucket
    // vazão compartilhada: mexer em duas funções ao mesmo tempo deixa as duas mais lentas
    let active = 0
    if (Math.abs(input.arm.y) > 0.15) active++
    if (Math.abs(input.arm.x) > 0.15) active++
    if (Math.abs(input.bucketCmd) > 0.15) active++
    if (Math.abs(input.swing) > 0.15) active++
    const flow = 1 / (1 + 0.42 * Math.max(0, active - 1))
    const bite = Math.min(1, this.bottomPen / 0.3)
    const rate = loadFactor * stall * flow * (1 - 0.88 * bite)
    const [bMin, bMax] = this.limits.boom
    const [sMin, sMax] = this.limits.stick
    const [kMin, kMax] = this.limits.bucket
    this.boom = this.moveJoint(this.boom, input.arm.y, 0.36, dt, bMin, bMax, rate)
    this.stick = this.moveJoint(this.stick, -input.arm.x, 0.48, dt, sMin, sMax, rate)
    this.bucket = this.moveJoint(this.bucket, input.bucketCmd, 1.25, dt, kMin, kMax, rate)
    this.jointActivity =
      (Math.abs(this.boom + this.stick + this.bucket - before) / Math.max(dt, 1e-4)) * 1.6 +
      Math.abs(input.swing) * 0.5

    this.applyPose()
    this.solveLinkage()
    // animação própria do modelo (esteira rolando)

    this.placeOnGround(false)
    this.updateStability(dt)
    this.updateCylinders()
    this.escapamento?.update(dt, this.rpm)
    this.updateSoil(dt, digging)
    this.updatePile(dt)

    // desgaste: cresce com o serviço (andar + escavar), satura em 1
    const work = Math.min(1, Math.abs(this.speed) / 3.2) * 0.6 + (this.digging ? 0.55 : 0)
    this.wear = Math.min(1, this.wear + dt * work * 0.012)
    applyWear(this.wearBlobs, this.wear)

    this.grains?.setFill(this.load, this.bucketPivot)
    // o que escorreu pela boca some da carga da máquina (nada de HUD mentindo)
    if (this.grains && this.grains.escaped > 0) {
      this.load = Math.max(0, this.load - this.grains.escaped / this.capacity)
      this.grains.escaped = 0
    }
  }

  // --------------------------------------------------------------- esteiras
  private updateTracks(dt: number, input: Input) {
    const track = input.track
    const layer = LAYERS[this.terrain.layerAt(this.x, this.z)]
    const h = this.terrain.heightAt(this.x, this.z)
    const wet = h < this.terrain.waterLevel + 0.9
    const slope = this.terrain.slopeAt(this.x, this.z)

    let grip = layer.friction
    grip *= wet ? 0.5 : 1
    grip *= 1 - 0.4 * this.terrain.wetness
    grip *= THREE.MathUtils.clamp(1 - slope * 0.9, 0.35, 1)
    grip *= 1 - 0.55 * this.sink
    grip = Math.max(0.12, grip)

    const leftTarget = (track.y + track.x * 0.55) * 3.0 * grip
    const rightTarget = (track.y - track.x * 0.55) * 3.0 * grip
    const maxDelta = (1.4 + 2.4 * grip) * dt
    this.trackL += THREE.MathUtils.clamp(leftTarget - this.trackL, -maxDelta, maxDelta)
    this.trackR += THREE.MathUtils.clamp(rightTarget - this.trackR, -maxDelta, maxDelta)

    const v = (this.trackL + this.trackR) / 2
    const yawRate = (this.trackR - this.trackL) / (TRACK_HALF_W * 2.6)
    this.yaw += yawRate * dt
    this.speed = v

    this.x += Math.sin(this.yaw) * v * dt
    this.z += Math.cos(this.yaw) * v * dt
    const lim = this.terrain.size / 2 - 6
    this.x = THREE.MathUtils.clamp(this.x, -lim, lim)
    this.z = THREE.MathUtils.clamp(this.z, -lim, lim)

    // patinação e atolamento
    const demand = Math.max(Math.abs(leftTarget), Math.abs(rightTarget)) / 3
    const achieved = (Math.abs(this.trackL) + Math.abs(this.trackR)) / 6
    this.slipping = demand - achieved > 0.28 && demand > 0.15
    const digging = this.slipping && Math.abs(v) < 1.2
    this.sink = THREE.MathUtils.clamp(this.sink + (digging ? 0.5 : -0.22) * dt, 0, 1)

    if (this.sink > 0.8 && Math.abs(v) < 0.3) this.stuckTimer += dt
    else this.stuckTimer = Math.max(0, this.stuckTimer - dt * 0.5)
    this.stuck = this.stuckTimer > 1.2

    // reverter ajuda a sair
    if (this.stuck && track.y < -0.2) this.sink = Math.max(0, this.sink - 0.45 * dt)

    // esteiras visuais acompanham o deslocamento
    if (this.beltL) this.beltL.advance(this.trackL * dt)
    if (this.beltR) this.beltR.advance(this.trackR * dt)

    // sulcos no terreno
    this.rutTimer += dt
    if (this.rutTimer > 0.12 && Math.abs(v) > 0.15) {
      this.rutTimer = 0
      const rightX = -Math.cos(this.yaw)
      const rightZ = Math.sin(this.yaw)
      const depth = 0.055 + 0.06 * this.sink * (1 + 0.9 * this.terrain.wetness)
      for (const side of [-1, 1]) {
        // seção dianteira e traseira de cada esteira (a sapata pega em cheio)
        for (const along of [-1.35, 0, 1.35]) {
          const rx = this.x + rightX * side * TRACK_HALF_W + Math.sin(this.yaw) * along
          const rz = this.z + rightZ * side * TRACK_HALF_W + Math.cos(this.yaw) * along
          this.terrain.rut(rx, rz, 0.58, depth, 1)
          // a esteira passou por cima: a terra solta compacta aqui
          this.grains?.compactAt(rx, rz, 0.85)
        }
      }
    }
  }

  /** monte à frente da caçamba: cresce raspando, assenta quando levanta */
  private updatePile(dt: number) {
    this.pushTimer = Math.max(0, this.pushTimer - dt)
    const tip = this.tipWorld
    const ground = this.terrain.heightAt(tip.x, tip.z)
    const high = tip.y > ground + 0.4
    if (this.pushTimer > 0 && !high && this.bulk > 0.001) {
      this.root.updateMatrixWorld()
      const local = this.root.worldToLocal(this.pileTmp.copy(tip))
      const a = THREE.MathUtils.clamp(this.bulk / this.bulkCap, 0, 1)
      this.pile.setAmount(a, this.pileLayer)
      this.pile.place(local.x, 0.02, local.z - 0.06, 0.7 + a * 0.3)
    } else if (this.bulk > 0.001) {
      const dv = Math.min(this.bulk, this.bulk * 2.4 * dt + 0.004)
      this.bulk -= dv
      this.pile.setAmount(THREE.MathUtils.clamp(this.bulk / this.bulkCap, 0, 1), this.pileLayer)
      const rx = Math.cos(this.yaw) * 0.55
      const rz = -Math.sin(this.yaw) * 0.55
      for (const k of [-1, 0, 1]) {
        this.terrain.addMaterial(tip.x + rx * k, tip.z + rz * k, 1.0, dv / 3)
      }
      if (this.bulk < 0.002) {
        this.bulk = 0
        this.pile.setAmount(0, this.pileLayer)
      }
    } else {
      this.pile.setAmount(0, this.pileLayer)
    }
  }

  private moveJoint(
    current: number,
    cmd: number,
    rate: number,
    dt: number,
    min: number,
    max: number,
    factor: number,
  ) {
    const delta = cmd * rate * factor * dt
    return THREE.MathUtils.clamp(current + delta, min, max)
  }

  /** pontos do FUNDO da caçamba de código (frame do pino): o corpo dela morde */
  static readonly BOTTOM: Array<[number, number, number]> = [
    [-0.18, -0.88, 0.1],
    [0.18, -0.88, 0.1],
    [-0.42, -1.0, 0.44],
    [0.42, -1.0, 0.44],
    [0, -1.04, 0.44],
    [-0.4, -1.02, 0.78],
    [0.4, -1.02, 0.78],
    [0, -0.94, 1.02],
  ]
  private bottomPen = 0
  private sTmp = new THREE.Vector3()

  private isDigging(): boolean {
    const tip = this.tipWorld
    const ground = this.terrain.heightAt(tip.x, tip.z)
    // Corta apenas se o operador está fechando a caçamba / puxando a lança
    // E a ponta está descendo. Levantar o braço não escava — senão o jogador
    // nunca conseguiria sair do buraco que acabou de abrir.
    const rising = tip.y > this.prevTipY + 0.002
    this.prevTipY = tip.y
    const intent = (this.cmdBucket > 0.1 || this.cmdArm.x > 0.1) && !rising
    // a caçamba morde com o CORPO: basta o fundo entrar no chão
    let deep = 0
    for (const p of this.bitePoints) {
      this.sTmp.copy(p).applyMatrix4(this.bucketPivot.matrixWorld)
      const pen = this.terrain.heightAt(this.sTmp.x, this.sTmp.z) - this.sTmp.y
      if (pen > deep) deep = pen
    }
    this.bottomPen = deep
    // caçamba cheia continua abrindo o chão (senão ela afunda na terra),
    // mas o material excedente é empurrado para o lado em vez de entrar
    return (tip.y < ground - 0.02 || deep > 0.03) && this.bucket > -0.2 && intent
  }

  private updateSoil(dt: number, digging: boolean) {
    const tip = this.tipWorld
    const ground = this.terrain.heightAt(tip.x, tip.z)
    const penetration = ground - tip.y
    this.stalled = digging && penetration > 0.5

    if (digging && (penetration > 0.02 || this.bottomPen > 0.03)) {
      const layerIdx = this.terrain.layerAt(tip.x, tip.z)
      // o fundo da caçamba abre o chão exatamente onde ele encosta: a terra sai
      // do caminho e a pá NUNCA aparece enterrada
      let removed = 0
      for (const p of this.bitePoints) {
        this.sTmp.copy(p).applyMatrix4(this.bucketPivot.matrixWorld)
        const pen = this.terrain.heightAt(this.sTmp.x, this.sTmp.z) - this.sTmp.y
        if (pen > 0.015) {
          // a terra sai alguns centímetros por quadro: dá para ver a pá
          // "raspando" em vez de o chão sumir de uma vez
          const d = Math.min(pen + 0.06, 0.3)
          removed += this.terrain.cut(this.sTmp.x, this.sTmp.z, 0.72, d)
        }
      }
      if (removed <= 0) {
        const bite = Math.min(penetration, 0.55)
        const rate = 0.11 * (0.35 + bite * 1.5)
        removed = this.terrain.cut(tip.x, tip.z, 1.1, rate * dt)
      }
      if (removed > 0) {
        this.burstAcc += dt
        if (this.grains && this.burstAcc > 0.07) {
          this.burstAcc = 0
          this.grains.burst(tip, 3, 1.7)
        }
        this.events.cut += removed
        const room = Math.max(0, 1 - this.load)
        const take = Math.min(removed, room * this.capacity)
        this.mix[layerIdx] += take
        this.load = Math.min(1, this.load + take / this.capacity)
        // caçamba cheia: o que sobra é empurrado para os lados (vira leira)
        const excess = removed - take
        if (excess > 0.001 && this.load > 0.985) {
          const rx = Math.cos(this.yaw) * 1.15
          const rz = -Math.sin(this.yaw) * 1.15
          for (const k of [-1, 1]) {
            this.terrain.addMaterial(tip.x + rx * k, tip.z + rz * k, 0.75, excess * 0.5)
          }
        }
        // raspando com a máquina andando: a terra vai se acumulando à frente
        const rolling = (Math.abs(this.trackL) + Math.abs(this.trackR)) / 2
        if (rolling > 0.25) {
          this.bulk = Math.min(this.bulkCap, this.bulk + removed * 0.8)
          this.pileLayer = layerIdx
          this.pushTimer = 0.9
        }
      }
    }

    // derramamento: inclinação da caçamba + giro brusco (coesão segura o material)
    const exposure = Math.max(0, 0.18 - this.bucket) / 0.18
    const loose = 1 - this.mixCohesion
    if (this.load > 0.12 && exposure > 0) {
      const spill = exposure * loose * 0.55 * dt * this.capacity
      this.spill(spill)
    }
    if (this.load > 0.5 && this.swingRate > 0.26) {
      const spill = this.swingRate * loose * 0.06 * dt * this.capacity
      this.spill(spill)
    }

    // despejo
    if (this.bucket < -0.35 && this.load > 0.02) {
      const volume = Math.min(this.load * this.capacity, 4.2 * dt) * 0.9
      this.events.dump += volume
      this.emitDirt(volume)
      this.terrain.addMaterial(tip.x, tip.z, 1.7, volume)
      this.load = Math.max(0, this.load - volume / this.capacity)
      if (this.load < 0.02) this.mix = [0, 0, 0]
    }
  }

  private spill(volume: number) {
    if (volume <= 0 || this.load <= 0) return
    const tip = this.tipWorld
    this.events.spill += volume
    this.emitDirt(volume)
    this.terrain.addMaterial(tip.x, tip.z, 1.0, volume)
    this.load = Math.max(0, this.load - volume / this.capacity)
  }

  /**
   * Estabilidade real: centro de massa da máquina (21,5 t) + carga na caçamba.
   * Se a resultante sai do polígono de apoio, a máquina inclina e avisa.
   */
  private updateStability(dt: number) {
    const tip = this.tipWorld
    const dx = tip.x - this.x
    const dz = tip.z - this.z
    const c = Math.cos(-this.yaw)
    const s = Math.sin(-this.yaw)
    const lx = dx * c - dz * s
    const lz = dx * s + dz * c
    const loadT = this.loadWeight / 1000
    const m = this.massT + loadT
    const comX = (loadT * lx) / m
    const comZ = (loadT * lz - this.massT * 1.05) / m
    // a inclinação do terreno desloca o centro de massa: é o que tomba escavadeira
    const useX = Math.abs(comX) / 1.5 + Math.abs(this.quadRoll) * 1.15
    const useZ = Math.abs(comZ) / 2.1 + Math.abs(this.quadPitch) * 0.85
    const use = Math.max(useX, useZ)
    this.stability = THREE.MathUtils.clamp(1 - (use - 0.45) * 1.7, 0, 1)
    const tx =
      THREE.MathUtils.clamp((comX / 1.5) * 0.09, -0.1, 0.1) + this.quadRoll * 0.22
    const tz =
      THREE.MathUtils.clamp((comZ / 2.1) * 0.07, -0.08, 0.08) - this.quadPitch * 0.2
    const k = Math.min(1, dt * 3)
    this.leanX += (tx - this.leanX) * k
    this.leanZ += (tz - this.leanZ) * k
  }

  /** solta torrões de verdade na boca da caçamba */
  private emitDirt(volume: number) {
    if (!this.grains) return
    this.pushVec.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)).multiplyScalar(this.speed * 0.5)
    this.grains.release(volume, this.tipWorld, this.pushVec, this.bucketPivot)
  }

  private updateCylinders() {
    for (const c of this.cylinders) c.update()
  }

  // ------------------------------------------------- ligação da caçamba
  /**
   * Monta o H-link (no pino do braço) e os dois tirantes. A geometria é
   * resolvida por interseção de círculos a cada quadro: dado o ângulo da
   * caçamba, acha onde a ponta do H-link tem que estar para o tirante de
   * comprimento fixo encaixar no olhal — é o mesmo 4-barras da máquina real.
   */
  private buildBucketLinkage() {
    const u = this.stickTip.clone().normalize()
    // "para cima" no plano do braço (perpendicular a u)
    const n = new THREE.Vector3(0, u.z, -u.y)
    this.hPivot.copy(this.stickTip).addScaledVector(u, -0.46).addScaledVector(n, 0.2)
    this.lastLink = null
    this.hlink.position.copy(this.hPivot)
    this.stickPivot.add(this.hlink)

    for (const dx of [-0.115, 0.115]) {
      const arm = chamferBox(0.048, 0.16, this.hLinkLen - 0.02, M.paint, 0.02)
      arm.position.set(dx, 0, this.hLinkLen / 2)
      this.hlink.add(arm)
      for (const zz of [0.03, this.hLinkLen - 0.02]) {
        const boss = cylinder(0.075, 0.075, 0.056, M.steel, 10)
        boss.rotation.z = Math.PI / 2
        boss.position.set(dx, 0, zz)
        this.hlink.add(boss)
      }
    }
    // alma central: é o que dá a forma de "H"
    const web = chamferBox(0.2, 0.1, 0.13, M.paint, 0.02)
    web.position.set(0, 0, this.hLinkLen * 0.52)
    this.hlink.add(web)
    const spacer = cylinder(0.05, 0.05, 0.27, M.steelLight, 8)
    spacer.rotation.z = Math.PI / 2
    spacer.position.set(0, 0, this.hLinkLen - 0.02)
    this.hlink.add(spacer)

    // pino do H-link no braço
    const pivotPin = cylinder(0.055, 0.055, 0.42, M.steelLight, 8)
    pivotPin.rotation.z = Math.PI / 2
    pivotPin.position.copy(this.hPivot)
    this.stickPivot.add(pivotPin)

    // tirantes (dog bone): barra chata com dois olhais
    for (const dx of [-0.115, 0.115]) {
      const gp = new THREE.Group()
      gp.position.x = dx
      const bar = chamferBox(0.045, 0.11, this.sideLinkLen, M.paint, 0.02)
      bar.position.z = this.sideLinkLen / 2
      gp.add(bar)
      for (const zz of [0.035, this.sideLinkLen - 0.035]) {
        const eye = cylinder(0.062, 0.062, 0.056, M.steel, 8)
        eye.rotation.z = Math.PI / 2
        eye.position.set(0, 0, zz)
        gp.add(eye)
      }
      this.stickPivot.add(gp)
      this.sideLinks.push(gp)
    }

    // ponta do H-link é o berço do cilindro (o cilindro segue ela sozinho)
    this.stickPivot.add(this.hlinkEnd)
    this.solveLinkage()
  }

  private solveLinkage() {
    if (!this.sideLinks.length) return
    // olhal da caçamba levado para o frame do braço (usa a rotação real do pino)
    const phi = this.bucketPivot.rotation.x
    const cos = Math.cos(phi)
    const sin = Math.sin(phi)
    const lugY = this.stickTip.y + this.lugLocal.y * cos - this.lugLocal.z * sin
    const lugZ = this.stickTip.z + this.lugLocal.y * sin + this.lugLocal.z * cos

    const ay = this.hPivot.y
    const az = this.hPivot.z
    const dy = lugY - ay
    const dz = lugZ - az
    const d = Math.hypot(dy, dz)
    const L1 = this.hLinkLen
    const L2 = this.sideLinkLen
    if (d < 1e-4 || d > L1 + L2 || d < Math.abs(L1 - L2)) return
    const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d)
    const h2 = L1 * L1 - a * a
    if (h2 < 0) return
    const hh = Math.sqrt(h2)
    const uy = dy / d
    const uz = dz / d
    // duas soluções: o H-link pende para baixo (a de menor y)
    const c1 = { y: ay + (uy * a - uz * hh), z: az + (uz * a + uy * hh) }
    const c2 = { y: ay + (uy * a + uz * hh), z: az + (uz * a - uy * hh) }
    // escolhe a solução que não dá salto em relação ao quadro anterior; na
    // primeira vez fica com a que aponta para frente (é onde o H-link vive)
    let pick = c1
    if (this.lastLink) {
      const d1 = (c1.y - this.lastLink.y) ** 2 + (c1.z - this.lastLink.z) ** 2
      const d2 = (c2.y - this.lastLink.y) ** 2 + (c2.z - this.lastLink.z) ** 2
      pick = d1 <= d2 ? c1 : c2
    } else {
      pick = c1.z >= c2.z ? c1 : c2
    }
    this.lastLink = pick
    const ey = pick.y
    const ez = pick.z

    this.hlinkEnd.position.set(0, ey, ez)
    this.hlink.rotation.x = Math.atan2(-(ey - ay), ez - az)
    for (const gp of this.sideLinks) {
      gp.position.y = ey
      gp.position.z = ez
      gp.rotation.x = Math.atan2(-(lugY - ey), lugZ - ez)
    }
  }

  private placeOnGround(snap: boolean) {
    const quad = this.terrain.sampleQuad(this.x, this.z, this.trackHalfW, this.trackLen / 2)
    this.quadRoll = quad.roll
    this.quadPitch = quad.pitch
    const targetY = quad.y + 0.02 - this.sink * 0.28
    this.root.position.x = this.x
    this.root.position.z = this.z
    this.root.position.y = snap ? targetY : THREE.MathUtils.lerp(this.root.position.y, targetY, 0.2)
    this.root.rotation.y = this.yaw
    this.root.rotation.x = -quad.pitch * 0.7
    this.root.rotation.z = quad.roll * 0.7 + this.leanX
    this.root.rotation.x = -quad.pitch * 0.7 + this.leanZ
  }
}
