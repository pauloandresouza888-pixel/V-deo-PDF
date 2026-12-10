import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { M } from './excavator'
import {
  chamferBox,
  cylinder,
  extrudedProfile,
  operatorCab,
  plate,
  tube,
  workLight,
  type TrackBelt,
} from './parts'
import type { ExcavatorRig } from './excavatorRig'

/**
 * Escavadeira hidráulica de esteira — modelada do zero, peça por peça.
 *
 * As peças grandes (lança, braço, contrapeso, capô, quadro da esteira) são
 * **perfil extrudado**: a silhueta lateral é desenhada em 2D e extrudada na
 * largura. É assim que se modela lança de escavadeira — não com caixa. O resto
 * (pinos, cilindros, mangueiras, corrimão, degraus, faróis) é peça solta em
 * cima, e o conjunto sai com o contorno de tinta que o jogo desenha.
 *
 * Hierarquia (é o contrato do `ExcavatorRig`, o mesmo da lança do GLB):
 *
 *     chassi ─ casa ─ lança ─ braço ─ (caçamba, que o jogo desenha)
 *
 * Convenções: Y para cima, frente +Z, tudo em metros. A rotação da lança e do
 * braço é em X, com `rotation.x = repouso − comando`; por isso a pose de
 * repouso é `BOOM_REST` (negativo levanta) e `STICK_REST` (positivo recolhe).
 *
 * A pose de repouso foi escolhida para a **caçamba encostar no chão**: com
 * lança a −0,44 e braço a 1,90, o pino da caçamba fica a ~1,6 m e o fio de
 * corte desce até o terreno.
 */

const TRACK_LEN = 4.9
const TRACK_HALF_W = 1.24
const TRACK_R = 0.42
const BOOM_LEN = 5.7
const STICK_LEN = 3.05
const HOUSE_Y = 1.14

/** pivô da lança, no frame da casa */
const J0 = new THREE.Vector3(0.18, 1.02, 1.16)

/** pose de repouso (o jogo aplica `repouso − comando`) */
const BOOM_REST = -0.4
const STICK_REST = 2.02

/** perfil extrudado a partir de pontos (z, y) — largura em X */
function profile(pts: Array<[number, number]>, width: number, mat: THREE.Material, bevel = 0.02): THREE.Mesh {
  const m = extrudedProfile(pts, width, mat, bevel)
  return m
}

/** pino: cilindro deitado no eixo X */
function pin(x: number, y: number, z: number, r: number, len: number, mat: THREE.Material = M.steel): THREE.Mesh {
  const m = cylinder(r, r, len, mat, 14)
  m.rotation.z = Math.PI / 2
  m.position.set(x, y, z)
  return m
}


/**
 * Esteira pesada: sapata com três talões transversais, elos e pino, passando
 * por um circuito em estádio. Bem mais detalhada que a `trackBelt` genérica —
 * é o que dá a leitura de "máquina de verdade" vista de perto.
 */
export function heavyBelt(len: number, width: number, radius: number, shoeMat: THREE.Material, grouserMat: THREE.Material): TrackBelt {
  const straight = Math.max(0.2, len - radius * 2)
  const perim = straight * 2 + Math.PI * 2 * radius
  const shoes = 46
  const pitch = perim / shoes
  const plateLen = pitch * 0.86

  // peças da sapata, no frame local (Y para fora do circuito, Z no sentido do giro)
  const plateGeo = new THREE.BoxGeometry(width, 0.075, plateLen)
  const ribGeos: THREE.BufferGeometry[] = []
  for (const zc of [-pitch * 0.28, 0, pitch * 0.28]) {
    const rib = new THREE.BoxGeometry(width * 0.82, 0.07, plateLen * 0.24)
    rib.translate(0, 0.07, zc)
    ribGeos.push(rib)
  }
  const ribGeo = mergeGeometries(ribGeos) ?? ribGeos[0]
  const lugGeos: THREE.BufferGeometry[] = []
  for (const zc of [-pitch * 0.42, pitch * 0.42]) {
    const lug = new THREE.BoxGeometry(width * 0.46, 0.1, 0.07)
    lug.translate(0, -0.02, zc)
    lugGeos.push(lug)
  }
  const lugGeo = mergeGeometries(lugGeos) ?? lugGeos[0]
  const pinGeo = new THREE.CylinderGeometry(0.024, 0.024, width * 0.92, 8)
  pinGeo.rotateZ(Math.PI / 2)
  pinGeo.translate(0, -0.02, pitch * 0.42)

  const mk = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
    const im = new THREE.InstancedMesh(geo, mat, shoes)
    im.castShadow = true
    im.frustumCulled = false
    return im
  }
  const plate = mk(plateGeo, shoeMat)
  const ribs = mk(ribGeo, grouserMat)
  const lugs = mk(lugGeo, grouserMat)
  const pins = mk(pinGeo, M.steel)

  const group = new THREE.Group()
  group.add(plate, ribs, lugs, pins)

  const pos = new THREE.Vector3()
  const tan = new THREE.Vector3()
  const out = new THREE.Vector3()
  const xAxis = new THREE.Vector3(-1, 0, 0)
  const basis = new THREE.Matrix4()
  const rot = new THREE.Quaternion()
  const one = new THREE.Vector3(1, 1, 1)
  const mat4 = new THREE.Matrix4()

  const sample = (s: number, p: THREE.Vector3, t: THREE.Vector3, o: THREE.Vector3) => {
    const q = ((s % perim) + perim) % perim
    if (q < straight) {
      p.set(0, -radius, -straight / 2 + q)
      t.set(0, 0, 1)
      o.set(0, -1, 0)
    } else if (q < straight + Math.PI * radius) {
      const th = (q - straight) / radius
      p.set(0, -radius * Math.cos(th), straight / 2 + radius * Math.sin(th))
      t.set(0, Math.sin(th), Math.cos(th))
      o.set(0, -Math.cos(th), Math.sin(th))
    } else if (q < straight * 2 + Math.PI * radius) {
      p.set(0, radius, straight / 2 - (q - straight - Math.PI * radius))
      t.set(0, 0, -1)
      o.set(0, 1, 0)
    } else {
      const th = (q - straight * 2 - Math.PI * radius) / radius
      p.set(0, radius * Math.cos(th), -straight / 2 - radius * Math.sin(th))
      t.set(0, -Math.sin(th), -Math.cos(th))
      o.set(0, Math.cos(th), -Math.sin(th))
    }
  }

  let phase = 0
  const place = () => {
    for (let i = 0; i < shoes; i++) {
      sample((i / shoes) * perim + phase, pos, tan, out)
      basis.makeBasis(xAxis, out, tan)
      rot.setFromRotationMatrix(basis)
      mat4.compose(pos, rot, one)
      plate.setMatrixAt(i, mat4)
      ribs.setMatrixAt(i, mat4)
      lugs.setMatrixAt(i, mat4)
      pins.setMatrixAt(i, mat4)
    }
    plate.instanceMatrix.needsUpdate = true
    ribs.instanceMatrix.needsUpdate = true
    lugs.instanceMatrix.needsUpdate = true
    pins.instanceMatrix.needsUpdate = true
  }
  place()

  return {
    group,
    shoes: plate,
    bars: ribs,
    advance(dist: number) {
      phase = (phase + dist) % perim
      place()
    },
  }
}

/** parafusos em círculo sobre o plano YZ (rodas) */
function boltCircle(x: number, y: number, z: number, radius: number, count: number, size: number, mat: THREE.Material): THREE.Group {
  const g = new THREE.Group()
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2
    const b = cylinder(size, size, 0.06, mat, 6)
    b.rotation.z = Math.PI / 2
    b.position.set(x + 0.02, y + Math.cos(a) * radius, z + Math.sin(a) * radius)
    g.add(b)
  }
  return g
}

// ------------------------------------------------------------------ trem de rodagem
function trackAssembly(side: number, belts: TrackBelt[]): THREE.Group {
  const g = new THREE.Group()
  const x = side * TRACK_HALF_W

  // quadro em banana: mais baixo no meio, bojo nas pontas
  const frame = profile(
    [
      [-2.06, -0.02],
      [-2.06, 0.2],
      [-1.34, 0.32],
      [1.34, 0.32],
      [2.06, 0.2],
      [2.06, -0.02],
    ],
    0.5,
    M.under,
    0.02,
  )
  frame.position.set(x, 0.46, 0)
  g.add(frame)

  // chapa de desgaste por baixo do quadro
  const sole = plate(0.46, 0.07, 2.9, M.dark)
  sole.position.set(x, 0.2, 0)
  g.add(sole)

  // roda motriz (traseira) com dentes
  const sprocket = cylinder(0.33, 0.33, 0.34, M.steel, 18)
  sprocket.rotation.z = Math.PI / 2
  sprocket.position.set(x, 0.46, -2.03)
  g.add(sprocket)
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2
    const tooth = chamferBox(0.12, 0.13, 0.1, M.steel, 0.012)
    tooth.position.set(x, 0.46 + Math.cos(a) * 0.35, -2.03 + Math.sin(a) * 0.35)
    tooth.rotation.x = -a
    g.add(tooth)
  }
  const sprocketRing = cylinder(0.3, 0.3, 0.22, M.accent, 20)
  sprocketRing.rotation.z = Math.PI / 2
  sprocketRing.position.set(x, 0.46, -2.03)
  g.add(sprocketRing)
  const sprocketHub = cylinder(0.13, 0.13, 0.46, M.steel, 12)
  sprocketHub.rotation.z = Math.PI / 2
  sprocketHub.position.set(x, 0.46, -2.03)
  g.add(sprocketHub)
  g.add(boltCircle(x, 0.46, -2.03, 0.2, 8, 0.03, M.steelLight))

  // roda guia (dianteira), lisa
  const idler = cylinder(0.36, 0.36, 0.32, M.under, 18)
  idler.rotation.z = Math.PI / 2
  idler.position.set(x, 0.46, 2.03)
  g.add(idler)
  const idlerRim = cylinder(0.3, 0.3, 0.2, M.accent, 20)
  idlerRim.rotation.z = Math.PI / 2
  idlerRim.position.set(x, 0.46, 2.03)
  g.add(idlerRim)
  const idlerHub = cylinder(0.13, 0.13, 0.42, M.steel, 12)
  idlerHub.rotation.z = Math.PI / 2
  idlerHub.position.set(x, 0.46, 2.03)
  g.add(idlerHub)
  g.add(boltCircle(x, 0.46, 2.03, 0.19, 8, 0.028, M.steelLight))
  // tensor: haste + mola de prato (o que mantém o cinto esticado)
  const rod = cylinder(0.05, 0.05, 0.9, M.steel, 10)
  rod.rotation.x = Math.PI / 2
  rod.position.set(x, 0.42, 1.45)
  g.add(rod)
  for (let i = 0; i < 7; i++) {
    const coil = cylinder(0.1, 0.1, 0.035, M.accent, 12)
    coil.rotation.x = Math.PI / 2
    coil.position.set(x, 0.42, 1.05 + i * 0.075)
    g.add(coil)
  }

  // roletes de apoio
  for (const z of [-1.25, -0.45, 0.45, 1.25]) {
    const roller = cylinder(0.125, 0.125, 0.3, M.accent, 12)
    roller.rotation.z = Math.PI / 2
    roller.position.set(x, 0.22, z)
    g.add(roller)
    for (const dz of [-0.17, 0.17]) {
      const flange = cylinder(0.165, 0.165, 0.035, M.steel, 14)
      flange.rotation.z = Math.PI / 2
      flange.position.set(x, 0.22, z + dz)
      g.add(flange)
    }
    const bracket = plate(0.44, 0.14, 0.1, M.under)
    bracket.position.set(x, 0.36, z)
    g.add(bracket)
  }

  // saia protetora só sobre a roda motriz (o cinto tem de aparecer)
  const guard = plate(0.52, 0.05, 1.0, M.dark)
  guard.position.set(x, 0.9, -1.95)
  g.add(guard)
  for (let i = 0; i < 3; i++) {
    const rib = plate(0.5, 0.05, 0.05, M.accent)
    rib.position.set(x, 0.93, -2.35 + i * 0.4)
    g.add(rib)
  }
  for (const z of [-1.5, -2.3]) {
    const stay = plate(0.44, 0.12, 0.08, M.accent)
    stay.position.set(x, 0.85, z)
    g.add(stay)
  }
  // raspador: tira a terra que vem colada na sapata
  const scraper = plate(0.46, 0.04, 0.12, M.steel)
  scraper.rotation.z = 0.35
  scraper.position.set(x, 0.74, -1.42)
  g.add(scraper)

  // degrau de acesso na frente
  const step = plate(0.44, 0.05, 0.26, M.steel)
  step.position.set(x, 0.66, 1.8)
  g.add(step)

  // esteira que rola
  const belt = heavyBelt(TRACK_LEN, 0.68, TRACK_R, M.dark, M.under)
  belt.group.position.set(x, 0.46, 0)
  g.add(belt.group)
  belts.push(belt)

  return g
}

// ------------------------------------------------------------------ chassi
function chassis(belts: TrackBelt[]): THREE.Group {
  const g = new THREE.Group()
  for (const side of [-1, 1]) g.add(trackAssembly(side, belts))

  // travessas entre as esteiras
  for (const z of [-0.85, 0.85]) {
    const beam = chamferBox(1.78, 0.26, 0.52, M.under, 0.03)
    beam.position.set(0, 0.6, z)
    g.add(beam)
  }
  const spine = chamferBox(0.7, 0.3, 2.1, M.under, 0.03)
  spine.position.set(0, 0.62, 0)
  g.add(spine)

  // anel de giro (duas chapas + parafusos) e reparo hidráulico
  const ringBase = cylinder(0.86, 0.86, 0.1, M.dark, 24)
  ringBase.position.set(0, 0.9, 0)
  g.add(ringBase)
  const ring = cylinder(0.78, 0.78, 0.12, M.steel, 24)
  ring.position.set(0, 0.99, 0)
  g.add(ring)
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2
    const bolt = cylinder(0.028, 0.028, 0.09, M.accent, 6)
    bolt.position.set(Math.cos(a) * 0.72, 1.06, Math.sin(a) * 0.72)
    g.add(bolt)
  }
  const swivel = cylinder(0.16, 0.16, 0.2, M.accent, 12)
  swivel.position.set(0, 1.12, 0.1)
  g.add(swivel)

  return g
}

// ------------------------------------------------------------------ casa
function house(): { group: THREE.Group; seat: THREE.Vector3 } {
  const g = new THREE.Group()

  // convés
  const deck = chamferBox(2.42, 0.2, 3.34, M.paint, 0.04)
  deck.position.set(0, 0.06, 0.1)
  g.add(deck)
  const deckSkirt = plate(2.46, 0.1, 3.3, M.paintDark)
  deckSkirt.position.set(0, -0.04, 0.1)
  g.add(deckSkirt)

  // contrapeso arredondado (silhueta lateral extrudada)
  const cw = profile(
    [
      [-1.06, -0.02],
      [-1.94, -0.02],
      [-2.12, 0.24],
      [-2.12, 0.66],
      [-1.92, 0.9],
      [-1.06, 0.9],
    ],
    2.3,
    M.paint,
    0.03,
  )
  g.add(cw)
  // faixa escura do contrapeso + rebites
  const cwBand = chamferBox(2.32, 0.2, 0.98, M.accent, 0.02)
  cwBand.position.set(0, 0.62, -1.6)
  g.add(cwBand)
  for (const x of [-0.7, 0.7]) {
    const light = cylinder(0.07, 0.07, 0.05, M.lamp, 10)
    light.rotation.x = Math.PI / 2
    light.position.set(x, 0.5, -2.14)
    g.add(light)
  }

  // capô do motor, com o topo caindo para a frente
  const hood = profile(
    [
      [0.24, 0.14],
      [1.52, 0.14],
      [1.52, 0.74],
      [1.02, 0.94],
      [0.24, 0.94],
    ],
    1.42,
    M.paint,
    0.03,
  )
  hood.position.set(0.36, 0, 0)
  g.add(hood)
  const hoodTop = chamferBox(1.24, 0.05, 1.0, M.paintDark, 0.02)
  hoodTop.position.set(0.36, 0.96, 0.72)
  g.add(hoodTop)
  // grelhas laterais
  for (let i = 0; i < 4; i++) {
    const slat = plate(0.02, 0.5, 0.62, M.accent)
    slat.position.set(0.36 + 0.72, 0.46, 0.9 - i * 0.16)
    g.add(slat)
  }

  // cabine
  const cab = operatorCab(1.08, 1.44, 1.7, M.paint, M.dark, M.glass, M.seat)
  cab.group.position.set(-0.74, 0.16, 0.62)
  g.add(cab.group)
  const cabGutter = plate(1.14, 0.035, 1.76,  M.accent)
  cabGutter.position.set(-0.74, 1.7, 0.62)
  g.add(cabGutter)

  // tanque de combustível + bocal
  const tank = chamferBox(0.56, 0.68, 1.06, M.paint, 0.04)
  tank.position.set(1.02, 0.5, -0.52)
  g.add(tank)
  const cap = cylinder(0.1, 0.1, 0.08, M.steel, 12)
  cap.position.set(1.28, 0.86, -0.3)
  g.add(cap)

  // caixa de ferramentas + degraus de acesso
  const box = chamferBox(0.52, 0.46, 0.64, M.paintDark, 0.03)
  box.position.set(-1.06, 0.4, -0.5)
  g.add(box)
  for (let i = 0; i < 2; i++) {
    const step = plate(0.34, 0.05, 0.42, M.steel)
    step.position.set(-1.2, 0.16 + i * 0.26, 0.72 - i * 0.2)
    g.add(step)
  }

  // corrimãos do convés
  for (const x of [-1.16, 1.16]) {
    g.add(tube([[x, 0.16, 1.5], [x, 0.5, 1.5], [x, 0.62, 1.2]], 0.03, M.accent))
  }
  g.add(tube([[-1.16, 0.62, 1.2], [0, 0.62, 1.45], [1.16, 0.62, 1.2]], 0.03, M.accent))

  // escapamento com a curva do topo + filtro de ar
  const pipe = cylinder(0.07, 0.07, 0.62, M.dark, 10)
  pipe.position.set(-0.44, 1.2, -0.86)
  g.add(pipe)
  g.add(tube([[-0.44, 1.5, -0.86], [-0.44, 1.62, -0.9], [-0.42, 1.66, -1.0]], 0.07, M.accent))
  const filter = cylinder(0.18, 0.18, 0.56, M.paintDark, 14)
  filter.position.set(0.86, 1.16, -1.1)
  g.add(filter)
  const filterTop = cylinder(0.19, 0.19, 0.06, M.accent, 14)
  filterTop.position.set(0.86, 1.46, -1.1)
  g.add(filterTop)

  // faróis de trabalho no teto + giroflex
  for (const dx of [-0.32, 0.32]) {
    const lamp = workLight(M.dark, M.lamp, 0.1)
    lamp.position.set(-0.74 + dx, 1.86, 1.42)
    g.add(lamp)
  }
  const beacon = cylinder(0.07, 0.07, 0.14, M.lamp, 10)
  beacon.position.set(-1.04, 1.9, 0.1)
  g.add(beacon)
  const antenna = cylinder(0.012, 0.012, 0.6, M.accent, 5)
  antenna.position.set(-1.14, 1.95, -0.1)
  g.add(antenna)

  // espelhos
  for (const [x, z] of [
    [-1.32, 1.28],
    [-1.32, -0.1],
  ]) {
    const arm = tube([[x + 0.1, 1.5, z], [x - 0.1, 1.62, z]], 0.022, M.accent)
    g.add(arm)
    const glass = plate(0.03, 0.22, 0.32, M.glass)
    glass.position.set(x - 0.12, 1.62, z)
    g.add(glass)
  }

  const seat = cab.seat.clone().add(new THREE.Vector3(-0.74, 0.16, 0.62))
  return { group: g, seat }
}

// ------------------------------------------------------------------ lança
function boomArm(): THREE.Group {
  const g = new THREE.Group()

  const body = profile(
    [
      // barriga (de baixo)
      [0, -0.3],
      [0.5, -0.3],
      [1.62, -0.16],
      [3.0, 0.03],
      [4.4, 0.14],
      [5.2, 0.1],
      [BOOM_LEN - 0.02, -0.04],
      // volta por cima
      [BOOM_LEN - 0.02, 0.24],
      [4.9, 0.44],
      [3.4, 0.64],
      [2.0, 0.66],
      [0.8, 0.44],
      [0, 0.26],
    ],
    0.56,
    M.paint,
    0.03,
  )
  g.add(body)

  // nervuras laterais
  for (const s of [-1, 1]) {
    const rib = profile(
      [
        [0.25, 0.1],
        [1.4, 0.3],
        [3.2, 0.44],
        [4.6, 0.34],
        [4.6, 0.44],
        [3.2, 0.54],
        [1.4, 0.4],
        [0.25, 0.2],
      ],
      0.05,
      M.paintDark,
      0.01,
    )
    rib.position.set(s * 0.29, 0, 0)
    g.add(rib)
  }

  // pinos das juntas
  g.add(pin(0, 0, 0, 0.23, 0.66))
  g.add(pin(0, 0, BOOM_LEN, 0.2, 0.62))
  // orelhas do cilindro do braço, no dorso
  for (const s of [-1, 1]) {
    const ear = plate(0.06, 0.34, 0.56, M.paintDark)
    ear.position.set(s * 0.2, 0.5, 4.5)
    g.add(ear)
  }
  g.add(pin(0, 0.56, 4.5, 0.08, 0.46, M.accent))
  // orelha do cilindro da lança, embaixo
  for (const s of [-1, 1]) {
    const ear = plate(0.05, 0.26, 0.4, M.paintDark)
    ear.position.set(s * 0.16, -0.26, 1.35)
    g.add(ear)
  }
  g.add(pin(0, -0.26, 1.35, 0.07, 0.4, M.accent))

  // mangueiras descendo por cima da lança
  for (const dx of [-0.09, 0.09]) {
    g.add(
      tube(
        [
          [dx, 0.3, 0.25],
          [dx, 0.52, 1.4],
          [dx, 0.66, 3.0],
          [dx, 0.5, 4.4],
          [dx, 0.3, 5.1],
        ],
        0.035,
        M.dark,
      ),
    )
  }

  return g
}

// ------------------------------------------------------------------ braço
function stickArm(): THREE.Group {
  const g = new THREE.Group()

  const body = profile(
    [
      [0, -0.24],
      [0.6, -0.26],
      [1.8, -0.2],
      [STICK_LEN, -0.06],
      [STICK_LEN, 0.2],
      [2.0, 0.3],
      [0.9, 0.28],
      [0, 0.22],
    ],
    0.42,
    M.paint,
    0.025,
  )
  g.add(body)

  g.add(pin(0, 0, 0, 0.2, 0.52))
  g.add(pin(0, 0, STICK_LEN, 0.17, 0.46))
  // orelha do cilindro da caçamba + pino
  for (const s of [-1, 1]) {
    const ear = plate(0.05, 0.28, 0.42, M.paintDark)
    ear.position.set(s * 0.15, 0.24, 1.5)
    g.add(ear)
  }
  g.add(pin(0, 0.26, 1.5, 0.07, 0.36, M.accent))
  // orelha do cilindro do braço
  for (const s of [-1, 1]) {
    const ear = plate(0.05, 0.24, 0.34, M.paintDark)
    ear.position.set(s * 0.15, 0.2, 0.34)
    g.add(ear)
  }
  // mangueiras
  for (const dx of [-0.07, 0.07]) {
    g.add(
      tube(
        [
          [dx, 0.24, 0.2],
          [dx, 0.32, 1.2],
          [dx, 0.26, 2.2],
          [dx, 0.16, STICK_LEN - 0.1],
        ],
        0.03,
        M.dark,
      ),
    )
  }

  return g
}

// ------------------------------------------------------------------ montagem
export function buildEscavadeiraModelada(): ExcavatorRig {
  const body = new THREE.Group()
  body.name = 'escavadeira'

  const belts: TrackBelt[] = []
  body.add(chassis(belts))

  const h = house()
  const houseG = h.group
  houseG.name = 'casa'
  houseG.position.set(0, HOUSE_Y, 0)
  body.add(houseG)

  const boomG = new THREE.Group()
  boomG.name = 'lanca'
  boomG.position.copy(J0)
  boomG.add(boomArm())
  houseG.add(boomG)

  const stickG = new THREE.Group()
  stickG.name = 'braco'
  stickG.position.set(0, 0, BOOM_LEN)
  stickG.add(stickArm())
  boomG.add(stickG)

  boomG.rotation.x = BOOM_REST
  stickG.rotation.x = STICK_REST

  return {
    body,
    house: houseG,
    boom: boomG,
    stick: stickG,
    boomRest: BOOM_REST,
    stickRest: STICK_REST,
    boomLen: BOOM_LEN,
    stickLen: STICK_LEN,
    stickPos: new THREE.Vector3(0, 0, BOOM_LEN),
    stickTip: new THREE.Vector3(0, 0, STICK_LEN),
    trackLen: TRACK_LEN,
    trackHalfW: TRACK_HALF_W,
    seat: h.seat,
    lamp: new THREE.Vector3(-0.9, 1.5, 1.5),
    cylinders: [
      {
        a: houseG,
        pa: new THREE.Vector3(0.18, 0.24, 0.52),
        b: boomG,
        pb: new THREE.Vector3(0, -0.22, 1.35),
        r: 0.115,
      },
      {
        a: boomG,
        pa: new THREE.Vector3(0, 0.56, 4.5),
        b: stickG,
        pb: new THREE.Vector3(0, 0.26, 1.5),
        r: 0.1,
      },
    ],
    belts: [belts[0], belts[1]],
  }
}
