import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { TrackBelt } from './parts'

/**
 * Escavadeira do GLB (`public/models/escavadeira.glb`) — modelo de 138 peças
 * nomeadas, exportado do Drive do usuário.
 *
 * O arquivo é um modelo "de estúdio": as peças já vêm separadas por nome
 * (esteira, casa, cabine, lança, braço, caçamba…), mas soltas no espaço, sem
 * hierarquia de juntas. Aqui elas são redistribuídas em três grupos que fazem o
 * papel de juntas (lança → braço → caçamba) e o resto continua rígido na casa.
 *
 * Convenções do modelo original: X para a frente, Y lateral, Z para cima,
 * em metros; a origem fica no centro do trem de rodagem, no chão. O jogo usa
 * Y para cima e Z para a frente, então o modelo inteiro passa por uma rotação
 * (x,y,z) → (y,z,x) — a mesma que deixa a caçamba com a boca virada para o
 * motorista, como no arquivo.
 */

/** metros por unidade do GLB */
const SCALE = 1.4

/** Juntas medidas na geometria do arquivo (x = frente, z = cima). */
const J0: [number, number] = [0.74, 2.05] // pé da lança, na casa
const J1: [number, number] = [2.12, 3.72] // ponta da lança / pino do braço
const J2: [number, number] = [3.36, 2.45] // ponta do braço / pino da caçamba

/** peças da caçamba saem: o jogo usa a caçamba própria (com boca e fundo reais) */
const SKIP = /^(Bucket_)/
/** cilindros saem também: o jogo desenha os dele, que esticam de verdade */
const SKIP_CYL = /^(Boom_Cylinder|Stick_Cylinder)/
const UNDER = /^(Track_|Sprocket_|Undercarriage|Roller_Hub)/
const BOOM = /^(Main_Boom|Boom_Reinforcement)/
const STICK = /^(Dipper_Arm)/

export interface RigCylinder {
  /** corpo que segura a camisa */
  a: THREE.Object3D
  /** pino do lado da camisa, no frame de `a` */
  pa: THREE.Vector3
  /** corpo que segura a haste */
  b: THREE.Object3D
  /** pino do lado da haste, no frame de `b` */
  pb: THREE.Vector3
  /** raio da haste */
  r: number
}

/**
 * Curso de cada junta, medido a partir da pose salva no arquivo.
 *
 * O comando do jogo é sempre relativo à pose do arquivo (0 = exatamente como
 * está no Blender), então o curso é o mesmo para qualquer modelo:
 *   lança  + levanta / − abaixa
 *   braço  + estende para a frente / − recolhe
 *   caçamba + fecha (cava) / − abre (despeja)
 *
 * Os números antigos (−2,15…0,15 no braço) eram o curso do modelo feito em
 * código, cujo braço fica reto em relação à lança — num modelo desenhado à
 * mão isso cortava metade do alcance e o braço parava no meio do caminho.
 */
export const JOINT_TRAVEL: JointLimits = {
  boom: [-0.55, 1.05],
  stick: [-0.45, 1.1],
  bucket: [-1.15, 1.15],
}

export interface JointLimits {
  boom: [number, number]
  stick: [number, number]
  bucket: [number, number]
}

export interface ExcavatorRig {
  /** trem de rodagem + casa (o que gira fica em `house`, dentro deste) */
  body: THREE.Group
  house: THREE.Group
  boom: THREE.Group
  stick: THREE.Group
  /** ângulo de repouso da lança no arquivo, acima da horizontal */
  boomRest: number
  /** ângulo de repouso do braço, relativo à lança */
  stickRest: number
  boomLen: number
  stickLen: number
  /** posição do pino do braço no frame da lança */
  stickPos: THREE.Vector3
  /** posição do pino da caçamba no frame do braço */
  stickTip: THREE.Vector3
  trackLen: number
  trackHalfW: number
  /** posição do assento, no frame da casa */
  seat: THREE.Vector3
  /** farol de trabalho (posição no frame da casa) */
  lamp: THREE.Vector3
  /** boca do escapamento (posição no frame da casa): de onde sai a fumaça */
  smoke?: THREE.Vector3
  /**
   * A caçamba do arquivo está montada de boca para trás? Então o comando de
   * cavar/despejar tem que ser invertido, senão o botão faz o contrário.
   */
  bucketFlip?: boolean
  /**
   * Caçamba do próprio modelo (pivô em J2). Se vier, o jogo usa ELA — a boca
   * fica do jeito que o modelo foi desenhado — e não cria a caçamba procedural.
   */
  bucket?: THREE.Object3D
  /** onde a caçamba morde (fundo da pá), no frame do pivô — medido da malha */
  bite?: THREE.Vector3[]
  /** ponto de referência da pá (centro do fundo), no frame do pivô */
  tip?: THREE.Vector3
  /** volume útil da caçamba, no frame do pivô */
  pocket?: { c: THREE.Vector3; r: THREE.Vector3; n: THREE.Vector3; o: THREE.Vector3 }
  /** curso das juntas (0 = pose do arquivo) */
  limits?: JointLimits
  /** esteiras que rolam sozinhas (sapata por sapata), se o modelo já as traz */
  belts?: [TrackBelt, TrackBelt]
  cylinders: RigCylinder[]
}

function lambert(m: THREE.Material): THREE.MeshLambertMaterial {
  const std = m as THREE.MeshStandardMaterial
  const opacity = std.opacity ?? 1
  return new THREE.MeshLambertMaterial({
    color: std.color ? std.color.clone() : new THREE.Color('#c8c8c8'),
    transparent: opacity < 1,
    opacity,
  })
}

/**
 * Carrega e monta o rig. Devolve `null` se o arquivo não vier (o jogo, nesse
 * caso, continua com a escavadeira feita em código).
 */
export async function loadExcavatorRig(
  url: string,
  data?: ArrayBuffer,
): Promise<ExcavatorRig | null> {
  let gltf: { scene: THREE.Group }
  const loader = new GLTFLoader()
  try {
    gltf = data
      ? await new Promise((ok, fail) => loader.parse(data, '', ok, fail))
      : ((await loader.loadAsync(url)) as unknown as { scene: THREE.Group })
  } catch (err) {
    console.warn('[escavadeira] GLB não carregou:', err)
    return null
  }
  const src = gltf.scene

  // --- materiais no padrão do jogo (lambert, sem metal/rugosidade)
  src.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!(mesh as unknown as { isMesh?: boolean }).isMesh) return
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    const conv = mats.map(lambert)
    mesh.material = Array.isArray(mesh.material) ? conv : conv[0]
    mesh.castShadow = true
    mesh.receiveShadow = false
  })

  // --- eixos do jogo + escala
  const M = new THREE.Matrix4()
    .makeRotationY(-Math.PI / 2)
    .multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2))
    .multiply(new THREE.Matrix4().makeScale(SCALE, SCALE, SCALE))
  src.applyMatrix4(M)
  src.updateMatrixWorld(true)

  // apoia no chão (o arquivo deixa um vão embaixo das esteiras)
  const box = new THREE.Box3().setFromObject(src)
  const lift = -box.min.y
  src.position.y += lift
  src.updateMatrixWorld(true)

  // --- grupos de junta
  const body = new THREE.Group()
  const under = new THREE.Group()
  const house = new THREE.Group()
  const boom = new THREE.Group()
  const stick = new THREE.Group()
  body.add(under, house)
  house.add(boom)
  boom.add(stick)

  const joint = (x: number, z: number) => new THREE.Vector3(0, z * SCALE + lift, x * SCALE)
  const P0 = joint(J0[0], J0[1])
  const P1 = joint(J1[0], J1[1])
  const P2 = joint(J2[0], J2[1])
  const boomLen = P1.distanceTo(P0)
  const stickLen = P2.distanceTo(P1)
  // ângulos de repouso medidos no arquivo (graus acima da horizontal)
  const boomRest = Math.atan2(J1[1] - J0[1], J1[0] - J0[0])
  const stickRest = Math.atan2(J2[1] - J1[1], J2[0] - J1[0]) - boomRest

  /**
   * O arquivo vem com o braço já dobrado (lança a 50°, braço a −46°). O jogo
   * comanda as juntas em relação à horizontal, então o rig informa os ângulos
   * de repouso de cada junta e o jogo soma esse offset ao comando. As peças
   * ficam exatamente onde o arquivo as desenhou.
   */
  boom.position.copy(P0)
  house.add(boom)
  stick.position.copy(P1).sub(P0)
  boom.add(stick)
  body.updateMatrixWorld(true)

  /** ponta do braço (pino da caçamba) no frame do braço */
  const stickTip = P2.clone().sub(P1)

  const byName = new Map<string, THREE.Object3D>()
  const meshes: THREE.Mesh[] = []
  src.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!(mesh as unknown as { isMesh?: boolean }).isMesh) return
    byName.set(o.name, o)
    meshes.push(mesh)
  })

  // medidas dos cilindros e do assento precisam ser feitas antes de reparentar
  const cyl = (
    barrel: string,
    rod: string,
    a: THREE.Object3D,
    b: THREE.Object3D,
  ): RigCylinder | null => {
    const mb = byName.get(barrel)
    const mr = byName.get(rod)
    if (!mb || !mr) return null
    const bb = new THREE.Box3().setFromObject(mb)
    const rb = new THREE.Box3().setFromObject(mr)
    const bc = bb.getCenter(new THREE.Vector3())
    const rc = rb.getCenter(new THREE.Vector3())
    const u = rc.clone().sub(bc).normalize()
    const ext = (bx: THREE.Box3) => {
      const s = bx.getSize(new THREE.Vector3())
      return Math.abs(s.x * u.x) + Math.abs(s.y * u.y) + Math.abs(s.z * u.z)
    }
    const pa = bc.clone().addScaledVector(u, -ext(bb) / 2)
    const pb = rc.clone().addScaledVector(u, ext(rb) / 2)
    const size = bb.getSize(new THREE.Vector3())
    const r = Math.min(size.x, size.y, size.z) * 0.46
    return {
      a,
      pa: a.worldToLocal(pa.clone()),
      b,
      pb: b.worldToLocal(pb.clone()),
      r: Math.max(0.05, r),
    }
  }

  const cyls: RigCylinder[] = []
  for (const [barrel, rod] of [
    ['Boom_Cylinder_Barrel', 'Boom_Cylinder_Rod'],
    ['Boom_Cylinder_Barrel_R', 'Boom_Cylinder_Rod_R'],
    ['Stick_Cylinder_Barrel', 'Stick_Cylinder_Rod'],
  ] as Array<[string, string]>) {
    const c = cyl(barrel, rod, ...(barrel.startsWith('Boom') ? [house, boom] : [boom, stick]) as [THREE.Object3D, THREE.Object3D])
    if (c) cyls.push(c)
  }

  let seat = new THREE.Vector3(0, 2.2, -0.2)
  let lamp = new THREE.Vector3(0, 3.4, 0.6)
  const seatMesh = byName.get('Operator_Seat')
  if (seatMesh) {
    const c = new THREE.Box3().setFromObject(seatMesh).getCenter(new THREE.Vector3())
    seat = house.worldToLocal(c.clone()).add(new THREE.Vector3(0, 0.55, 0))
  }
  let lampA: THREE.Object3D | undefined
  src.traverse((o) => {
    if (!lampA && /^Cab_Work_Light/.test(o.name)) lampA = o
  })
  if (lampA) {
    lamp = house.worldToLocal(new THREE.Box3().setFromObject(lampA).getCenter(new THREE.Vector3()))
  }

  // --- distribui as peças
  for (const mesh of meshes) {
    const name = mesh.name
    if (!name) continue
    if (SKIP.test(name) || SKIP_CYL.test(name)) {
      mesh.visible = false
      continue
    }
    if (UNDER.test(name)) under.attach(mesh)
    else if (BOOM.test(name) || /^Hydraulic_Hose/.test(name)) boom.attach(mesh)
    else if (STICK.test(name)) stick.attach(mesh)
    else house.attach(mesh)
  }

  const trackPart = byName.get('Track_Belt_-1')
  const tbox = trackPart ? new THREE.Box3().setFromObject(trackPart) : null
  const trackLen = tbox ? tbox.getSize(new THREE.Vector3()).z : 5.2
  const trackHalfW = tbox ? Math.abs(tbox.getCenter(new THREE.Vector3()).x) : 1.24

  return {
    body,
    house,
    boom,
    stick,
    boomRest,
    stickRest,
    boomLen,
    stickLen,
    stickPos: P1.clone().sub(P0),
    stickTip,
    trackLen,
    trackHalfW,
    seat,
    lamp,
    cylinders: cyls,
  }
}
