import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { ExcavatorRig } from './excavatorRig'

/**
 * Escavadeira do Tripo (`public/models/escavador-tripo.glb`) — modelo realista
 * de 500 mil triângulos, decimado para ~40 mil antes de entrar no repositório.
 *
 * O arquivo é **uma malha só**: esteira, casa, lança, braço e caçamba soldados,
 * sem hierarquia. Aqui ela é partida em **quatro peças rígidas** (chassi, casa
 * giratória, lança, braço) pela distância de cada triângulo à linha do braço:
 * os triângulos que caem no meio da junta entram nas duas peças, então a junta
 * fica com as duas chapas sobrepostas e não abre buraco ao dobrar.
 *
 * Convenções do arquivo: Y para cima, frente para −X, em unidades de ~8 m (a
 * esteira inteira mede 0,46 unidade). O jogo usa Y para cima e Z para a frente,
 * então o modelo passa por (x,y,z) → (z, y, −x) mais escala, e ainda por um
 * aperto lateral (o modelo é largo demais para o padrão do jogo).
 *
 * A caçamba do arquivo é descartada: o jogo usa a caçamba própria, com boca e
 * fundo de verdade (é ela que segura a terra granular e encosta no terreno).
 *
 * A esteira é animada à parte: os vértices do cinto andam por um laço em volta
 * do trem de rodagem na velocidade das esteiras (`tick`).
 */

/** metros por unidade do GLB (esteira de 0,46 unidade → ~3,7 m) */
const S = 8.0
/** aperto no eixo lateral (o arquivo é largo demais: 3,9 m → 2,6 m) */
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

  // ------------------------------------------- quatro peças rígidas (sem skinning)
  // A malha é soldada, então cada triângulo vai inteiro para a peça do osso
  // dominante. Triângulos que ficam no meio da junta entram nas DUAS peças: a
  // junta fica com as duas chapas sobrepostas (como pino de verdade) e não
  // abre buraco quando a máquina se dobra.
  const wdiff = (a: number, b: number) => {
    let d = 0
    for (let k = 0; k < 4; k++) d += Math.abs(skinWeight[a * 4 + k] - skinWeight[b * 4 + k])
    return d
  }
  const parts: number[][] = [[], [], [], []]
  const triW = [0, 0, 0, 0]
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i]
    const b = idx[i + 1]
    const c = idx[i + 2]
    if (cut[a] && cut[b] && cut[c]) continue
    // triângulo que atravessa dois ossos de uma vez (sobra da decimação)
    if (wdiff(a, b) > 1.0 || wdiff(b, c) > 1.0 || wdiff(a, c) > 1.0) continue
    triW[0] = triW[1] = triW[2] = triW[3] = 0
    for (const v of [a, b, c]) for (let k = 0; k < 4; k++) triW[k] += skinWeight[v * 4 + k]
    const order = [0, 1, 2, 3].sort((x, y) => triW[y] - triW[x])
    parts[order[0]].push(a, b, c)
    if (triW[order[1]] > triW[order[0]] * 0.5) parts[order[1]].push(a, b, c)
  }

  const position = new THREE.Float32BufferAttribute(pos, 3)
  const color = new THREE.Float32BufferAttribute(colors, 3)
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })
  const makeMesh = (name: string, list: number[]) => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', position)
    g.setAttribute('color', color)
    g.setIndex(list)
    const m = new THREE.Mesh(g, mat)
    m.name = name
    m.castShadow = true
    m.receiveShadow = false
    m.frustumCulled = false
    m.userData.noOutline = true
    return m
  }

  const body = new THREE.Group()
  const house = new THREE.Group()
  const boomG = new THREE.Group()
  const stickG = new THREE.Group()
  house.name = 'casa'
  boomG.name = 'lanca'
  stickG.name = 'braco'
  boomG.position.copy(P0)
  stickG.position.copy(P1).sub(P0)
  body.add(house)
  house.add(boomG)
  boomG.add(stickG)

  body.add(makeMesh('chassi-malha', parts[0]))
  house.add(makeMesh('casa-malha', parts[1]))
  {
    const m = makeMesh('lanca-malha', parts[2])
    m.position.copy(P0).negate()
    boomG.add(m)
  }
  {
    const m = makeMesh('braco-malha', parts[3])
    m.position.copy(P1).negate()
    stickG.add(m)
  }

  // ------------------------------------------------------- esteira que rola
  // O cinto do arquivo é um laço fechado em volta do trem de rodagem. Aqui os
  // vértices do cinto andam por esse laço na velocidade da esteira — sem isso
  // a máquina desliza com as sapatas paradinhas.
  const trackBox = new THREE.Box3()
  for (let i = 0; i < n; i++) {
    const y = pos[i * 3 + 1]
    if (y > 0.12 * S) continue
    trackBox.expandByPoint(new THREE.Vector3(pos[i * 3], y, pos[i * 3 + 2]))
  }
  const trackLen = trackBox.isEmpty() ? 3.6 : trackBox.max.z - trackBox.min.z
  const halfW = trackBox.isEmpty() ? 1.6 : Math.max(Math.abs(trackBox.min.x), Math.abs(trackBox.max.x))

  type Belt = { idxs: number[]; s: number[]; d: number[]; cz: number; cy: number; a: number; r: number; len: number }
  const belts: Belt[] = []
  for (const side of [-1, 1]) {
    let zmin = Infinity, zmax = -Infinity, ymin = Infinity, ymax = -Infinity
    for (let i = 0; i < n; i++) {
      const x = pos[i * 3]
      if (Math.sign(x) !== side || Math.abs(x) < 0.42 * halfW) continue
      if (pos[i * 3 + 1] > 0.16 * S) continue
      zmin = Math.min(zmin, pos[i * 3 + 2]); zmax = Math.max(zmax, pos[i * 3 + 2])
      ymin = Math.min(ymin, pos[i * 3 + 1]); ymax = Math.max(ymax, pos[i * 3 + 1])
    }
    if (!Number.isFinite(zmin)) continue
    const r = (ymax - ymin) / 2
    const cz = (zmax + zmin) / 2
    const cy = (ymax + ymin) / 2
    const a = Math.max(0.05, (zmax - zmin) / 2 - r)
    const belt: Belt = { idxs: [], s: [], d: [], cz, cy, a, r, len: 2 * (2 * a + Math.PI * r) }
    for (let i = 0; i < n; i++) {
      const x = pos[i * 3]
      if (Math.sign(x) !== side || Math.abs(x) < 0.42 * halfW) continue
      const y = pos[i * 3 + 1]
      const z = pos[i * 3 + 2]
      const zc = Math.max(cz - a, Math.min(cz + a, z))
      const dy = y - cy
      const dz = z - zc
      const d = Math.hypot(dz, dy) - r
      if (d < -0.16 || d > 0.04) continue
      let s: number
      if (z >= cz - a && z <= cz + a) {
        s = dy < 0 ? z - (cz - a) : 2 * a + Math.PI * r + (cz + a - z)
      } else if (z > cz + a) {
        const phi = Math.atan2(z - (cz + a), -dy)
        s = 2 * a + (phi < 0 ? phi + Math.PI : phi) * r
      } else {
        const phi = Math.atan2(cz - a - z, dy)
        s = 4 * a + Math.PI * r + (phi < 0 ? phi + Math.PI : phi) * r
      }
      belt.idxs.push(i)
      belt.s.push(s)
      belt.d.push(d)
    }
    belts.push(belt)
  }

  const beltAt = (b: Belt, s: number) => {
    let t = ((s % b.len) + b.len) % b.len
    if (t < 2 * b.a) return { z: b.cz - b.a + t, y: b.cy - b.r, nz: 0, ny: -1 }
    t -= 2 * b.a
    if (t < Math.PI * b.r) {
      const p = t / b.r
      return { z: b.cz + b.a + Math.sin(p) * b.r, y: b.cy - Math.cos(p) * b.r, nz: Math.sin(p), ny: -Math.cos(p) }
    }
    t -= Math.PI * b.r
    if (t < 2 * b.a) return { z: b.cz + b.a - t, y: b.cy + b.r, nz: 0, ny: 1 }
    t -= 2 * b.a
    const p = t / b.r
    return { z: b.cz - b.a - Math.sin(p) * b.r, y: b.cy + Math.cos(p) * b.r, nz: -Math.sin(p), ny: Math.cos(p) }
  }

  const arr = position.array as Float32Array
  const tick = (dt: number, vLeft: number, vRight: number) => {
    const speeds = [vLeft, vRight]
    let moved = false
    for (let bi = 0; bi < belts.length; bi++) {
      const belt = belts[bi]
      const v = speeds[bi] ?? 0
      if (Math.abs(v) < 1e-4) continue
      moved = true
      for (let k = 0; k < belt.idxs.length; k++) {
        belt.s[k] -= v * dt // indo para a frente, o cinto corre para trás embaixo
        const p = beltAt(belt, belt.s[k])
        const i = belt.idxs[k]
        arr[i * 3 + 1] = p.y + p.ny * belt.d[k]
        arr[i * 3 + 2] = p.z + p.nz * belt.d[k]
      }
    }
    if (moved) position.needsUpdate = true
  }

  return {
    body,
    house,
    boom: boomG,
    stick: stickG,
    boomRest: BOOM_REST,
    stickRest: STICK_REST,
    boomLen: L1,
    stickLen: L2,
    stickPos: P1.clone().sub(P0),
    stickTip: P2.clone().sub(P1),
    trackLen,
    trackHalfW: halfW,
    seat: new THREE.Vector3(0, 0.3 * S, 0.1 * S),
    lamp: new THREE.Vector3(0, 0.36 * S, 0.14 * S),
    cylinders: [],
    tick,
  }
}
