import * as THREE from 'three'
import type { Terrain } from '../world/terrain'
import type { GranularLoad } from '../fx/granular'
import { SoilPile } from '../fx/soilPile'
import type { Input } from '../core/input'
import {
  HydraulicCylinder,
  TrackBelt,
  addOutlines,
  applyWear,
  boltRing,
  chamferBox,
  cylinder,
  decalPlate,
  operatorCab,
  plate,
  louverPanel,
  taperedBox,
  trackBelt,
  treadPlate,
  tube,
  wearBlob,
  workLight,
  type WearBlob,
} from './parts'

/**
 * TRATOR DE ESTEIRA (bulldozer) de 20 t — lâmina SU com push arms, cilindros de
 * levantamento e inclinação, ripper traseiro e cabine ROPS.
 *
 * Convenção igual às outras máquinas: +z é a frente, +y para cima, x lateral.
 * A lâmina é filha de `bladePivot` (que sobe/desce e inclina); o ripper é filho
 * de `ripperPivot` (que gira para enterrar os dentes).
 */

const TRACK_LEN = 3.62
const TRACK_R = 0.36
const TRACK_HALF_W = 1.02
const TRACK_W = 0.6
/** peso operacional (t) */
export const DOZER_MASS_T = 20.4

const BLADE_W = 3.36
const BLADE_H = 1.16
/** onde a lâmina fica no frame da máquina */
const BLADE_Z = 2.28
/** altura do fio de corte com a lâmina baixa (m) */
const BLADE_PIVOT_Y = 0.05

const M = {
  paint: new THREE.MeshLambertMaterial({ color: '#f0b016', flatShading: true }),
  paintDark: new THREE.MeshLambertMaterial({ color: '#bd8410', flatShading: true }),
  under: new THREE.MeshLambertMaterial({ color: '#3c3c38', flatShading: true }),
  dark: new THREE.MeshLambertMaterial({ color: '#2a2a26', flatShading: true }),
  steel: new THREE.MeshLambertMaterial({ color: '#8d8677', flatShading: true }),
  steelLight: new THREE.MeshLambertMaterial({ color: '#c9c3b4', flatShading: true }),
  accent: new THREE.MeshLambertMaterial({ color: '#2b2b28', flatShading: true }),
  blade: new THREE.MeshLambertMaterial({ color: '#c98f13', flatShading: true }),
  bladeIn: new THREE.MeshLambertMaterial({ color: '#7d7666', flatShading: true }),
  glass: new THREE.MeshLambertMaterial({ color: '#3a6a86', flatShading: true }),
  seat: new THREE.MeshLambertMaterial({ color: '#26262a', flatShading: true }),
  lamp: new THREE.MeshLambertMaterial({ color: '#ffe9b0', flatShading: true }),
  dirt: new THREE.MeshLambertMaterial({ color: '#6d5335', flatShading: true }),
  rubber: new THREE.MeshLambertMaterial({ color: '#26262a', flatShading: true }),
}

const LAYERS = [
  { friction: 0.94 },
  { friction: 0.86 },
  { friction: 0.62 },
  { friction: 0.42 },
]

export class Dozer {
  readonly root = new THREE.Group()
  readonly bucketPivot = new THREE.Group() // compatibilidade com a terra granular
  readonly pocket = {
    c: new THREE.Vector3(0, -0.2, 0.2),
    r: new THREE.Vector3(0.5, 0.12, 0.2),
  }

  /** terra granular (ligada pelo main) */
  grains: GranularLoad | null = null

  x = 0
  z = 0
  yaw = 0
  speed = 0
  sink = 0
  fuel = 1
  rpm = 0.18
  condition = 1
  hours = 0
  load = 0
  digging = false
  stalled = false
  stuck = false
  stability = 1
  jointActivity = 0
  readonly massT = DOZER_MASS_T
  readonly events = { cut: 0, dump: 0, spill: 0 }

  /** lâmina: deslocamento vertical (m) e inclinação lateral (rad) */
  bladeLift = 0
  bladeTilt = 0
  /** ripper: 0 = levantado, 1 = enterrado */
  ripper = 0

  private beltL!: TrackBelt
  private beltR!: TrackBelt
  private bladePivot = new THREE.Group()

  /** peça usada como ferramenta de colisão (colisor convexo no Rapier) */
  get ferramentaColisao() {
    return this.bladePivot
  }
  private bladeBody = new THREE.Group()
  private ripperPivot = new THREE.Group()
  private cylinders: HydraulicCylinder[] = []
  private headlight!: THREE.SpotLight
  private stuckTimer = 0
  private cabObj = new THREE.Object3D()
  private bladeEdge = new THREE.Object3D()
  private lines: THREE.LineSegments[] = []

  private bulk = 0
  private readonly bulkCap = 4.1
  private pile = new SoilPile({ width: 3.32, depth: 1.5, u: 22, v: 14 })
  private pileLayer = 0
  private pushTimer = 0
  private burstAcc = 0
  private rutTimer = 0
  private steerCmd = 0
  private prevEdgeY = 0
  private pushVec = new THREE.Vector3()
  private tmpV = new THREE.Vector3()
  private tmpV2 = new THREE.Vector3()
  private wearBlobs: WearBlob[] = []
  wear = 0

  constructor(
    private terrain: Terrain,
    at: { x: number; z: number; yaw?: number } = { x: 0, z: 0 },
  ) {
    this.x = at.x
    this.z = at.z
    this.yaw = at.yaw ?? 0
    this.buildModel()
    this.placeOnGround(true)
    this.root.updateMatrixWorld(true)
    this.prevEdgeY = this.bladeEdgeY
  }

  // --------------------------------------------------------------- consultas
  get position(): THREE.Vector3 {
    return this.root.position
  }
  /** giro do chassi — a câmera usa como "swing" */
  get swing(): number {
    return 0
  }
  get cabWorld(): THREE.Vector3 {
    this.root.updateMatrixWorld(true)
    return this.cabObj.getWorldPosition(this.tmpV.clone())
  }
  /** ponta da lâmina (é o ponto que a poeira e o áudio usam) */
  get tipWorld(): THREE.Vector3 {
    this.root.updateMatrixWorld(true)
    return this.bladeEdge.getWorldPosition(this.tmpV.clone())
  }
  private get bladeEdgeY(): number {
    return this.tipWorld.y
  }

  get hydraulicIntensity(): number {
    return Math.min(1, this.jointActivity)
  }

  /** farol de trabalho: forte à noite, suave na chuva, apagado de dia */
  setLights(night: boolean, rain = false) {
    this.headlight.intensity = night ? 320 : rain ? 55 : 0
  }

  setOutlines(on: boolean) {
    for (const l of this.lines) l.visible = on
  }

  // ------------------------------------------------------------------ modelo
  private buildModel() {
    // ============================================ 1. TREM DE RODAGEM
    for (const side of [-1, 1]) {
      const x = side * TRACK_HALF_W
      const belt = trackBelt(TRACK_LEN, TRACK_W, TRACK_R, M.dark, M.under)
      belt.group.position.set(x, TRACK_R + 0.04, 0)
      this.root.add(belt.group)
      if (side < 0) this.beltL = belt
      else this.beltR = belt

      // quadro da esteira (banana baixa no meio)
      const frame = chamferBox(0.34, 0.5, TRACK_LEN - 0.75, M.under, 0.05)
      frame.position.set(x, 0.46, 0)
      this.root.add(frame)
      const frameTop = chamferBox(0.4, 0.1, TRACK_LEN - 1.1, M.under, 0.03)
      frameTop.position.set(x, 0.68, 0)
      this.root.add(frameTop)

      // roletes inferiores
      for (const zz of [-1.15, -0.38, 0.38, 1.15]) {
        const roller = cylinder(0.085, 0.085, 0.3, M.steel, 10)
        roller.rotation.z = Math.PI / 2
        roller.position.set(x, 0.19, zz)
        this.root.add(roller)
      }
      // roletes superiores (2)
      for (const zz of [-0.55, 0.55]) {
        const up = cylinder(0.085, 0.085, 0.24, M.steel, 8)
        up.rotation.z = Math.PI / 2
        up.position.set(x, 0.72, zz)
        this.root.add(up)
      }
      // roda-guia (frente)
      const idler = cylinder(0.3, 0.3, 0.26, M.under, 14)
      idler.rotation.z = Math.PI / 2
      idler.position.set(x, TRACK_R + 0.04, TRACK_LEN / 2 - 0.28)
      this.root.add(idler)
      const idlerHub = cylinder(0.14, 0.14, 0.3, M.dark, 10)
      idlerHub.rotation.z = Math.PI / 2
      idlerHub.position.copy(idler.position)
      this.root.add(idlerHub)
      // roda-motriz dentada (traseira)
      const sp = new THREE.Group()
      sp.position.set(x, TRACK_R + 0.04, -TRACK_LEN / 2 + 0.28)
      const spBody = cylinder(0.27, 0.27, 0.24, M.under, 12)
      spBody.rotation.z = Math.PI / 2
      sp.add(spBody)
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2
        const tooth = chamferBox(0.24, 0.09, 0.11, M.under, 0.01)
        tooth.position.set(0, Math.cos(a) * 0.29, Math.sin(a) * 0.29)
        tooth.rotation.x = -a
        sp.add(tooth)
      }
      this.root.add(sp)
      // redutor final (o tambor que aparece do lado de fora)
      const fd = cylinder(0.2, 0.2, 0.14, M.under, 12)
      fd.rotation.z = Math.PI / 2
      fd.position.set(x + side * 0.2, TRACK_R + 0.04, -TRACK_LEN / 2 + 0.28)
      this.root.add(fd)
      boltRing(this.root, 0.15, 7, 0.018, 0.26, M.dark, 'x', [
        x + side * 0.28,
        TRACK_R + 0.04,
        -TRACK_LEN / 2 + 0.28,
      ])
      // garfo/tensor da roda-guia
      const yoke = chamferBox(0.26, 0.26, 0.4, M.under, 0.03)
      yoke.position.set(x, TRACK_R + 0.04, TRACK_LEN / 2 - 0.52)
      this.root.add(yoke)
      // protetor do redutor (chapa curva sobre a coroa)
      const guard = plate(0.42, 0.05, 0.7, M.paintDark)
      guard.position.set(x, TRACK_R + 0.42, -TRACK_LEN / 2 + 0.28)
      this.root.add(guard)
    }

    // ============================================ 2. CHASSI
    const hull = chamferBox(1.58, 0.78, 3.2, M.paint, 0.06)
    hull.position.set(0, 0.95, -0.1)
    this.root.add(hull)
    // saia inferior (não deixa barro em cima do chassi)
    const hullSkirt = chamferBox(1.4, 0.3, 2.9, M.paintDark, 0.08)
    hullSkirt.position.set(0, 0.52, -0.1)
    this.root.add(hullSkirt)
    // travessa do pino dos push arms
    for (const sx of [-1, 1]) {
      const gusset = taperedBox(0.16, 0.5, 0.2, 0.3, 0.5, M.paintDark)
      gusset.position.set(sx * 0.78, 0.78, 0.55)
      this.root.add(gusset)
    }

    // ============================================ 3. MOTOR / CAPÔ
    const hood = taperedBox(1.42, 0.76, 1.4, 0.5, 1.86, M.paint)
    hood.position.set(0, 1.7, 0.09)
    this.root.add(hood)
    const hoodTop = chamferBox(1.3, 0.06, 1.74, M.paintDark, 0.03)
    hoodTop.position.set(0, 2.03, 1.02)
    this.root.add(hoodTop)
    // traseira: caixa do ripper / contrapeso
    const rear = chamferBox(1.34, 0.82, 0.7, M.paintDark, 0.05)
    rear.position.set(0, 1.16, -1.72)
    this.root.add(rear)
    const drawbar = chamferBox(0.42, 0.3, 0.5, M.under, 0.03)
    drawbar.position.set(0, 0.82, -2.0)
    this.root.add(drawbar)
    // grade lateral do radiador
    for (const sx of [-1, 1]) {
      const lv = louverPanel(1.12, 0.34, 6, M.dark)
      lv.rotation.y = Math.PI / 2
      lv.position.set(sx * 0.72, 1.62, 1.16)
      this.root.add(lv)
    }
    // radiador na frente do capô (grade grossa)
    const radiator = louverPanel(1.08, 0.42, 6, M.dark)
    radiator.position.set(0, 1.54, 1.96)
    this.root.add(radiator)
    const radFrame = chamferBox(1.26, 0.56, 0.1, M.paintDark, 0.02)
    radFrame.position.set(0, 1.55, 1.93)
    this.root.add(radFrame)
    // cano de escape + pré-filtro de ar
    const stackBase = cylinder(0.1, 0.1, 0.16, M.dark, 10)
    stackBase.position.set(0.42, 2.08, 0.62)
    this.root.add(stackBase)
    const stack = cylinder(0.075, 0.06, 0.62, M.dark, 10)
    stack.position.set(0.42, 2.45, 0.62)
    this.root.add(stack)
    const stackCap = cylinder(0.09, 0.07, 0.06, M.steel, 10)
    stackCap.position.set(0.42, 2.78, 0.62)
    this.root.add(stackCap)
    const preCleaner = cylinder(0.13, 0.13, 0.28, M.paintDark, 10)
    preCleaner.position.set(-0.42, 2.18, 1.52)
    this.root.add(preCleaner)
    const preTop = cylinder(0.1, 0.15, 0.12, M.dark, 10)
    preTop.position.set(-0.42, 2.37, 1.52)
    this.root.add(preTop)

    // ============================================ 4. CABINE + ROPS
    const cab = operatorCab(1.04, 1.46, 1.44, M.paint, M.dark, M.glass, M.seat)
    cab.group.position.set(0, 1.5, -0.82)
    this.root.add(cab.group)
    this.cabObj.position.set(0, 1.5 + 0.95, -0.82 + 0.4)
    this.root.add(this.cabObj)
    // arco ROPS atrás da cabine (é o que segura a máquina numa capotagem)
    for (const sx of [-1, 1]) {
      const post = chamferBox(0.12, 1.3, 0.12, M.paintDark, 0.02)
      post.position.set(sx * 0.62, 2.1, -1.62)
      this.root.add(post)
    }
    const ropsTop = chamferBox(1.36, 0.12, 0.14, M.paintDark, 0.02)
    ropsTop.position.set(0, 2.74, -1.62)
    this.root.add(ropsTop)

    // ============================================ 5. LÂMINA
    this.bladePivot.position.set(0, BLADE_PIVOT_Y, BLADE_Z)
    this.root.add(this.bladePivot)
    this.bladePivot.add(this.bladeBody)
    this.buildBlade()
    this.bladeEdge.position.set(0, 0, 0.12)
    this.bladePivot.add(this.bladeEdge)

    // push arms: saem do quadro da esteira, passam por fora e pegam na lâmina
    for (const sx of [-1, 1]) {
      const arm = taperedBox(0.22, 0.22, 0.19, 0.17, 3.5, M.paint)
      arm.position.set(sx * 1.43, 0.5, -1.2)
      arm.rotation.x = -0.012
      this.root.add(arm)
      // reforço em cima do braço
      const rib = chamferBox(0.1, 0.16, 3.3, M.paintDark, 0.02)
      rib.position.set(sx * 1.43, 0.62, 0.5)
      this.root.add(rib)
      // pino traseiro (rótula no quadro da esteira)
      const pivot = cylinder(0.14, 0.14, 0.26, M.steel, 10)
      pivot.rotation.z = Math.PI / 2
      pivot.position.set(sx * 1.43, 0.54, -1.18)
      this.root.add(pivot)
      for (const zz of [-1.28, -1.08]) {
        const ear = plate(0.06, 0.3, 0.1, M.paintDark)
        ear.position.set(sx * 1.43, 0.54, zz)
        this.root.add(ear)
      }
      // rótula na lâmina
      const ball = cylinder(0.13, 0.13, 0.24, M.steel, 10)
      ball.rotation.z = Math.PI / 2
      ball.position.set(sx * 1.43, 0.4, 2.24)
      this.root.add(ball)
    }

    // ============================================ 6. HIDRÁULICA DA LÂMINA
    // torre dos cilindros em cima do capô
    for (const sx of [-1, 1]) {
      const tower = plate(0.1, 0.34, 0.34, M.paintDark)
      tower.position.set(sx * 0.5, 2.16, 1.78)
      this.root.add(tower)
    }
    const towerPin = cylinder(0.055, 0.055, 1.1, M.steelLight, 8)
    towerPin.rotation.z = Math.PI / 2
    towerPin.position.set(0, 2.3, 1.78)
    this.root.add(towerPin)

    for (const sx of [-1, 1]) {
      const base = new THREE.Object3D()
      base.position.set(sx * 0.46, 2.3, 1.78)
      this.root.add(base)
      const head = new THREE.Object3D()
      head.position.set(sx * 0.7, 1.02, -0.13)
      this.bladePivot.add(head)
      this.cylinders.push(
        new HydraulicCylinder(this.root, base, head, 0.11, M.paintDark, M.steelLight),
      )
    }
    // cilindro de inclinação (um só, fora do centro — como nas máquinas reais)
    {
      const base = new THREE.Object3D()
      base.position.set(-0.18, 1.86, 1.94)
      this.root.add(base)
      const head = new THREE.Object3D()
      head.position.set(-0.18, 0.52, -0.26)
      this.bladePivot.add(head)
      this.cylinders.push(
        new HydraulicCylinder(this.root, base, head, 0.085, M.paintDark, M.steelLight),
      )
    }

    // mangueiras dos cilindros de levantamento (do tanque até os bocais)
    for (const sx of [-1, 1]) {
      this.root.add(
        tube(
          [
            [sx * 0.42, 1.9, 1.28],
            [sx * 0.5, 2.14, 1.6],
            [sx * 0.5, 2.18, 1.86],
            [sx * 0.46, 2.06, 1.96],
            [sx * 0.44, 1.94, 1.9],
          ],
          0.026,
          M.rubber,
        ),
      )
    }
    // mangueira do cilindro de inclinação
    this.root.add(
      tube(
        [
          [-0.32, 1.86, 1.3],
          [-0.26, 2.0, 1.62],
          [-0.2, 1.96, 1.86],
        ],
        0.024,
        M.rubber,
      ),
    )
    // mangueiras que descem pela lâmina (acompanham o movimento)
    for (const sx of [-1, 1]) {
      const hose = tube(
        [
          [sx * 0.66, 1.0, -0.2],
          [sx * 0.7, 0.66, -0.34],
          [sx * 0.72, 0.3, -0.3],
          [sx * 0.7, 0.12, -0.18],
        ],
        0.024,
        M.rubber,
      )
      this.bladePivot.add(hose)
      // protetor do cilindro (chapa sobre a haste)
      const guard = plate(0.2, 0.4, 0.05, M.paintDark)
      guard.position.set(sx * 0.6, 0.86, -0.3)
      guard.rotation.x = 0.15
      this.bladePivot.add(guard)
    }

    // ============================================ 7. RIPPER
    this.ripperPivot.position.set(0, 1.5, -1.5)
    this.root.add(this.ripperPivot)
    this.buildRipper()

    // ============================================ 8. DETALHES
    // escada + corrimão de acesso (lado esquerdo)
    for (const y of [0.62, 1.06, 1.5]) {
      const step = plate(0.26, 0.05, 0.18, M.dark)
      step.position.set(-0.9, y, -0.02)
      this.root.add(step)
    }
    const rail = tube(
      [
        [-0.86, 1.7, 0.24],
        [-0.86, 2.2, 0.24],
        [-0.86, 2.24, -0.5],
      ],
      0.028,
      M.accent,
    )
    this.root.add(rail)
    treadPlate(0.5, 0.7, M.paintDark, M.paint)

    // retrovisores nas duas pontas do teto
    for (const sx of [-1, 1]) {
      const armM = cylinder(0.016, 0.016, 0.3, M.dark, 6)
      armM.rotation.z = Math.PI / 2
      armM.position.set(sx * 0.62, 2.86, -0.2)
      this.root.add(armM)
      const mir = plate(0.02, 0.24, 0.16, M.dark)
      mir.position.set(sx * 0.76, 2.78, -0.2)
      this.root.add(mir)
    }
    // caixa de ferramentas e olhais de amarração
    const toolbox = chamferBox(0.42, 0.3, 0.7, M.paintDark, 0.03)
    toolbox.position.set(-0.62, 1.32, 0.35)
    this.root.add(toolbox)
    for (const sx of [-1, 1]) {
      const lug2 = plate(0.12, 0.12, 0.08, M.steel)
      lug2.position.set(sx * 0.72, 1.42, 1.7)
      this.root.add(lug2)
    }

    // faróis de trabalho + giroflex
    for (const sx of [-1, 1]) {
      const light = workLight(M.steel, M.lamp)
      light.position.set(sx * 0.52, 2.72, -1.5)
      light.rotation.x = -0.35
      this.root.add(light)
    }
    const beacon = cylinder(0.07, 0.07, 0.13, M.lamp, 10)
    beacon.position.set(0.44, 2.92, -1.62)
    this.root.add(beacon)
    const antenna = cylinder(0.012, 0.012, 0.6, M.dark, 5)
    antenna.position.set(0.6, 3.1, -1.5)
    this.root.add(antenna)

    // farol de trabalho (spot real, ilumina a terra à frente)
    this.headlight = new THREE.SpotLight(0xffe9b0, 0, 40, 0.6, 0.45, 1.1)
    this.headlight.position.set(0, 2.66, -1.28)
    this.headlight.target.position.set(0, 0, 6)
    this.root.add(this.headlight, this.headlight.target)

    // adesivos de frota
    for (const sx of [-1, 1]) {
      const d = decalPlate(0.74, 0.37, '48', 'GARIMPO')
      if (!d) break
      d.position.set(sx * 0.715, 1.66, 1.02)
      d.rotation.y = sx * Math.PI * 0.5
      this.root.add(d)
    }

    // desgaste progressivo
    for (let i = 0; i < 9; i++) {
      const side = i % 2 ? 1 : -1
      const b = wearBlob(M.dirt, 0.44 + (i % 3) * 0.15, 0.11, 0.42 + (i % 2) * 0.2, 0.05 * i)
      b.mesh.position.set(side * (TRACK_HALF_W + 0.14), 0.2, -1.3 + i * 0.34)
      this.root.add(b.mesh)
      this.wearBlobs.push(b)
    }
    for (let i = 0; i < 4; i++) {
      const b = wearBlob(M.dirt, 0.6, 0.07, 0.16, 0.12 + 0.14 * i)
      b.mesh.position.set(-1.2 + i * 0.8, 0.06, 0.1)
      this.bladePivot.add(b.mesh)
      this.wearBlobs.push(b)
    }

    this.root.add(this.pile.mesh)
    this.root.add(this.bucketPivot)
    this.lines = addOutlines(this.root, 0.5)
    for (const l of this.lines) l.visible = false
  }

  /** moldboard SU: chapa curva, fio de corte, cantos e nervuras */
  private buildBlade() {
    const g = this.bladeBody
    const hw = BLADE_W / 2
    // perfil no plano (z, y): fio de corte embaixo, boca abrindo para frente em
    // cima (o topo volta para frente — é o que faz a terra rolar na lâmina)
    const P: Array<[number, number]> = [
      [0.18, 0.0],
      [0.09, 0.2],
      [-0.02, 0.46],
      [-0.11, 0.72],
      [-0.14, 0.94],
      [-0.07, 1.1],
      [0.1, 1.2],
      [0.32, 1.24],
    ]
    const strip = (offset: number, mat: THREE.Material) => {
      const verts: number[] = []
      for (let i = 0; i < P.length - 1; i++) {
        const [z0, y0] = P[i]
        const [z1, y1] = P[i + 1]
        const dz = z1 - z0
        const dy = y1 - y0
        const len = Math.hypot(dz, dy) || 1
        const nz = (dy / len) * offset
        const ny = (-dz / len) * offset
        const x0 = -hw
        const x1 = hw
        verts.push(x0, y0 + ny, z0 + nz, x1, y0 + ny, z0 + nz, x1, y1 + ny, z1 + nz)
        verts.push(x0, y0 + ny, z0 + nz, x1, y1 + ny, z1 + nz, x0, y1 + ny, z1 + nz)
      }
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3))
      geo.computeVertexNormals()
      const m = new THREE.Mesh(
        geo,
        new THREE.MeshLambertMaterial({
          color: (mat as THREE.MeshLambertMaterial).color,
          flatShading: true,
          side: THREE.DoubleSide,
        }),
      )
      m.castShadow = true
      return m
    }
    g.add(strip(0.05, M.blade))
    g.add(strip(0, M.bladeIn))

    // laterais (chapas de canto) com a mesma silhueta
    const shape = new THREE.Shape()
    shape.moveTo(P[0][0], P[0][1])
    for (let i = 1; i < P.length; i++) shape.lineTo(P[i][0], P[i][1])
    shape.closePath()
    const sideGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.05,
      bevelEnabled: true,
      bevelSize: 0.01,
      bevelThickness: 0.01,
      bevelSegments: 1,
      curveSegments: 2,
    })
    sideGeo.rotateY(-Math.PI / 2)
    for (const sx of [-1, 1]) {
      const m = new THREE.Mesh(sideGeo, M.blade)
      m.position.set(sx * hw - (sx > 0 ? 0 : 0.05), 0, 0)
      m.castShadow = true
      g.add(m)
    }

    // fio de corte parafusado (duas seções) + cantoneiras
    const edge = taperedBox(BLADE_W - 0.02, 0.12, BLADE_W - 0.06, 0.08, 0.3, M.steel)
    edge.rotation.x = -0.26
    edge.position.set(0, 0.0, 0.02)
    g.add(edge)
    for (let i = 0; i < 9; i++) {
      const bx = (i / 8 - 0.5) * (BLADE_W - 0.34)
      const bolt = cylinder(0.022, 0.022, 0.05, M.steel, 6)
      bolt.rotation.x = Math.PI / 2 - 0.26
      bolt.position.set(bx, 0.05, 0.16)
      g.add(bolt)
    }
    for (const sx of [-1, 1]) {
      const corner = plate(0.1, 0.42, 0.34, M.steel)
      corner.position.set(sx * (hw - 0.05), 0.13, 0.1)
      corner.rotation.x = -0.28
      g.add(corner)
    }
    // nervuras no dorso da lâmina (dão a leitura de chapa estampada)
    for (const dx of [-1.15, -0.4, 0.4, 1.15]) {
      const rib = plate(0.09, BLADE_H * 0.5, 0.035, M.paintDark)
      rib.position.set(dx, 0.5, -0.21)
      rib.rotation.x = 0.05
      g.add(rib)
    }
    // olhais dos cilindros de levantamento (atrás da chapa)
    for (const sx of [-1, 1]) {
      const lug = plate(0.14, 0.26, 0.16, M.paintDark)
      lug.position.set(sx * 0.7, 1.0, -0.16)
      g.add(lug)
    }
    // travessa traseira onde os push arms pegam
    const beam = chamferBox(BLADE_W - 0.4, 0.28, 0.3, M.paintDark, 0.04)
    beam.position.set(0, 0.34, -0.14)
    g.add(beam)
    for (const sx of [-1, 1]) {
      const ear = plate(0.1, 0.36, 0.28, M.paint)
      ear.position.set(sx * 1.43, 0.32, -0.02)
      g.add(ear)
    }
  }

  /** ripper traseiro: quadro em A, três dentes e cilindros */
  private buildRipper() {
    const g = this.ripperPivot
    // braços do quadro: descem e vão para trás até os suportes dos dentes
    for (const sx of [-1, 1]) {
      const arm = chamferBox(0.18, 0.34, 1.34, M.paintDark, 0.03)
      arm.position.set(sx * 0.62, -0.3, -0.6)
      arm.rotation.x = 0.43
      g.add(arm)
      const boss = cylinder(0.13, 0.13, 0.22, M.steel, 10)
      boss.rotation.z = Math.PI / 2
      boss.position.set(sx * 0.62, 0, 0)
      g.add(boss)
    }
    const cross = chamferBox(1.46, 0.32, 0.28, M.paintDark, 0.03)
    cross.position.set(0, -0.55, -1.2)
    g.add(cross)
    // três dentes (haste + ponta de aço) pendurados no quadro
    for (const sx of [-1, 0, 1]) {
      const shank = taperedBox(0.19, 0.24, 0.13, 0.17, 0.42, M.paintDark)
      shank.rotation.x = Math.PI / 2 + 0.12
      shank.position.set(sx * 0.58, -0.55, -1.2)
      g.add(shank)
      const tip = taperedBox(0.16, 0.18, 0.035, 0.05, 0.16, M.steelLight)
      tip.rotation.x = Math.PI / 2 + 0.22
      tip.position.set(sx * 0.58, -0.96, -1.08)
      g.add(tip)
    }
    // cilindros de levantamento do ripper
    for (const sx of [-1, 1]) {
      const base = new THREE.Object3D()
      base.position.set(sx * 0.42, 1.58, -1.22)
      this.root.add(base)
      const head = new THREE.Object3D()
      head.position.set(sx * 0.46, -0.12, -0.86)
      g.add(head)
      this.cylinders.push(
        new HydraulicCylinder(this.root, base, head, 0.085, M.paintDark, M.steelLight),
      )
    }
  }

  // ------------------------------------------------------------------ update
  update(dt: number, input: Input) {
    this.events.cut = 0
    this.events.dump = 0
    this.events.spill = 0

    if (this.fuel <= 0.001) dt = 0
    else this.fuel = Math.max(0, this.fuel - (0.00024 + this.rpm * 0.0012) * dt)
    this.hours += dt / 3600
    this.condition = Math.max(0.2, this.condition - 0.000016 * this.rpm * dt)

    this.updateDrive(dt, input)

    // ---- lâmina e ripper
    const loadFactor = (1 - 0.3 * this.load) * (0.78 + 0.22 * this.condition)
    const liftCmd = input.arm.y
    this.bladeLift = THREE.MathUtils.clamp(
      this.bladeLift + liftCmd * 0.85 * loadFactor * dt,
      -0.26,
      0.85,
    )
    const tiltCmd = Math.abs(input.arm.x) > 0.1 ? input.arm.x : 0
    this.bladeTilt = THREE.MathUtils.clamp(
      this.bladeTilt + tiltCmd * 0.55 * loadFactor * dt,
      -0.22,
      0.22,
    )
    const ripperCmd = input.bucketCmd
    this.ripper = THREE.MathUtils.clamp(this.ripper + ripperCmd * 0.6 * dt, 0, 1)

    this.bladePivot.position.y = BLADE_PIVOT_Y + this.bladeLift
    this.bladePivot.rotation.z = this.bladeTilt
    this.ripperPivot.rotation.x = -(0.02 + this.ripper * 0.62)

    this.placeOnGround(false)
    this.updateCylinders()
    this.updateSoil(dt)

    // desgaste
    const work = Math.min(1, Math.abs(this.speed) / 3.2) * 0.6 + (this.digging ? 0.6 : 0)
    this.wear = Math.min(1, this.wear + dt * work * 0.011)
    applyWear(this.wearBlobs, this.wear)

    // esteiras acompanham a velocidade (roda esquerda e direita em separado)
    const steerNow = this.steerCmd
    this.beltL.advance(this.speed * (1 + steerNow * 0.7) * dt)
    this.beltR.advance(this.speed * (1 - steerNow * 0.7) * dt)
  }

  private updateDrive(dt: number, input: Input) {
    const layer = LAYERS[this.terrain.layerAt(this.x, this.z)] ?? LAYERS[0]
    const h = this.terrain.heightAt(this.x, this.z)
    const wet = h < this.terrain.waterLevel + 0.9
    const slope = this.terrain.slopeAt(this.x, this.z)

    let grip = layer.friction
    grip *= wet ? 0.55 : 1
    grip *= 1 - 0.4 * this.terrain.wetness
    grip *= THREE.MathUtils.clamp(1 - slope * 1.1, 0.3, 1)
    grip *= 1 - 0.5 * this.sink
    grip = Math.max(0.14, grip)

    // esterçamento por diferencial de esteira (gira até parada)
    const steer = input.track.x
    this.steerCmd = steer
    const drive = input.track.y

    // rotação: só gira com a máquina em movimento (esteira não gira parada)
    const spinRate = (Math.abs(drive) > 0.05 ? 1 : 0) * steer * 0.85 + steer * 0.35
    this.yaw += spinRate * grip * dt

    const pull = drive * 3.1 * grip * (1 - 0.55 * this.sink)
    this.speed += (pull - this.speed) * Math.min(1, 2.4 * dt)
    if (Math.abs(drive) < 0.05) this.speed *= 1 - Math.min(1, 2.2 * dt)

    // a lâmina enterrada freia a máquina
    if (this.digging) this.speed *= 1 - 1.15 * dt

    this.x += Math.sin(this.yaw) * this.speed * dt
    this.z += Math.cos(this.yaw) * this.speed * dt

    const lim = this.terrain.size / 2 - 6
    this.x = THREE.MathUtils.clamp(this.x, -lim, lim)
    this.z = THREE.MathUtils.clamp(this.z, -lim, lim)

    // patinagem / atolamento
    const slipping = Math.abs(drive) > 0.5 && Math.abs(this.speed) < 0.5
    this.sink = THREE.MathUtils.clamp(this.sink + (slipping ? 0.45 : -0.22) * dt, 0, 1)
    this.stalled = this.sink > 0.85 && Math.abs(drive) > 0.6
    if (this.sink > 0.8 && Math.abs(this.speed) < 0.3) this.stuckTimer += dt
    else this.stuckTimer = Math.max(0, this.stuckTimer - dt * 0.5)
    this.stuck = this.stuckTimer > 1.2
    if (this.stuck && input.track.y < -0.2) this.sink = Math.max(0, this.sink - 0.45 * dt)

    // estabilidade: inclinação + carga na lâmina
    const lean = Math.abs(this.root.rotation.x) + Math.abs(this.root.rotation.z) * 0.7
    this.stability = THREE.MathUtils.clamp(1 - lean * 1.6 - this.load * 0.12, 0, 1)

    // rpm
    const target = 0.22 + Math.abs(drive) * 0.55 + (this.digging ? 0.2 : 0) + Math.abs(steer) * 0.1
    this.rpm += (Math.min(1, target) - this.rpm) * Math.min(1, 3 * dt)
    this.jointActivity = Math.abs(drive) * 0.6 + Math.abs(steer) * 0.4

    // rastro: duas esteiras
    this.rutTimer += dt
    if (this.rutTimer > 0.14 && Math.abs(this.speed) > 0.12) {
      this.rutTimer = 0
      const rx = -Math.cos(this.yaw)
      const rz = Math.sin(this.yaw)
      const depth = 0.05 + 0.05 * this.sink * (1 + 0.9 * this.terrain.wetness)
      for (const [side, along] of [
        [-1, -1.2],
        [1, -1.2],
        [-1, 1.1],
        [1, 1.1],
      ] as Array<[number, number]>) {
        const wx2 = this.x + rx * side * TRACK_HALF_W + Math.sin(this.yaw) * along
        const wz2 = this.z + rz * side * TRACK_HALF_W + Math.cos(this.yaw) * along
        this.terrain.rut(wx2, wz2, 0.5, depth, 1)
        this.grains?.compactAt(wx2, wz2, 0.75)
      }
    }
  }

  private updateCylinders() {
    for (const c of this.cylinders) c.update()
  }

  // ------------------------------------------------------------------- terra
  private updateSoil(dt: number) {
    const edge = this.tipWorld
    const ground = this.terrain.heightAt(edge.x, edge.z)
    const penetration = ground - edge.y
    this.prevEdgeY = edge.y

    const low = edge.y < ground + 0.14
    const moving = Math.abs(this.speed) > 0.12
    this.digging = low && moving && penetration > -0.08 && this.bulk < this.bulkCap * 0.98

    const right = this.tmpV2.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw))

    if (this.digging) {
      const layerIdx = this.terrain.layerAt(edge.x, edge.z)
      const bite = THREE.MathUtils.clamp(0.35 + Math.abs(this.speed) * 0.5, 0.3, 1.2)
      let removed = 0
      // a lâmina tem 3,3 m: o corte é amostrado em três pontos transversais
      for (const k of [-1, 0, 1]) {
        const cx = edge.x + right.x * k * 1.05 + Math.sin(this.yaw) * 0.18
        const cz = edge.z + right.z * k * 1.05 + Math.cos(this.yaw) * 0.18
        // inclinação lateral: o canto que desce morde mais fundo
        const tiltBias = 1 - k * this.bladeTilt * 2.2
        removed += this.terrain.cut(cx, cz, 0.92, 0.34 * bite * dt * tiltBias)
      }
      if (removed > 0) {
        this.events.cut += removed
        this.pileLayer = layerIdx
        this.pushTimer = 1.1
        const room = this.bulkCap - this.bulk
        const gain = removed * 0.92
        if (gain > room) {
          // lâmina cheia: transborda pelos cantos
          const side = Math.min(gain - room, 1.0)
          if (side > 0.001) {
            for (const k of [-1, 1]) {
              this.terrain.addMaterial(
                edge.x + right.x * k * 1.5,
                edge.z + right.z * k * 1.5,
                0.7,
                side * 0.5,
              )
            }
            this.grains?.burst(edge, 2, 2.0)
            this.events.spill += side
          }
          this.bulk = this.bulkCap
        } else {
          this.bulk += gain
        }
        this.burstAcc += dt
        if (this.grains && this.burstAcc > 0.07) {
          this.burstAcc = 0
          this.grains.burst(edge, 2, 1.5)
        }
      }
    }

    // ripper abaixado abrindo sulco atrás da máquina
    if (this.ripper > 0.55 && Math.abs(this.speed) > 0.1) {
      const behind = -2.55
      for (const k of [-1, 0, 1]) {
        const rx2 = this.x + right.x * k * 0.58 + Math.sin(this.yaw) * behind
        const rz2 = this.z + right.z * k * 0.58 + Math.cos(this.yaw) * behind
        const removed = this.terrain.cut(rx2, rz2, 0.36, 0.26 * (this.ripper - 0.4) * dt)
        if (removed > 0) {
          this.events.cut += removed * 0.6
          this.grains?.burst(this.tmpV.set(rx2, this.terrain.heightAt(rx2, rz2) + 0.1, rz2), 1, 1.2)
        }
      }
    }

    this.load = THREE.MathUtils.clamp(this.bulk / this.bulkCap, 0, 1)
    this.updatePile(dt, edge, ground)
  }

  /** monte na frente da lâmina: cresce empurrando, assenta quando para */
  private updatePile(dt: number, edge: THREE.Vector3, ground: number) {
    this.pushTimer = Math.max(0, this.pushTimer - dt)
    const pushing = this.digging || this.pushTimer > 0
    const high = edge.y > ground + 0.4

    if (pushing && !high) {
      this.root.updateMatrixWorld()
      const local = this.root.worldToLocal(this.tmpV.copy(edge))
      const a = THREE.MathUtils.clamp(this.bulk / this.bulkCap, 0, 1)
      this.pile.setAmount(a, this.pileLayer)
      this.pile.place(local.x, 0.02, local.z - 0.18, 0.62 + a * 0.38)
    } else if (this.bulk > 0.001) {
      const dv = Math.min(this.bulk, this.bulk * 2.4 * dt + 0.004)
      this.bulk -= dv
      const a = THREE.MathUtils.clamp(this.bulk / this.bulkCap, 0, 1)
      this.pile.setAmount(a, this.pileLayer)
      const rx = Math.cos(this.yaw) * 0.95
      const rz = -Math.sin(this.yaw) * 0.95
      for (const k of [-1, 0, 1]) {
        this.terrain.addMaterial(edge.x + rx * k, edge.z + rz * k, 1.2, dv / 3)
      }
      this.events.dump += dv
      if (this.bulk < 0.002) {
        this.bulk = 0
        this.pile.setAmount(0, this.pileLayer)
      }
    } else {
      this.pile.setAmount(0, this.pileLayer)
    }
  }

  private placeOnGround(snap: boolean) {
    const quad = this.terrain.sampleQuad(this.x, this.z, TRACK_HALF_W, TRACK_LEN / 2)
    const targetY = quad.y + 0.02 - this.sink * 0.26
    if (snap) this.root.position.y = targetY
    else this.root.position.y += (targetY - this.root.position.y) * 0.25
    this.root.position.x = this.x
    this.root.position.z = this.z
    this.root.rotation.y = this.yaw
    // a máquina acompanha o caimento do terreno
    this.root.rotation.x = THREE.MathUtils.clamp(-quad.pitch, -0.25, 0.25)
    this.root.rotation.z = THREE.MathUtils.clamp(quad.roll, -0.2, 0.2)
  }

  /** a lâmina empurrando terra precisa estar no chão: usada pela HUD */
  get bladeDown(): boolean {
    return this.bladeLift < 0.12
  }
}
