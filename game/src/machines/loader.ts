import * as THREE from 'three'
import type { Terrain } from '../world/terrain'
import type { GranularLoad } from '../fx/granular'
import { SoilPile } from '../fx/soilPile'
import type { Input } from '../core/input'
import {
  HydraulicCylinder,
  Wheel,
  boltRing,
  extrudedProfile,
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
  louverPanel,
  taperedBox,
  treadPlate,
  tube,
  workLight,
  wheelAssembly,
  fenderArch,
} from './parts'

/**
 * Pá carregadeira articulada de pneus (protótipo 1).
 *
 * Física própria (diferente da escavadeira):
 *  - direção por **articulação central** (o chassi dobra no meio, como as reais);
 *  - tração nos 4 pneus, com aderência por solo/umidade/inclinação e patinação;
 *  - pneus afundam em barro e deixam sulco duplo;
 *  - braço de levante + caçamba de 3,2 m³, com carga pesada reduzindo aceleração;
 *  - a caçamba corta o terreno quando desce inclinada e despeja quando virada.
 */

const WHEEL_R = 0.75
const WHEELBASE = 2.9
const TRACK_HALF_W = 1.12
const CAPACITY_M3 = 3.2
const ARM_LEN = 2.75
const MAX_ART = 0.58

type Layer = { name: string; density: number; friction: number; cohesion: number }
const LAYERS: Layer[] = [
  { name: 'topsoil', density: 1.6, friction: 1.0, cohesion: 0.6 },
  { name: 'cascalho', density: 2.05, friction: 0.92, cohesion: 0.32 },
  { name: 'argila', density: 1.9, friction: 0.62, cohesion: 0.85 },
]

const M = {
  paint: new THREE.MeshLambertMaterial({ color: '#e2601f', flatShading: true }),
  paintDark: new THREE.MeshLambertMaterial({ color: '#ab4413', flatShading: true }),
  accent: new THREE.MeshLambertMaterial({ color: '#2b2b28', flatShading: true }),
  cream: new THREE.MeshLambertMaterial({ color: '#efe6cd', flatShading: true }),
  steel: new THREE.MeshLambertMaterial({ color: '#8d8677', flatShading: true }),
  steelLight: new THREE.MeshLambertMaterial({ color: '#c9c3b4', flatShading: true }),
  dark: new THREE.MeshLambertMaterial({ color: '#33332f', flatShading: true }),
  rubber: new THREE.MeshLambertMaterial({ color: '#26262a', flatShading: true }),
  dirt: new THREE.MeshLambertMaterial({ color: '#6d5335', flatShading: true }),
  glass: new THREE.MeshLambertMaterial({
    color: '#3a6a86',
    flatShading: true,
    transparent: true,
    opacity: 0.82,
  }),
  bucket: new THREE.MeshLambertMaterial({ color: '#c9491a', flatShading: true }),
  under: new THREE.MeshLambertMaterial({ color: '#4a4a45', flatShading: true }),
  walk: new THREE.MeshLambertMaterial({ color: '#3a3a37', flatShading: true }),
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

export class Loader {
  root = new THREE.Group()
  /** linhas de contorno (podem ser desligadas no HUD) */
  outlines: THREE.LineSegments[] = []
  setOutlines(on: boolean) {
    for (const l of this.outlines) l.visible = on
  }


  private rear = new THREE.Group()
  private front = new THREE.Group()
  private boomPivot = new THREE.Group()
  readonly bucketPivot = new THREE.Group()
  /** desgaste acumulado (0 = nova, 1 = usada de obra) */
  wear = 0
  private wearBlobs: WearBlob[] = []
  /** volume útil no frame do pino (piso real medido em y ≈ −0,92) */
  readonly pocket = {
    c: new THREE.Vector3(0, -0.6, 0.6),
    r: new THREE.Vector3(1.1, 0.3, 0.55),
    /** boca da caçamba: normal para fora e um ponto do plano (frame do pino) */
    n: new THREE.Vector3(0, 0.86, 0.51).normalize(),
    o: new THREE.Vector3(0, -0.34, 0.8),
  }
  private tipObj = new THREE.Object3D()
  private cabObj = new THREE.Object3D()
  private headlight!: THREE.SpotLight
  grains: GranularLoad | null = null
  private pushVec = new THREE.Vector3()
  private burstAcc = 0
  private wheels: Wheel[] = []
  private cylinders: HydraulicCylinder[] = []

  // ---- estado
  x = 0
  z = 0
  yaw = 0
  speed = 0
  art = 0
  sink = 0
  slipping = false
  stuck = false
  private stuckTimer = 0

  swing = 0
  boom = -0.12
  curl = 0.25

  load = 0
  /** terra empurrada à frente da lâmina (m³ soltos) — vira monte na frente */
  bulk = 0
  private bulkCap = CAPACITY_M3 * 1.35
  private pile = new SoilPile({ width: 2.85, depth: 2.05 })
  private pileLayer = 0
  private pileTmp = new THREE.Vector3()
  private pushTimer = 0
  /** 1 = firme (a pá não tem o mesmo risco de tombar, mas o HUD usa) */
  stability = 1
  readonly capacity = CAPACITY_M3
  private mix = [0, 0, 0]
  digging = false
  stalled = false

  fuel = 1
  condition = 1
  hours = 0

  readonly events = { cut: 0, dump: 0, spill: 0 }

  private rutTimer = 0
  private jointActivity = 0
  private prevTipY = 0
  private cmdArm = { x: 0, y: 0 }

  constructor(
    private terrain: Terrain,
    spawn = { x: 0, z: 10 },
  ) {
    this.x = spawn.x
    this.z = spawn.z
    this.buildModel()
    // contorno de tinta nas peças grandes (estilo desenho técnico)
    this.outlines = addOutlines(this.root, 0.5)
    this.root.rotation.order = 'YXZ'
    this.root.add(this.rear, this.front)
    // monte de terra empurrado pela caçamba (fica no referencial da máquina)
    this.root.add(this.pile.mesh)
    this.placeOnGround(true)
  }

  // --------------------------------------------------------------- modelo
  private buildModel() {
    // ============================================ 1. QUADRO TRASEIRO
    const rearFrame = chamferBox(2.05, 0.62, 2.9, M.paintDark, 0.07)
    rearFrame.position.set(0, 1.12, -0.95)
    this.rear.add(rearFrame)
    const rearAxle = cylinder(0.22, 0.22, 2.1, M.dark, 10)
    rearAxle.rotation.z = Math.PI / 2
    rearAxle.position.set(0, WHEEL_R, -1.55)
    this.rear.add(rearAxle)
    for (const sx of [-1, 1]) {
      const diff = cylinder(0.3, 0.3, 0.34, M.under, 10)
      diff.rotation.z = Math.PI / 2
      diff.position.set(sx * 0.8, WHEEL_R, -1.55)
      this.rear.add(diff)
    }

    // capô do motor + grades laterais
    const hood = chamferBox(1.9, 1.0, 1.35, M.paint, 0.16)
    hood.position.set(0, 2.0, -1.85)
    this.rear.add(hood)
    const hoodTop = plate(1.78, 0.07, 1.24, M.paintDark)
    hoodTop.position.set(0, 2.48, -1.85)
    this.rear.add(hoodTop)
    for (const sx of [-1, 1]) {
      const lv = louverPanel(1.1, 0.56, 6, M.dark)
      lv.rotation.y = Math.PI / 2
      lv.position.set(sx * 0.96, 1.98, -1.85)
      this.rear.add(lv)
    }
    const rearLv = louverPanel(1.2, 0.5, 4, M.dark)
    rearLv.position.set(0, 1.98, -2.53)
    this.rear.add(rearLv)

    // contrapeso
    const cw = chamferBox(2.15, 1.2, 0.82, M.paint, 0.24)
    cw.position.set(0, 1.82, -2.58)
    this.rear.add(cw)
    const cwSkirt = chamferBox(1.95, 0.38, 0.62, M.paintDark, 0.14)
    cwSkirt.position.set(0, 1.24, -2.52)
    this.rear.add(cwSkirt)
    for (const y of [1.62, 1.94]) {
      const rib = plate(2.1, 0.06, 0.06, M.paintDark)
      rib.position.set(0, y, -3.0)
      this.rear.add(rib)
    }
    for (let k = 0; k < 7; k++) {
      const stripe = plate(0.3, 0.15, 0.04, k % 2 ? M.accent : M.paint)
      stripe.position.set(-0.9 + k * 0.3, 1.42, -2.94)
      stripe.rotation.z = 0.5
      this.rear.add(stripe)
    }
    const hitch = chamferBox(0.18, 0.22, 0.26, M.dark, 0.03)
    hitch.position.set(0, 1.24, -2.98)
    this.rear.add(hitch)

    // adesivo de frota nas laterais do contrapeso
    for (const side of [-1, 1]) {
      const d = decalPlate(0.7, 0.35, '12', 'GARIMPO')
      if (!d) break
      d.position.set(side * 1.077, 1.9, -2.58)
      d.rotation.y = side * Math.PI * 0.5
      this.rear.add(d)
    }

    // escapamento + filtro de ar
    this.rear.add(
      tube(
        [
          [0.66, 2.46, -2.05],
          [0.68, 2.76, -2.03],
          [0.68, 3.02, -1.97],
        ],
        0.075,
        M.dark,
      ),
    )
    const exShield = cylinder(0.15, 0.15, 0.26, M.steelLight, 10)
    exShield.position.set(0.68, 2.76, -2.03)
    this.rear.add(exShield)
    const airbox = cylinder(0.22, 0.22, 0.54, M.under, 12)
    airbox.position.set(-0.6, 2.44, -2.12)
    this.rear.add(airbox)
    const airLid = cylinder(0.26, 0.24, 0.09, M.dark, 12)
    airLid.position.set(-0.6, 2.74, -2.12)
    this.rear.add(airLid)

    // para-lamas traseiros + abas de barro
    for (const sx of [-1, 1]) {
      // para-lama em arco, colado no pneu
      const arch = fenderArch(WHEEL_R + 0.1, 0.72, M.paint, M.paintDark)
      arch.position.set(sx * TRACK_HALF_W, WHEEL_R, -1.55)
      this.rear.add(arch)
      // aba de barro na traseira do para-lama
      const mudFlap = plate(0.7, 0.46, 0.05, M.dark)
      mudFlap.position.set(sx * TRACK_HALF_W, 0.86, -2.4)
      this.rear.add(mudFlap)
      const flapBracket = plate(0.72, 0.06, 0.08, M.steel)
      flapBracket.position.set(sx * TRACK_HALF_W, 1.08, -2.4)
      this.rear.add(flapBracket)
    }

    // tanque de combustível + degraus de acesso (esquerda)
    const fuelTank = chamferBox(0.46, 0.66, 0.9, M.paintDark, 0.06)
    fuelTank.position.set(-1.02, 1.02, -0.66)
    this.rear.add(fuelTank)
    const fuelCap = cylinder(0.1, 0.1, 0.07, M.steel, 8)
    fuelCap.position.set(-1.02, 1.36, -1.04)
    this.rear.add(fuelCap)
    for (let k = 0; k < 3; k++) {
      const step = treadPlate(0.36, 0.26, M.walk, M.steelLight)
      step.position.set(-1.08, 0.48 + k * 0.34, -0.16 + k * 0.12)
      this.rear.add(step)
    }
    for (const zz of [-0.3, 0.08]) {
      const rail = plate(0.05, 0.96, 0.05, M.under)
      rail.position.set(-1.14, 0.78, zz)
      this.rear.add(rail)
    }
    // corrimão do lado esquerdo (acesso ao capô)
    this.rear.add(
      tube(
        [
          [-0.84, 2.46, -1.26],
          [-0.86, 2.82, -1.28],
          [-0.86, 2.82, -2.4],
          [-0.84, 2.46, -2.42],
        ],
        0.03,
        M.steel,
      ),
    )
    for (const zz of [-1.28, -1.85, -2.4]) {
      const post = cylinder(0.028, 0.028, 0.36, M.steel, 6)
      post.position.set(-0.86, 2.64, zz)
      this.rear.add(post)
    }

    // faixa creme (livery) nos costados + teto da cabine
    for (const sx of [-1, 1]) {
      const livery = plate(0.03, 0.1, 2.6, M.cream)
      livery.position.set(sx * 1.03, 1.32, -1.2)
      this.rear.add(livery)
    }
    const cabRoof = plate(1.14, 0.04, 1.6, M.cream)
    cabRoof.position.set(0, 3.1, -0.12)
    this.rear.add(cabRoof)

    // adesivo lateral + lanternas traseiras
    for (const sx of [-1, 1]) {
      const decal = plate(0.02, 0.26, 0.6, M.steelLight)
      decal.position.set(sx * 0.98, 1.96, -1.24)
      this.rear.add(decal)
      const mark = plate(0.02, 0.13, 0.2, M.dark)
      mark.position.set(sx * 0.995, 1.96, -1.05)
      this.rear.add(mark)
      const lamp = workLight(M.dark, M.lamp, 0.14)
      lamp.position.set(sx * 0.9, 1.9, -2.9)
      lamp.rotation.y = Math.PI
      this.rear.add(lamp)
    }

    // engate de articulação (pino vertical)
    const hingeBase = chamferBox(1.0, 1.1, 0.52, M.steel, 0.05)
    hingeBase.position.set(0, 1.2, 0.55)
    this.rear.add(hingeBase)
    const hingePin = cylinder(0.16, 0.16, 1.2, M.steelLight, 10)
    hingePin.position.set(0, 1.28, 0.55)
    this.rear.add(hingePin)
    boltRing(this.rear, 0.45, 6, 0.032, 0.06, M.dark, 'y', [0, 1.78, 0.55])

    // ============================================ 2. CABINE (no quadro traseiro)
    const cabX = 0
    const cabZ = -0.12
    const cab = operatorCab(1.16, 1.62, 1.66, M.paint, M.dark, M.glass, M.seat)
    cab.group.position.set(cabX, 1.48, cabZ)
    this.rear.add(cab.group)
    const cabSkirt = chamferBox(1.24, 0.16, 1.74, M.paintDark, 0.03)
    cabSkirt.position.set(cabX, 1.44, cabZ)
    this.rear.add(cabSkirt)
    const doorFrame = plate(0.04, 1.3, 1.36, M.paintDark)
    doorFrame.position.set(cabX - 0.6, 2.2, cabZ)
    this.rear.add(doorFrame)
    const doorGlass = plate(0.02, 1.1, 1.14, M.glass)
    doorGlass.position.set(cabX - 0.625, 2.22, cabZ)
    this.rear.add(doorGlass)
    const handle = plate(0.05, 0.1, 0.2, M.steelLight)
    handle.position.set(cabX - 0.65, 2.34, cabZ + 0.42)
    this.rear.add(handle)
    for (const zz of [-0.5, 0.36]) {
      const hinge = cylinder(0.035, 0.035, 0.12, M.steel, 6)
      hinge.position.set(cabX - 0.65, 1.94, cabZ + zz)
      this.rear.add(hinge)
    }
    const wiper = plate(0.5, 0.03, 0.028, M.dark)
    wiper.position.set(cabX + 0.16, 2.62, cabZ + 0.82)
    wiper.rotation.z = 0.32
    this.rear.add(wiper)
    const beacon = cylinder(0.09, 0.085, 0.17, M.lamp, 8)
    beacon.position.set(cabX + 0.42, 3.16, cabZ - 0.6)
    this.rear.add(beacon)
    for (const lx of [cabX + 0.34, cabX - 0.34]) {
      const lamp = workLight(M.dark, M.lamp, 0.17)
      lamp.position.set(lx, 3.04, cabZ + 0.84)
      this.rear.add(lamp)
    }
    this.rear.add(
      tube(
        [
          [cabX - 0.56, 2.96, cabZ + 0.76],
          [cabX - 0.74, 3.1, cabZ + 0.88],
          [cabX - 0.8, 3.04, cabZ + 1.02],
        ],
        0.022,
        M.steel,
      ),
    )
    const mirror = plate(0.04, 0.28, 0.32, M.dark)
    mirror.position.set(cabX - 0.8, 3.02, cabZ + 1.04)
    this.rear.add(mirror)
    this.cabObj.position.set(cabX, 2.48, cabZ + 0.2)
    this.rear.add(this.cabObj)

    const light = new THREE.SpotLight(0xfff1cb, 0, 55, 0.66, 0.5, 1.15)
    light.position.set(cabX, 3.06, cabZ + 0.86)
    light.target.position.set(0, 0.2, 16)
    this.rear.add(light)
    this.rear.add(light.target)
    this.headlight = light

    // ============================================ 3. QUADRO DIANTEIRO
    const frontFrame = chamferBox(1.82, 0.62, 1.7, M.paintDark, 0.07)
    frontFrame.position.set(0, 1.12, 0.32)
    this.front.add(frontFrame)
    const frontAxle = cylinder(0.22, 0.22, 2.0, M.dark, 10)
    frontAxle.rotation.z = Math.PI / 2
    frontAxle.position.set(0, WHEEL_R, 0.8)
    this.front.add(frontAxle)
    const tankPlate = plate(0.9, 0.04, 0.6, M.paintDark)
    tankPlate.position.set(0, 1.44, -0.2)
    this.front.add(tankPlate)

    for (const sx of [-1, 1]) {
      const arch = fenderArch(WHEEL_R + 0.1, 0.72, M.paint, M.paintDark)
      arch.position.set(sx * TRACK_HALF_W, WHEEL_R, 0.8)
      this.front.add(arch)
      // degrau de acesso apoiado no para-lama
      const stepBracket = plate(0.3, 0.06, 0.3, M.steel)
      stepBracket.position.set(sx * 1.34, 1.6, 0.35)
      this.front.add(stepBracket)
      const step = treadPlate(0.34, 0.3, M.walk, M.steelLight)
      step.position.set(sx * 1.34, 1.66, 0.35)
      this.front.add(step)
    }

    // torres do braço de levante
    for (const sx of [-1, 1]) {
      const tower = extrudedProfile(
        [
          [0.0, 0.62],
          [0.4, 0.7],
          [0.7, 0.48],
          [0.66, -0.14],
          [0.26, -0.3],
          [0.0, -0.2],
        ],
        0.3,
        M.paint,
      )
      tower.position.set(sx * 0.9, 1.38, 0.2)
      this.front.add(tower)
      const pin = cylinder(0.14, 0.14, 0.34, M.steelLight, 10)
      pin.rotation.z = Math.PI / 2
      pin.position.set(sx * 0.9, 1.38, 0.78)
      this.front.add(pin)
      boltRing(this.front, 0.1, 6, 0.022, 0.4, M.dark, 'x', [sx * 0.9, 1.38, 0.78])
      const tipPin = cylinder(0.1, 0.1, 0.3, M.steelLight, 8)
      tipPin.rotation.z = Math.PI / 2
      tipPin.position.set(sx * 0.9, 2.04, 0.62)
      this.front.add(tipPin)
    }
    const towerCross = chamferBox(1.66, 0.16, 0.18, M.paintDark, 0.02)
    towerCross.position.set(0, 1.94, 0.4)
    this.front.add(towerCross)

    // ============================================ 4. BRAÇO DE LEVANTE
    this.boomPivot.position.set(0, 1.36, 0.78)
    this.front.add(this.boomPivot)

    for (const sx of [-1, 1]) {
      const arm = extrudedProfile(
        [
          [0.0, -0.5],
          [0.6, -0.62],
          [1.45, -0.46],
          [ARM_LEN * 0.9, -0.26],
          [ARM_LEN, -0.26],
          [ARM_LEN, 0.24],
          [1.95, 0.38],
          [1.05, 0.68],
          [0.32, 0.7],
          [0.0, 0.46],
        ],
        0.36,
        M.paint,
      )
      arm.position.set(sx * 0.86, 0, 0)
      this.boomPivot.add(arm)
      const pinJoint = cylinder(0.12, 0.12, 0.36, M.steelLight, 8)
      pinJoint.rotation.z = Math.PI / 2
      pinJoint.position.set(sx * 0.86, 0, ARM_LEN * 0.96)
      this.boomPivot.add(pinJoint)
      const ear = chamferBox(0.14, 0.26, 0.28, M.paintDark, 0.02)
      ear.position.set(sx * 0.7, -0.34, 1.2)
      this.boomPivot.add(ear)
    }
    const cross = chamferBox(2.0, 0.2, 0.22, M.paint, 0.02)
    cross.position.set(0, 0.04, ARM_LEN * 0.5)
    this.boomPivot.add(cross)

    // ===== BALANCIM (Z-BAR) + TIRANTE DE INCLINAÇÃO =====
    // A pá carregadeira real não tem o cilindro indo direto na caçamba: ele
    // empurra um balancim que gira no braço, e o tirante leva o movimento ao
    // olhal da caçamba. É o mesmo 4-barras da escavadeira, em outra posição.
    this.buildTiltLinkage()
    // mangueiras presas na face externa dos braços (2 linhas por lado)
    for (const sx of [-1, 1]) {
      for (const dz of [0, 0.1]) {
        this.boomPivot.add(
          tube(
            [
              [sx * 1.04, 0.3 + dz * 0.4, -0.02],
              [sx * 1.06, 0.46 + dz * 0.4, ARM_LEN * 0.45],
              [sx * 0.98, 0.34 + dz * 0.4, ARM_LEN * 0.8],
            ],
            0.03,
            M.accent,
          ),
        )
      }
      for (const zz of [0.35, 1.2, 2.0]) {
        const clamp = chamferBox(0.07, 0.055, 0.09, M.accent, 0.01)
        clamp.position.set(sx * 1.05, 0.42, zz)
        this.boomPivot.add(clamp)
        const bolt = cylinder(0.016, 0.016, 0.05, M.steelLight, 6)
        bolt.rotation.z = Math.PI / 2
        bolt.position.set(sx * 1.09, 0.42, zz)
        this.boomPivot.add(bolt)
      }
    }
    // laço de mangueira no pino do braço
    for (const sx of [-1, 1]) {
      this.front.add(
        tube(
          [
            [sx * 0.62, 1.5, 0.5],
            [sx * 0.72, 1.28, 0.62],
            [sx * 0.8, 1.16, 0.86],
            [sx * 0.9, 1.34, 1.0],
          ],
          0.028,
          M.accent,
        ),
      )
    }

    // ============================================ 5. CAÇAMBA
    this.bucketPivot.position.set(0, 0, ARM_LEN)
    this.boomPivot.add(this.bucketPivot)
    this.bucketPivot.add(bucketShell(2.5, M.bucket, M.steel, 6, M.dark))
    for (const sx of [-1, 1]) {
      const cutter = plate(0.07, 0.3, 0.5, M.steel)
      cutter.position.set(sx * 1.22, -0.28, 0.82)
      cutter.rotation.x = 0.18
      this.bucketPivot.add(cutter)
    }

    this.tipObj.position.set(0, -0.42, 0.96)
    this.bucketPivot.add(this.tipObj)

    // ---- desgaste progressivo (manchas que aparecem com o serviço)
    for (let i = 0; i < 8; i++) {
      const side = i % 2 ? 1 : -1
      const b = wearBlob(M.dirt, 0.46 + (i % 3) * 0.14, 0.12, 0.5 + (i % 2) * 0.2, 0.05 * i)
      b.mesh.position.set(side * (TRACK_HALF_W + 0.14), 0.2, -1.4 + i * 0.42)
      this.root.add(b.mesh)
      this.wearBlobs.push(b)
    }
    for (let i = 0; i < 4; i++) {
      const b = wearBlob(M.dirt, 0.3, 0.1, 0.24, 0.1 + 0.14 * i)
      b.mesh.position.set(-0.5 + i * 0.34, 0.06, 0.3 + i * 0.12)
      this.bucketPivot.add(b.mesh)
      this.wearBlobs.push(b)
    }

    // ============================================ 6. HIDRÁULICA
    for (const sx of [-1, 1]) {
      this.addCylinder(
        this.anchor(this.front, sx * 1.0, 0.86, 0.42),
        this.anchor(this.boomPivot, sx * 0.7, -0.34, 1.26),
        0.12,
      )
      this.addCylinder(
        this.anchor(this.boomPivot, sx * 0.28, 0.58, ARM_LEN * 0.42),
        this.crankRear,
        0.085,
      )
      this.addCylinder(
        this.anchor(this.rear, sx * 0.68, 1.06, 0.3),
        this.anchor(this.front, sx * 0.56, 1.06, -0.02),
        0.08,
      )
    }

    // ============================================ 7. RODAS
    const tirePositions: Array<[number, number, boolean]> = [
      [-TRACK_HALF_W, -1.55, false],
      [TRACK_HALF_W, -1.55, false],
      [-TRACK_HALF_W, 0.8, true],
      [TRACK_HALF_W, 0.8, true],
    ]
    for (const [x, z, isFront] of tirePositions) {
      const w = wheelAssembly(WHEEL_R, 0.6, M.rubber, M.steelLight, 12)
      w.group.position.set(x, WHEEL_R, z)
      if (isFront) this.front.add(w.group)
      else this.rear.add(w.group)
      this.wheels.push(w)
    }

    this.root.updateMatrixWorld(true)
    this.calibrateBucket()
    this.updateCylinders()
  }

  /** apoia a caçamba no chão na pose inicial */
  private calibrateBucket() {
    this.curl = 0.14
    this.bucketPivot.rotation.x = -this.curl
    const tmp = new THREE.Vector3()
    let best = { boom: -0.2, cost: Infinity }
    for (let b = -0.45; b <= 0.05; b += 0.01) {
      this.boom = b
      this.boomPivot.rotation.x = -b
      this.root.updateMatrixWorld(true)
      this.tipObj.getWorldPosition(tmp)
      const cost = Math.abs(tmp.y - 0.05) + Math.abs(tmp.z - 4.7) * 0.15
      if (cost < best.cost) best = { boom: b, cost }
    }
    this.boom = best.boom
    this.boomPivot.rotation.x = -this.boom
    this.root.updateMatrixWorld(true)
  }

  private anchor(parent: THREE.Object3D, x: number, y: number, z: number) {
    const o = new THREE.Object3D()
    o.position.set(x, y, z)
    parent.add(o)
    return o
  }

  // ------------------------------------------------- balancim (Z-bar)
  private crank = new THREE.Group()
  private crankRear = new THREE.Object3D()
  private tiltLink = new THREE.Group()
  private crankPivot = new THREE.Vector3(0, 0.56, ARM_LEN * 0.72)
  private readonly crankLen = 0.46
  private readonly tiltLen = 0.52
  /** olhal da caçamba (frame da caçamba) onde o tirante encaixa */
  private readonly lugLocal = new THREE.Vector3(0, 0.6, -0.22)
  private lastLinkSol: { y: number; z: number } | null = null

  private buildTiltLinkage() {
    this.crank.position.copy(this.crankPivot)
    this.boomPivot.add(this.crank)
    // balancim: duas chapas com formato de triângulo + almas
    for (const sx of [-1, 1]) {
      const arm = chamferBox(0.05, 0.2, this.crankLen, M.paint, 0.02)
      arm.position.set(sx * 0.3, 0, this.crankLen / 2)
      this.crank.add(arm)
      const bossFront = cylinder(0.075, 0.075, 0.06, M.steel, 8)
      bossFront.rotation.z = Math.PI / 2
      bossFront.position.set(sx * 0.3, 0, this.crankLen - 0.02)
      this.crank.add(bossFront)
      const bossRear = cylinder(0.075, 0.075, 0.06, M.steel, 8)
      bossRear.rotation.z = Math.PI / 2
      bossRear.position.set(sx * 0.3, 0, 0.02)
      this.crank.add(bossRear)
      const bossMid = cylinder(0.09, 0.09, 0.06, M.steel, 8)
      bossMid.rotation.z = Math.PI / 2
      bossMid.position.set(sx * 0.3, 0, this.crankLen * 0.45)
      this.crank.add(bossMid)
    }
    const web = chamferBox(0.3, 0.16, 0.16, M.paint, 0.02)
    web.position.set(0, 0, this.crankLen * 0.5)
    this.crank.add(web)
    // pino do balancim no braço
    const crankPin = cylinder(0.08, 0.08, 0.66, M.steelLight, 8)
    crankPin.rotation.z = Math.PI / 2
    crankPin.position.copy(this.crankPivot)
    this.boomPivot.add(crankPin)

    // tirante (dog bone) do balancim até o olhal da caçamba
    const bar = chamferBox(0.11, 0.16, this.tiltLen, M.steel, 0.02)
    bar.position.z = this.tiltLen / 2
    this.tiltLink.add(bar)
    for (const zz of [0.04, this.tiltLen - 0.04]) {
      const eye = cylinder(0.07, 0.07, 0.13, M.paintDark, 8)
      eye.rotation.z = Math.PI / 2
      eye.position.set(0, 0, zz)
      this.tiltLink.add(eye)
    }
    this.boomPivot.add(this.tiltLink)

    // ponta traseira do balancim = berço do cilindro
    this.boomPivot.add(this.crankRear)
    this.solveLinkage()
  }

  private solveLinkage() {
    if (!this.crank.parent) return
    // olhal da caçamba levado para o frame do braço (rotação x = -curl)
    const phi = -this.curl
    const cos = Math.cos(phi)
    const sin = Math.sin(phi)
    const lugY = this.lugLocal.y * cos - this.lugLocal.z * sin
    const lugZ = ARM_LEN + this.lugLocal.y * sin + this.lugLocal.z * cos

    const ay = this.crankPivot.y
    const az = this.crankPivot.z
    const dy = lugY - ay
    const dz = lugZ - az
    const d = Math.hypot(dy, dz)
    const L1 = this.crankLen
    const L2 = this.tiltLen
    if (d < 1e-4 || d > L1 + L2 || d < Math.abs(L1 - L2)) return
    const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d)
    const h2 = L1 * L1 - a * a
    if (h2 < 0) return
    const hh = Math.sqrt(h2)
    const uy = dy / d
    const uz = dz / d
    const c1 = { y: ay + (uy * a - uz * hh), z: az + (uz * a + uy * hh) }
    const c2 = { y: ay + (uy * a + uz * hh), z: az + (uz * a - uy * hh) }
    let pick = c1
    if (this.lastLinkSol) {
      const d1 = (c1.y - this.lastLinkSol.y) ** 2 + (c1.z - this.lastLinkSol.z) ** 2
      const d2 = (c2.y - this.lastLinkSol.y) ** 2 + (c2.z - this.lastLinkSol.z) ** 2
      pick = d1 <= d2 ? c1 : c2
    } else {
      pick = c1.y <= c2.y ? c1 : c2
    }
    this.lastLinkSol = pick

    const ang = Math.atan2(-(pick.y - ay), pick.z - az)
    this.crank.rotation.x = ang
    // a ponta traseira fica do outro lado do pino (é onde o cilindro empurra)
    // a ponta traseira fica do outro lado do pino (é onde o cilindro empurra)
    this.crankRear.position.set(0, ay + Math.sin(ang) * 0.26, az - Math.cos(ang) * 0.26)
    this.tiltLink.position.set(0, pick.y, pick.z)
    this.tiltLink.rotation.x = Math.atan2(-(lugY - pick.y), lugZ - pick.z)
  }

  private addCylinder(a: THREE.Object3D, b: THREE.Object3D, r: number) {
    this.cylinders.push(new HydraulicCylinder(this.root, a, b, r, M.paintDark, M.steelLight))
  }

  private updateCylinders() {
    for (const c of this.cylinders) c.update()
  }

  // --------------------------------------------------------------- leitura
  get tipWorld(): THREE.Vector3 {
    return this.tipObj.getWorldPosition(new THREE.Vector3())
  }

  get seatWorld(): THREE.Vector3 {
    return this.cabObj.getWorldPosition(new THREE.Vector3())
  }

  get cabWorld(): THREE.Vector3 {
    return this.cabObj.getWorldPosition(new THREE.Vector3())
  }

  get position(): THREE.Vector3 {
    return new THREE.Vector3(this.x, this.root.position.y, this.z)
  }

  get rpm(): number {
    const work = Math.min(1, Math.abs(this.speed) * 0.35 + this.jointActivity * 0.4)
    return THREE.MathUtils.clamp(0.22 + work, 0, 1)
  }

  get hydraulicIntensity(): number {
    return THREE.MathUtils.clamp(this.jointActivity, 0, 1)
  }

  get mixCohesion(): number {
    const total = this.mix[0] + this.mix[1] + this.mix[2]
    if (total < 1e-5) return 0.6
    return (
      (this.mix[0] * LAYERS[0].cohesion + this.mix[1] * LAYERS[1].cohesion + this.mix[2] * LAYERS[2].cohesion) /
      total
    )
  }

  refuel() {
    this.fuel = 1
  }

  setLights(night: boolean, rain = false) {
    this.headlight.intensity = night ? 320 : rain ? 55 : 0
  }

  // --------------------------------------------------------------- update
  update(dt: number, input: Input) {
    this.cmdArm = input.arm
    this.events.cut = 0
    this.events.dump = 0
    this.events.spill = 0

    if (this.fuel <= 0.001) dt = 0
    else this.fuel = Math.max(0, this.fuel - (0.00026 + this.rpm * 0.0012) * dt)
    this.hours += dt / 3600
    this.condition = Math.max(0.2, this.condition - 0.000018 * this.rpm * dt)

    this.updateDrive(dt, input)

    const before = this.boom + this.curl
    const loadFactor = (1 - 0.35 * this.load) * (0.78 + 0.22 * this.condition)
    const stall = this.digging ? 0.62 : 1

    // braço de levante: sobe com -Y do analógico
    this.boom = THREE.MathUtils.clamp(this.boom + -input.arm.y * 0.55 * loadFactor * stall * dt, -0.45, 0.85)
    // caçamba: X do analógico ou botões
    const curlCmd = Math.abs(input.arm.x) > 0.1 ? input.arm.x : input.bucketCmd
    this.curl = THREE.MathUtils.clamp(this.curl + curlCmd * 1.0 * loadFactor * stall * dt, -1.1, 1.15)

    this.jointActivity =
      (Math.abs(this.boom + this.curl - before) / Math.max(dt, 1e-4)) * 1.4 + Math.abs(input.track.x) * 0.3

    this.boomPivot.rotation.x = -this.boom
    this.bucketPivot.rotation.x = -this.curl
    this.solveLinkage()

    this.placeOnGround(false)
    this.followGround(input)
    this.updateSoil(dt)

    this.updateCylinders()

    const work = Math.min(1, Math.abs(this.speed) / 3.2) * 0.7 + (this.digging ? 0.5 : 0)
    this.wear = Math.min(1, this.wear + dt * work * 0.012)
    applyWear(this.wearBlobs, this.wear)

    this.grains?.setFill(this.load, this.bucketPivot)
    // o que escorreu pela boca some da carga da máquina (nada de HUD mentindo)
    if (this.grains && this.grains.escaped > 0) {
      this.load = Math.max(0, this.load - this.grains.escaped / this.capacity)
      this.grains.escaped = 0
    }

    // resistência ao cavar: a máquina perde velocidade ao enterrar a caçamba
    if (this.digging) this.speed *= 1 - 1.1 * dt

    // giro dos pneus (banda de rodagem acompanha a velocidade)
    for (const w of this.wheels) w.spin((this.speed / WHEEL_R) * dt)
  }

  // --------------------------------------------------------------- rodagem
  private updateDrive(dt: number, input: Input) {
    const layer = LAYERS[this.terrain.layerAt(this.x, this.z)]
    const h = this.terrain.heightAt(this.x, this.z)
    const wet = h < this.terrain.waterLevel + 0.9
    const slope = this.terrain.slopeAt(this.x, this.z)

    let grip = layer.friction
    grip *= wet ? 0.55 : 1
    grip *= 1 - 0.4 * this.terrain.wetness
    grip *= THREE.MathUtils.clamp(1 - slope * 1.1, 0.3, 1)
    grip *= 1 - 0.5 * this.sink
    grip = Math.max(0.14, grip)

    // articulação
    const artTarget = input.track.x * MAX_ART
    const artRate = 1.5 * dt
    this.art += THREE.MathUtils.clamp(artTarget - this.art, -artRate, artRate)
    this.front.rotation.y = -this.art

    // velocidade (peso da carga reduz)
    const top = 2.7 * (1 - 0.28 * this.load) * grip
    const target = input.track.y > 0 ? input.track.y * top : input.track.y * top * 1.1
    const accel = (2.4 + 1.6 * grip) * dt
    this.speed += THREE.MathUtils.clamp(target - this.speed, -accel, accel)
    if (Math.abs(input.track.y) < 0.05) this.speed *= 1 - 2.2 * dt

    // patinação: pedir muito em solo ruim
    const demand = Math.abs(input.track.y)
    this.slipping = demand > 0.55 && grip < 0.6 && Math.abs(this.speed) < 1.0
    this.sink = THREE.MathUtils.clamp(this.sink + (this.slipping ? 0.42 : -0.2) * dt, 0, 1)

    if (this.sink > 0.8 && Math.abs(this.speed) < 0.25) this.stuckTimer += dt
    else this.stuckTimer = Math.max(0, this.stuckTimer - dt * 0.5)
    this.stuck = this.stuckTimer > 1.2
    if (this.stuck && input.track.y < -0.2) this.sink = Math.max(0, this.sink - 0.4 * dt)

    // cinemática articulada (o chassi dobra: a frente "puxa" o rumo)
    this.yaw += (this.speed / WHEELBASE) * Math.tan(this.art) * dt
    this.x += Math.sin(this.yaw) * this.speed * dt
    this.z += Math.cos(this.yaw) * this.speed * dt
    const lim = this.terrain.size / 2 - 6
    this.x = THREE.MathUtils.clamp(this.x, -lim, lim)
    this.z = THREE.MathUtils.clamp(this.z, -lim, lim)

    // sulco duplo
    this.rutTimer += dt
    if (this.rutTimer > 0.14 && Math.abs(this.speed) > 0.12) {
      this.rutTimer = 0
      const rx = -Math.cos(this.yaw)
      const rz = Math.sin(this.yaw)
      const depth = 0.045 + 0.05 * this.sink * (1 + 0.9 * this.terrain.wetness)
      for (const [side, along] of [
        [-1, -1.5],
        [1, -1.5],
        [-1, 1.35],
        [1, 1.35],
      ] as Array<[number, number]>) {
        const wx2 = this.x + rx * side * TRACK_HALF_W + Math.sin(this.yaw) * along
        const wz2 = this.z + rz * side * TRACK_HALF_W + Math.cos(this.yaw) * along
        this.terrain.rut(wx2, wz2, 0.42, depth, 1)
        this.grains?.compactAt(wx2, wz2, 0.7)
      }
    }
    this.smoothBlade(dt)
  }

  /**
   * A pá varrendo o chão alisa a terra solta (o "pás alisam a terra" do pedido):
   * só vale quando a caçamba está rasando o solo e a máquina anda.
   */
  private smoothTimer = 0
  private smoothBlade(dt: number) {
    this.smoothTimer += dt
    if (this.smoothTimer < 0.12) return
    this.smoothTimer = 0
    if (Math.abs(this.speed) < 0.15 || !this.grains) return
    if (this.tipWorld.y - this.terrain.heightAt(this.tipWorld.x, this.tipWorld.z) > 0.35) return
    const fx = Math.sin(this.yaw + this.art)
    const fz = Math.cos(this.yaw + this.art)
    const rx = Math.cos(this.yaw + this.art)
    const rz = -Math.sin(this.yaw + this.art)
    for (const o of [-0.9, -0.3, 0.3, 0.9]) {
      this.grains.compactAt(this.tipWorld.x + rx * o, this.tipWorld.z + rz * o, 0.55)
    }
  }

  // --------------------------------------------------------------- solo
  /**
   * "Flutuação" (float): braço todo baixo e operador não levantando —
   * a caçamba acompanha o terreno em vez de ficar boiando no ar.
   * É o comportamento real da pá carregadeira raspando o chão.
   */
  private followGround(input: Input) {
    if (this.boom > -0.35 || input.arm.y < -0.15) return
    const tip = this.tipWorld
    const g = this.terrain.heightAt(tip.x, tip.z)
    const diff = tip.y - g

    // braço no fim de curso: a caçamba "flutua" raspando o terreno
    if (diff > 0.05) {
      this.boom = Math.max(-0.9, this.boom - Math.min(0.03, diff * 0.16))
    } else if (diff < -0.18) {
      this.boom = Math.min(0.1, this.boom + Math.min(0.02, -diff * 0.1))
    }
    this.boomPivot.rotation.x = -this.boom
  }

  private updateSoil(dt: number) {
    const tip = this.tipWorld
    const ground = this.terrain.heightAt(tip.x, tip.z)
    const penetration = ground - tip.y
    const rising = tip.y > this.prevTipY + 0.002
    this.prevTipY = tip.y

    // a pá carrega **empurrando**: caçamba encostada no chão + máquina andando
    const near = tip.y < ground + 0.2
    const pushing = Math.abs(this.speed) > 0.15 || this.curl > 0.45
    const lifting = this.cmdArm.y < -0.25
    const intent = this.curl > -0.4 && !lifting
    this.digging = near && intent && pushing && this.load < 0.995
    this.stalled = near && this.load > 0.88 && pushing

    if (this.digging) {
      const layerIdx = this.terrain.layerAt(tip.x, tip.z)
      const bite = THREE.MathUtils.clamp(0.32 + Math.abs(this.speed) * 0.55, 0.25, 1.1)
      const rate = 0.3 * bite * (this.stalled ? 0.3 : 1) * (penetration > 0 ? 1.15 : 0.85)
      const removed = this.terrain.cut(tip.x, tip.z, 1.4, rate * dt)
      if (removed > 0) {
        this.burstAcc += dt
        if (this.grains && this.burstAcc > 0.06) {
          this.burstAcc = 0
          this.grains.burst(tip, 3, 1.6)
        }
        this.events.cut += removed
        this.mix[layerIdx] += removed
        this.load = Math.min(1, this.load + removed / this.capacity)
        // parte do que a caçamba raspa fica empurrada à frente (efeito lâmina)
        if (Math.abs(this.speed) > 0.12) {
          const room = this.bulkCap - this.bulk
          const gain = removed * 0.85
          if (gain > room) {
            // monte cheio: transborda pelos cantos da lâmina
            const side = Math.min(gain - room, 0.9)
            if (side > 0.001) {
              const yaw = this.yaw
              const sx = Math.cos(yaw) * 0.95
              const sz = -Math.sin(yaw) * 0.95
              this.terrain.addMaterial(tip.x + sx, tip.z + sz, 0.7, side * 0.5)
              this.terrain.addMaterial(tip.x - sx, tip.z - sz, 0.7, side * 0.5)
              this.grains?.burst(tip, 2, 2.2)
            }
            this.bulk = this.bulkCap
          } else {
            this.bulk += gain
          }
          this.pileLayer = layerIdx
          this.pushTimer = 0.9
        }
      }
    }

    // derrama quando vira a caçamba pra frente (curl negativo) ou por inclinação
    const tilt = Math.max(0, -this.curl - 0.25) / 0.85
    if (this.load > 0.1 && tilt > 0) {
      const spill = tilt * (1 - this.mixCohesion) * 0.5 * dt * this.capacity
      this.spill(spill)
    }

    this.updatePile(dt, tip, ground)

    if (this.curl < -0.4 && this.load > 0.02) {
      const volume = Math.min(this.load * this.capacity, 5.0 * dt) * 0.92
      this.events.dump += volume
      this.emitDirt(volume)
      this.terrain.addMaterial(tip.x, tip.z, 1.9, volume)
      this.load = Math.max(0, this.load - volume / this.capacity)
      if (this.load < 0.02) this.mix = [0, 0, 0]
    }
  }

  /** monte à frente da lâmina: cresce empurrando, assenta no chão quando para */
  private updatePile(dt: number, tip: THREE.Vector3, ground: number) {
    this.pushTimer = Math.max(0, this.pushTimer - dt)
    const pushing = this.digging || this.pushTimer > 0
    const high = tip.y > ground + 0.42

    if (pushing && !high) {
      this.root.updateMatrixWorld()
      const local = this.root.worldToLocal(this.pileTmp.copy(tip))
      const a = THREE.MathUtils.clamp(this.bulk / this.bulkCap, 0, 1)
      this.pile.setAmount(a, this.pileLayer)
      this.pile.place(local.x, 0.02, local.z - 0.08, 0.66 + a * 0.34)
    } else if (this.bulk > 0.001) {
      // caçamba levantou (ou parou): a leira fica no chão de verdade
      const dv = Math.min(this.bulk, this.bulk * 2.6 * dt + 0.004)
      this.bulk -= dv
      const a = THREE.MathUtils.clamp(this.bulk / this.bulkCap, 0, 1)
      this.pile.setAmount(a, this.pileLayer)
      // leira larga como a lâmina: espalha em 3 pontos transversais
      const rx = Math.cos(this.yaw) * 0.85
      const rz = -Math.sin(this.yaw) * 0.85
      for (const k of [-1, 0, 1]) {
        this.terrain.addMaterial(tip.x + rx * k, tip.z + rz * k, 1.15, dv / 3)
      }
      if (this.bulk < 0.002) {
        this.bulk = 0
        this.pile.setAmount(0, this.pileLayer)
      }
    } else {
      this.pile.setAmount(0, this.pileLayer)
    }
  }

  private spill(volume: number) {
    if (volume <= 0 || this.load <= 0) return
    const tip = this.tipWorld
    this.events.spill += volume
    this.emitDirt(volume)
    this.terrain.addMaterial(tip.x, tip.z, 1.1, volume)
    this.load = Math.max(0, this.load - volume / this.capacity)
  }

  private emitDirt(volume: number) {
    if (!this.grains) return
    this.pushVec.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)).multiplyScalar(this.speed * 0.5)
    this.grains.release(volume, this.tipWorld, this.pushVec, this.bucketPivot)
  }

  private placeOnGround(snap: boolean) {
    const quad = this.terrain.sampleQuad(this.x, this.z, TRACK_HALF_W, WHEELBASE / 2)
    const targetY = quad.y + 0.02 - this.sink * 0.24
    this.root.position.x = this.x
    this.root.position.z = this.z
    this.root.position.y = snap ? targetY : THREE.MathUtils.lerp(this.root.position.y, targetY, 0.2)
    this.root.rotation.y = this.yaw
    this.root.rotation.x = -quad.pitch * 0.75
    this.root.rotation.z = quad.roll * 0.75
  }
}
