import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { ExcavatorRig } from './excavatorRig'

/**
 * Escavadeira do Tripo (`public/models/escavador-tripo.glb`) — modelo realista
 * de 500 mil triângulos, decimado para ~40 mil antes de entrar no repositório.
 *
 * Diferente do GLB leve, este arquivo é **uma malha só**: esteira, casa, lança,
 * braço e caçamba estão soldados, sem hierarquia. Por isso aqui o rig é feito
 * com **skinning**: quatro ossos (chassi, casa giratória, lança, braço) e um
 * peso por vértice, calculado pela distância do vértice à linha do braço.
 *
 * Convenções do arquivo: Y para cima, frente para −X, em unidades de ~10,7 m
 * (a esteira inteira mede 1,0 unidade). O jogo usa Y para cima e Z para a
 * frente, então o modelo passa por (x,y,z) → (z, y, −x) mais escala, e ainda
 * por um aperto lateral (o modelo é largo demais para o padrão do jogo).
 *
 * A caçamba do arquivo é descartada: o jogo usa a caçamba própria, com boca e
 * fundo de verdade (é ela que segura a terra granular e encosta no terreno).
 */

/** metros por unidade do GLB (esteira de 0,46 unidade → 4,9 m) */
const S = 8.0
/** aperto no eixo lateral (o arquivo é largo demais: 4,9 m de largura) */
const SQUASH = 0.66
/** eixo de giro da casa, em x do modelo (centro do trem de rodagem) */
const SWING_X = 0.17

/** juntas medidas na geometria (x = frente em unidades do modelo, y = altura) */
const J0: [number, number] = [0.0, 0.48] // pé da lança, na casa
const J1: [number, number] = [-0.44, 0.63] // ponta da lança / pino do braço
const J2: [number, number] = [-0.44, 0.17] // ponta do braço / pino da caçamba

/** altura (no jogo) do rolamento de giro: abaixo disto é chassi */
const BEARING_Y = 0.185 * S
/** meia-faixa de mistura no rolamento e nas juntas, em metros */
const BAND_SWING = 0.11
const BAND_JOINT = 0.55
/** pose de repouso equivalente à do GLB leve (o jogo comanda nestes ângulos) */
const BOOM_REST = 0.88
const STICK_REST = -1.68
/** raio (m) em volta da linha do braço que ainda conta como braço */
const R_ARM = 1.05
/** quanto do braço (m, a partir do pino) já é caçamba do arquivo: sai fora */
const CUT_PAST_PIN = 0.22

const COL = {
  paint: new THREE.Color('#f0b016'),
  paintArm: new THREE.Color('#dd9f12'),
  under: new THREE.Color('#43433d'),
  rear: new THREE.Color('#7d7a70'),
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)

/** transforma um ponto do arquivo no espaço do jogo */
function toGame(x: number, y: number, z: number, out = new THREE.Vector3()) {
  return out.set(z * S * SQUASH, y * S, (SWING_X - x) * S)
}

/** distância de um ponto a um segmento, com o parâmetro do pé da perpendicular */
function segDist(p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, ab: THREE.Vector3, len2: number) {
  const ap = p.clone().sub(a)
  const t = Math.max(0, Math.min(1, ap.dot(ab) / len2))
  const q = a.clone().addScaledVector(ab, t)
  return { t, d: p.distanceTo(q) }
}

export async function loadTripoRig(url: string, data?: ArrayBuffer): Promise<ExcavatorRig | null> {
  const loader = new GLTFLoader()
  let gltf: { scene: THREE.Group }
  try {
    gltf = data
      ? await new Promise((ok, fail) => loader.parse(data, '', ok, fail))
      : ((await loader.loadAsync(url)) as unknown as { scene: THREE.Group })
  } catch (err) {
    console.warn('[escavadeira] GLB do Tripo não carregou:', err)
    return null
  }
  const src = gltf.scene
  src.updateMatrixWorld(true)

  // ---------------------------------------------------------------- geometria
  // junta tudo numa malha só (o arquivo pode vir em vários primitivos)
  const pos: number[] = []
  let idx: number[] = []
  const v = new THREE.Vector3()
  src.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!(mesh as unknown as { isMesh?: boolean }).isMesh) return
    const g = mesh.geometry as THREE.BufferGeometry
    const base = pos.length / 3
    const p = g.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld)
      toGame(v.x, v.y, v.z, v)
      pos.push(v.x, v.y, v.z)
    }
    if (g.index) {
      const a = g.index.array
      for (let i = 0; i < a.length; i++) idx.push(base + a[i])
    } else {
      for (let i = 0; i < p.count; i++) idx.push(base + i)
    }
  })

  // triângulos muito compridos (a decimação deixou alguns de 3 m) não dobram:
  // divide as arestas longas antes de calcular os pesos

  const P0 = toGame(J0[0], J0[1], 0)
  const P1 = toGame(J1[0], J1[1], 0)
  const P2 = toGame(J2[0], J2[1], 0)
  const AB = P1.clone().sub(P0)
  const BC = P2.clone().sub(P1)
  const L1 = AB.length()
  const L2 = BC.length()
  const L1sq = L1 * L1
  const L2sq = L2 * L2
  const dirBC = BC.clone().normalize()

  // ------------------------------------------------------- pesos dos vértices
  const n = pos.length / 3
  const skinIndex = new Uint16Array(n * 4)
  const skinWeight = new Float32Array(n * 4)
  const colors = new Float32Array(n * 3)
  const cut = new Uint8Array(n) // 1 = vértice da caçamba do arquivo
  const p = new THREE.Vector3()

  for (let i = 0; i < n; i++) {
    p.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2])

    // posição ao longo da linha da lança+braço
    const s1 = segDist(p, P0, P1, AB, L1sq)
    const s2 = segDist(p, P1, P2, BC, L2sq)
    const useBoom = s1.d < s2.d
    const u = useBoom ? s1.t * L1 : L1 + s2.t * L2
    const r = useBoom ? s1.d : s2.d

    // tudo além do pino do braço é caçamba do arquivo: sai fora (o jogo usa a dele)
    const past = p.clone().sub(P2).dot(dirBC)
    if (past > -0.25 && r < 2.8) cut[i] = 1

    // ---- pesos: chassi (0) × casa (1) × lança (2) × braço (3)
    const arm = u > 0.02 * L1 && r < R_ARM ? 1 : 0
    const wSwing = clamp01((p.y - (BEARING_Y - BAND_SWING)) / (2 * BAND_SWING))
    const i4 = i * 4
    skinIndex[i4] = 0
    skinIndex[i4 + 1] = 1
    skinIndex[i4 + 2] = 2
    skinIndex[i4 + 3] = 3
    if (arm) {
      // u perto de L1 = pino da lança: mistura lança/braço
      const wBoom = clamp01((L1 + BAND_JOINT - u) / (2 * BAND_JOINT))
      skinWeight[i4] = 1 - wSwing
      skinWeight[i4 + 1] = 0
      skinWeight[i4 + 2] = wSwing * wBoom
      skinWeight[i4 + 3] = wSwing * (1 - wBoom)
    } else {
      skinWeight[i4] = 1 - wSwing
      skinWeight[i4 + 1] = wSwing
      skinWeight[i4 + 2] = 0
      skinWeight[i4 + 3] = 0
    }
    // normaliza
    const sum = skinWeight[i4] + skinWeight[i4 + 1] + skinWeight[i4 + 2] + skinWeight[i4 + 3]
    if (sum > 1e-6) {
      skinWeight[i4] /= sum
      skinWeight[i4 + 1] /= sum
      skinWeight[i4 + 2] /= sum
      skinWeight[i4 + 3] /= sum
    } else {
      skinWeight[i4] = 1
    }

    // ------------------------------------------------------------- cores
    const c =
      p.y < BEARING_Y + BAND_SWING
        ? COL.under
        : arm
          ? COL.paintArm
          : p.z < -2.6
            ? COL.rear
            : COL.paint
    colors[i * 3] = c.r
    colors[i * 3 + 1] = c.g
    colors[i * 3 + 2] = c.b
  }

  // ------------------------------------------------- corta a caçamba do arquivo
  const dom = (i: number) => {
    const i4 = i * 4
    let best = 0
    let bv = -1
    for (let k = 0; k < 4; k++) {
      if (skinWeight[i4 + k] > bv) {
        bv = skinWeight[i4 + k]
        best = k
      }
    }
    return best
  }
  const wdiff = (a: number, b: number) => {
    let d = 0
    for (let k = 0; k < 4; k++) d += Math.abs(skinWeight[a * 4 + k] - skinWeight[b * 4 + k])
    return d
  }
  const kept: number[] = []
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i]
    const b = idx[i + 1]
    const c = idx[i + 2]
    if (cut[a] && cut[b] && cut[c]) continue
    // triângulo que atravessa dois ossos de uma vez: com skinning ele vira
    // uma "agulha" ao posar. São sobras da decimação; saem fora.
    if (wdiff(a, b) > 1.0 || wdiff(b, c) > 1.0 || wdiff(a, c) > 1.0) continue
    kept.push(a, b, c)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4))
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4))
  geo.setIndex(kept)
  geo.computeVertexNormals()

  // ------------------------------------------------------------------- ossos
  const body = new THREE.Group()
  const base = new THREE.Bone()
  const swing = new THREE.Bone()
  const boom = new THREE.Bone()
  const stick = new THREE.Bone()
  base.name = 'chassi'
  swing.name = 'casa'
  boom.name = 'lanca'
  stick.name = 'braco'
  swing.position.set(0, 0, 0)
  boom.position.copy(P0)
  stick.position.copy(P1).sub(P0)
  base.add(swing)
  swing.add(boom)
  boom.add(stick)

  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })
  const mesh = new THREE.SkinnedMesh(geo, mat)
  mesh.name = 'escavadeira-tripo'
  mesh.castShadow = true
  mesh.receiveShadow = false
  mesh.userData.noOutline = true
  mesh.frustumCulled = false
  body.add(mesh, base)
  body.updateMatrixWorld(true)
  const skeleton = new THREE.Skeleton([base, swing, boom, stick])
  mesh.bind(skeleton)
  body.updateMatrixWorld(true)

  // ------------------------------------------------- assa a pose de repouso
  // O arquivo vem com a lança a ~19° e o braço pendurado. O jogo comanda as
  // juntas em ângulos próprios (os mesmos do GLB leve), então a diferença de
  // repouso é aplicada na geometria: a malha passa a "nascer" já na pose que o
  // resto do jogo espera.
  const authBoom = Math.atan2(J1[1] - J0[1], J0[0] - J1[0])
  const authStick = Math.atan2(J2[1] - J1[1], J1[0] - J2[0]) - authBoom
  const dBoom = authBoom - BOOM_REST
  const dStick = authStick - STICK_REST
  boom.rotation.x = dBoom
  stick.rotation.x = dStick
  body.updateMatrixWorld(true)
  {
    const pos = geo.attributes.position as THREE.BufferAttribute
    const v = new THREE.Vector3()
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i)
      mesh.applyBoneTransform(i, v)
      pos.setXYZ(i, v.x, v.y, v.z)
    }
    pos.needsUpdate = true
    geo.computeVertexNormals()
    // pinos depois do giro
    const rot = (p: THREE.Vector3, o: THREE.Vector3, a: number) => {
      const d = p.clone().sub(o)
      const c = Math.cos(a)
      const sn = Math.sin(a)
      return new THREE.Vector3(o.x + d.x, o.y + d.y * c - d.z * sn, o.z + d.y * sn + d.z * c)
    }
    const P1b = rot(P1, P0, dBoom)
    const P2b = rot(rot(P2, P1, dStick), P0, dBoom)
    stick.position.copy(P1b).sub(P0)
    P1.copy(P1b)
    P2.copy(P2b)
    AB.copy(P1).sub(P0)
    BC.copy(P2).sub(P1)
  }
  boom.rotation.x = 0
  stick.rotation.x = 0
  body.updateMatrixWorld(true)
  // os ossos mudaram de posição na geometria: as matrizes de bind têm que
  // ser recalculadas, senão o braço "escorrega" alguns metros ao ser posado
  skeleton.calculateInverses()

  // ------------------------------------------------------------- medidas
  // trem de rodagem: tudo baixo e à frente do eixo de giro
  const trackBox = new THREE.Box3()
  for (let i = 0; i < n; i++) {
    const y = pos[i * 3 + 1]
    if (y > 0.1 * S) continue
    const z = pos[i * 3 + 2]
    if (z < -4 || z > 4) continue
    trackBox.expandByPoint(new THREE.Vector3(pos[i * 3], y, z))
  }
  const trackLen = trackBox.isEmpty() ? 4.9 : trackBox.max.z - trackBox.min.z
  const trackHalfW = trackBox.isEmpty() ? 1.6 : trackBox.max.x

  const boomLen = L1
  const stickLen = L2
  const boomRest = BOOM_REST
  const stickRest = STICK_REST

  return {
    body,
    house: swing as unknown as THREE.Group,
    boom: boom as unknown as THREE.Group,
    stick: stick as unknown as THREE.Group,
    boomRest,
    stickRest,
    boomLen,
    stickLen,
    stickPos: P1.clone().sub(P0),
    stickTip: P2.clone().sub(P1),
    trackLen,
    trackHalfW,
    seat: new THREE.Vector3(0, 0.3 * S, 0.1 * S),
    lamp: new THREE.Vector3(0, 0.36 * S, 0.14 * S),
    cylinders: [],
  }
}
