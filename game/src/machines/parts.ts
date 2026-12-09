import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/**
 * Kit de modelagem procedural — peças com cara de máquina de verdade.
 *
 * Tudo é construído a partir de perfis (ExtrudeGeometry) e tubos, não de
 * caixas cruas. O objetivo é silhueta industrial: cantos arredondados,
 * chapas, tubulações que acompanham o chassi e esteiras contínuas.
 */

const UP = new THREE.Vector3(0, 1, 0)
const FWD = new THREE.Vector3(0, 0, 1)

/** retângulo com cantos arredondados (para extrudar) */
function roundedRect(w: number, h: number, r: number): THREE.Shape {
  const x = -w / 2
  const y = -h / 2
  const rr = Math.max(0.01, Math.min(r, Math.min(w, h) / 2 - 0.001))
  const s = new THREE.Shape()
  s.moveTo(x + rr, y)
  s.lineTo(x + w - rr, y)
  s.quadraticCurveTo(x + w, y, x + w, y + rr)
  s.lineTo(x + w, y + h - rr)
  s.quadraticCurveTo(x + w, y + h, x + w - rr, y + h)
  s.lineTo(x + rr, y + h)
  s.quadraticCurveTo(x, y + h, x, y + h - rr)
  s.lineTo(x, y + rr)
  s.quadraticCurveTo(x, y, x + rr, y)
  return s
}

/** caixa com cantos e arestas chanfrados — substitui BoxGeometry em tudo */
export function chamferBox(
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  bevel = 0.035,
): THREE.Mesh {
  const geo = new THREE.ExtrudeGeometry(roundedRect(w, h, Math.min(w, h) * 0.14), {
    depth: Math.max(0.01, d - bevel * 2),
    bevelEnabled: bevel > 0,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 1,
    curveSegments: 3,
    steps: 1,
  })
  geo.translate(0, 0, -(d - bevel * 2) / 2)
  geo.computeVertexNormals()
  const mesh = new THREE.Mesh(geo, mat)
  mesh.castShadow = true
  return mesh
}

export function cylinder(
  rTop: number,
  rBot: number,
  len: number,
  mat: THREE.Material,
  seg = 10,
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, len, seg, 1), mat)
  m.castShadow = true
  return m
}

/** tubo seguindo uma polilinha (mangueiras, corrimãos, escapamento) */
export function tube(points: Array<[number, number, number]>, radius: number, mat: THREE.Material): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)))
  const geo = new THREE.TubeGeometry(curve, Math.max(8, points.length * 5), radius, 5, false)
  const m = new THREE.Mesh(geo, mat)
  m.castShadow = true
  return m
}

/** placa fina (chapas de reforço, degraus, soleiras) */
export function plate(w: number, h: number, d: number, mat: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat)
  m.castShadow = true
  return m
}

/**
 * Caixa com seção trapezoidal (braços, lanças, torres).
 * Perfil retangular que afina ao longo do comprimento em +Z.
 */
export function taperedBox(
  w1: number,
  h1: number,
  w2: number,
  h2: number,
  len: number,
  material: THREE.Material,
): THREE.Mesh {
  const z0 = 0
  const z1 = len
  const a = [
    [-w1 / 2, -h1 / 2, z0],
    [w1 / 2, -h1 / 2, z0],
    [w1 / 2, h1 / 2, z0],
    [-w1 / 2, h1 / 2, z0],
  ]
  const b = [
    [-w2 / 2, -h2 / 2, z1],
    [w2 / 2, -h2 / 2, z1],
    [w2 / 2, h2 / 2, z1],
    [-w2 / 2, h2 / 2, z1],
  ]
  const verts: number[] = []
  const quad = (p0: number[], p1: number[], p2: number[], p3: number[]) => {
    verts.push(...p0, ...p1, ...p2, ...p0, ...p2, ...p3)
  }
  quad(a[0], a[1], b[1], b[0])
  quad(a[3], b[3], b[2], a[2])
  quad(a[0], b[0], b[3], a[3])
  quad(a[1], a[2], b[2], b[1])
  quad(a[3], a[2], a[1], a[0])
  quad(b[0], b[1], b[2], b[3])

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3))
  geo.computeVertexNormals()
  const mesh = new THREE.Mesh(geo, material)
  mesh.castShadow = true
  return mesh
}

/**
 * Braço com "joelho": dois trechos afunilados soldados com ângulo.
 * Usado na lança da escavadeira e nos braços da pá carregadeira.
 */
export function kinkedArm(
  w1: number,
  h1: number,
  wm: number,
  hm: number,
  w2: number,
  h2: number,
  l1: number,
  l2: number,
  bend: number,
  mat: THREE.Material,
): THREE.Group {
  const g = new THREE.Group()
  const first = taperedBox(w1, h1, wm, hm, l1, mat)
  g.add(first)

  const knee = new THREE.Group()
  knee.position.set(0, 0, l1)
  knee.rotation.x = -bend
  const second = taperedBox(wm, hm, w2, h2, l2, mat)
  knee.add(second)
  // reforço no joelho
  const gusset = chamferBox(wm * 1.06, hm * 1.06, 0.16, mat, 0.02)
  gusset.position.set(0, 0, 0.02)
  knee.add(gusset)
  g.add(knee)
  return g
}

/**
 * Caçamba de verdade: chapa curva (fundo + costas) aberta em cima, duas
 * chapas laterais, lábio superior, borda de corte e dentes.
 */
export function bucketShell(
  width: number,
  mat: THREE.Material,
  steel: THREE.Material,
  teeth = 5,
  toothMat: THREE.Material = steel,
): THREE.Group {
  // CAÇAMBA DE ESCAVADEIRA (backhoe): pino na ORIGEM. A concha desce pela
  // parede traseira, faz o fundo em arco e termina no fio de corte lá na
  // frente, em baixo. A BOCA é o vão entre o fio de corte e o topo da parede
  // traseira — ela olha para CIMA e para TRÁS, para o motorista, que é como a
  // caçamba de verdade fica. Nada de parede alta na frente da boca.
  const g = new THREE.Group()
  const hw = width / 2
  const wall = 0.06

  // perfil lateral (z para frente, y para cima)
  const P: Array<[number, number]> = [
    [-0.10, 0.12], // topo da parede traseira, logo abaixo do pino
    [-0.26, -0.04],
    [-0.33, -0.34],
    [-0.26, -0.64],
    [-0.04, -0.88],
    [0.28, -1.02],
    [0.62, -1.08],
    [0.92, -1.04], // fio de corte
    [1.06, -0.94], // lábio curto, virado para cima
  ]

  // ---- concha: tira de quads (fora pintado / dentro em aço)
  const shell = (offset: number, material: THREE.Material, side = THREE.DoubleSide) => {
    const verts: number[] = []
    for (let i = 0; i < P.length - 1; i++) {
      const [z0, y0] = P[i]
      const [z1, y1] = P[i + 1]
      const dz = z1 - z0
      const dy = y1 - y0
      const len = Math.hypot(dz, dy) || 1
      const nz = (dy / len) * offset
      const ny = (-dz / len) * offset
      const x0 = -hw + wall
      const x1 = hw - wall
      verts.push(x0, y0 + ny, z0 + nz, x1, y0 + ny, z0 + nz, x1, y1 + ny, z1 + nz)
      verts.push(x0, y0 + ny, z0 + nz, x1, y1 + ny, z1 + nz, x0, y1 + ny, z1 + nz)
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3))
    geo.computeVertexNormals()
    const m = new THREE.Mesh(
      geo,
      new THREE.MeshLambertMaterial({
        color: (material as THREE.MeshLambertMaterial).color,
        flatShading: true,
        side,
      }),
    )
    m.castShadow = true
    return m
  }
  g.add(shell(0, mat))
  const innerMat = new THREE.MeshLambertMaterial({
    color: '#6b6659',
    flatShading: true,
    side: THREE.DoubleSide,
  })
  g.add(shell(wall, innerMat))

  // ---- laterais: chapa com a silhueta (é o que dá a forma da boca)
  const shape = new THREE.Shape()
  shape.moveTo(P[0][0], P[0][1])
  for (let i = 1; i < P.length; i++) shape.lineTo(P[i][0], P[i][1])
  shape.closePath()
  const sideGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.06,
    bevelEnabled: true,
    bevelSize: 0.012,
    bevelThickness: 0.012,
    bevelSegments: 1,
    curveSegments: 2,
  })
  sideGeo.rotateY(-Math.PI / 2)

  for (const sx of [-1, 1]) {
    const m = new THREE.Mesh(sideGeo, mat)
    m.position.set(sx * hw - (sx > 0 ? 0 : 0.06), 0, 0)
    m.castShadow = true
    g.add(m)
    // friso de borda da chapa lateral
    {
      const verts: number[] = []
      const bw = 0.035
      for (let i = 0; i < P.length - 1; i++) {
        const [z0, y0] = P[i]
        const [z1, y1] = P[i + 1]
        const dz = z1 - z0
        const dy = y1 - y0
        const len = Math.hypot(dz, dy) || 1
        const nz = (dy / len) * bw
        const ny = (-dz / len) * bw
        const x = sx * (hw + 0.004)
        verts.push(x, y0, z0, x, y1, z1, x, y1 + ny, z1 + nz)
        verts.push(x, y0, z0, x, y1 + ny, z1 + nz, x, y0 + ny, z0 + nz)
      }
      const bgeo = new THREE.BufferGeometry()
      bgeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3))
      bgeo.computeVertexNormals()
      const bm = new THREE.Mesh(
        bgeo,
        new THREE.MeshLambertMaterial({ color: '#b98a12', flatShading: true, side: THREE.DoubleSide }),
      )
      g.add(bm)
    }
    // cortador de canto (chapa parafusada na quina de ataque)
    const cutter = taperedBox(0.035, 0.4, 0.02, 0.12, 0.24, steel)
    cutter.position.set(sx * (hw - 0.05), -0.94, 0.86)
    cutter.rotation.x = 1.15
    g.add(cutter)
  }

  // ---- reforço da boca: barra dobrada no topo da parede traseira
  {
    const bar = taperedBox(width - 0.02, 0.14, width - 0.02, 0.1, 0.3, mat)
    bar.rotation.x = Math.PI / 2 + 0.42
    bar.position.set(0, P[0][1] - 0.03, P[0][0] + 0.02)
    g.add(bar)
  }

  // ---- chapa de fundo com nervuras (dorso, do lado de fora)
  for (const dx of [-0.31, 0, 0.31]) {
    const rib = plate(0.075, 0.55, 0.05, steel)
    rib.position.set(dx * width, -0.5, -0.315)
    rib.rotation.x = -0.3
    g.add(rib)
  }
  // faixas de desgaste por dentro do fundo (chapa soldada, como na foto)
  for (const dx of [-0.34, 0, 0.34]) {
    const wear = plate(0.16, 0.03, 0.7, steel)
    wear.position.set(dx * width, -0.995, 0.36)
    wear.rotation.x = 0.12
    g.add(wear)
  }

  // ---- lábio de corte parafusado
  const lip = taperedBox(width - 0.03, 0.1, width - 0.05, 0.06, 0.22, steel)
  lip.rotation.x = -0.4
  lip.position.set(0, -1.03, 0.92)
  g.add(lip)
  for (let i = 0; i < 6; i++) {
    const bx = (i / 5 - 0.5) * (width - 0.34)
    const bolt = cylinder(0.022, 0.022, 0.05, steel, 6)
    bolt.rotation.x = Math.PI / 2 - 0.36
    bolt.position.set(bx, -0.99, 1.0)
    g.add(bolt)
  }

  // ---- dentes (adaptador + ponta + pino)
  for (let i = 0; i < teeth; i++) {
    const k = teeth === 1 ? 0.5 : i / (teeth - 1)
    const x = (k - 0.5) * (width - 0.26)
    const adapter = taperedBox(0.16, 0.19, 0.13, 0.15, 0.22, steel)
    adapter.rotation.x = 0.4
    adapter.position.set(x, -1.03, 1.02)
    g.add(adapter)
    const tooth = taperedBox(0.13, 0.17, 0.02, 0.04, 0.4, toothMat)
    tooth.rotation.x = 0.4
    tooth.position.set(x, -1.06, 1.2)
    tooth.castShadow = true
    g.add(tooth)
    const pin = cylinder(0.017, 0.017, 0.19, steel, 6)
    pin.rotation.z = Math.PI / 2
    pin.position.set(x, -0.99, 1.1)
    g.add(pin)
  }

  // ---- teto: chapa que fecha a parte de trás da boca (como na foto)
  {
    const zA = P[0][0]
    const yA = P[0][1]
    const zB = zA + (P[P.length - 1][0] - zA) * 0.3
    const yB = yA + (P[P.length - 1][1] - yA) * 0.3
    const len = Math.hypot(zB - zA, yB - yA)
    const roof = plate(width - 0.07, 0.05, len, mat)
    roof.position.set(0, (yA + yB) / 2 + 0.035, (zA + zB) / 2)
    roof.rotation.x = Math.atan2(yB - yA, zB - zA)
    g.add(roof)
    // aba de transbordo levantada no fim do teto
    const guard = plate(width - 0.1, 0.1, 0.045, mat)
    guard.position.set(0, yB + 0.055, zB - 0.02)
    g.add(guard)
    // reforço sob o teto (duas travessas)
    for (const dx of [-0.34, 0.34]) {
      const rib = plate(0.07, 0.1, len * 0.86, steel)
      rib.position.set(dx * width, (yA + yB) / 2 - 0.04, (zA + zB) / 2)
      rib.rotation.x = Math.atan2(yB - yA, zB - zA)
      g.add(rib)
    }
  }

  // ---- orelhas: chapa dupla com boss redondo no pino
  for (const sx of [-1, 1]) {
    const lug = plate(0.08, 0.34, 0.6, mat)
    lug.position.set(sx * (hw - 0.1), -0.1, -0.18)
    g.add(lug)
    const boss = cylinder(0.12, 0.12, 0.1, steel, 14)
    boss.rotation.z = Math.PI / 2
    boss.position.set(sx * (hw - 0.1), 0, 0)
    g.add(boss)
    const bossRing = cylinder(0.062, 0.062, 0.13, steel, 10)
    bossRing.rotation.z = Math.PI / 2
    bossRing.position.set(sx * (hw - 0.1), 0, 0)
    g.add(bossRing)
  }
  const mainPin = cylinder(0.055, 0.055, width - 0.12, steel, 10)
  mainPin.rotation.z = Math.PI / 2
  g.add(mainPin)
  const beam = chamferBox(width - 0.18, 0.13, 0.18, steel, 0.02)
  beam.position.set(0, -0.04, -0.3)
  g.add(beam)

  // ---- orelha do tirante (H-link), atrás e acima do pino
  const linkLug = chamferBox(0.17, 0.2, 0.15, steel, 0.02)
  linkLug.position.set(0, 0.14, -0.34)
  g.add(linkLug)
  const linkPin = cylinder(0.055, 0.055, 0.24, steel, 10)
  linkPin.rotation.z = Math.PI / 2
  linkPin.position.set(0, 0.2, -0.34)
  g.add(linkPin)

  // ---- calcanhar (chapa de desgaste no fundo traseiro)
  for (const dx of [-0.34, 0.34]) {
    const heel = plate(0.22, 0.1, 0.16, steel)
    heel.position.set(dx, -0.6, -0.06)
    heel.rotation.x = -0.5
    g.add(heel)
  }

  return g
}

/** perfil lateral (z,y) extrudado na largura — peças com "barriga" de máquina real */
export function extrudedProfile(
  pts: Array<[number, number]>,
  width: number,
  mat: THREE.Material,
  bevel = 0.025,
): THREE.Mesh {
  const shape = new THREE.Shape()
  shape.moveTo(pts[0][0], pts[0][1])
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1])
  shape.closePath()
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.02, width - bevel * 2),
    bevelEnabled: bevel > 0,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 1,
    curveSegments: 2,
  })
  geo.rotateY(-Math.PI / 2)
  geo.translate(width / 2, 0, 0)
  geo.computeVertexNormals()
  const mesh = new THREE.Mesh(geo, mat)
  mesh.castShadow = true
  return mesh
}

// ---------------------------------------------------------------- esteiras
const TRACK_SHOES = 42

export type TrackBelt = {
  group: THREE.Group
  shoes: THREE.InstancedMesh
  bars: THREE.InstancedMesh
  /** avança as sapatas (metros percorridos) */
  advance(dist: number): void
}

/**
 * Esteira contínua: sapatas instanciadas percorrendo um circuito tipo estádio.
 * A altura do circuito bate com o chassi, então a sapata "abraça" o solo.
 */
export function trackBelt(
  len: number,
  width: number,
  radius: number,
  mat: THREE.Material,
  grouserMat: THREE.Material = mat,
): TrackBelt {
  const straight = Math.max(0.2, len - radius * 2)
  const perim = straight * 2 + Math.PI * 2 * radius

  const shoeLen = perim / TRACK_SHOES
  // sapata = chapa + talão de unha largo (é o que dá a leitura de esteira)
  const plateGeo = new THREE.BoxGeometry(width, 0.07, shoeLen)
  const barGeo = new THREE.BoxGeometry(width * 0.9, 0.045, shoeLen * 0.42)
  barGeo.translate(0, 0.05, 0)
  const geo = mergeGeometries([plateGeo]) ?? plateGeo
  const shoes = new THREE.InstancedMesh(geo, mat, TRACK_SHOES)
  shoes.castShadow = true
  shoes.frustumCulled = false

  // garra (grouser) em material próprio: dá contraste de sapata por sapata
  const bars = new THREE.InstancedMesh(barGeo, grouserMat, TRACK_SHOES)
  bars.frustumCulled = false

  const group = new THREE.Group()
  group.add(shoes)
  group.add(bars)

  const pos = new THREE.Vector3()
  const tan = new THREE.Vector3()
  const out = new THREE.Vector3()
  const xAxis = new THREE.Vector3()
  const basis = new THREE.Matrix4()
  const rot = new THREE.Quaternion()
  const scale = new THREE.Vector3(1, 1, 1)
  const mat4 = new THREE.Matrix4()

  const sample = (s: number, p: THREE.Vector3, t: THREE.Vector3, o: THREE.Vector3) => {
    const q = ((s % perim) + perim) % perim
    if (q < straight) {
      // trecho inferior (indo para frente)
      p.set(0, -radius, -straight / 2 + q)
      t.set(0, 0, 1)
      o.set(0, -1, 0)
    } else if (q < straight + Math.PI * radius) {
      // frente (meia volta)
      const th = (q - straight) / radius
      p.set(0, -radius * Math.cos(th), straight / 2 + radius * Math.sin(th))
      t.set(0, Math.sin(th), Math.cos(th))
      o.set(0, -Math.cos(th), Math.sin(th))
    } else if (q < straight * 2 + Math.PI * radius) {
      // trecho superior (voltando)
      p.set(0, radius, straight / 2 - (q - straight - Math.PI * radius))
      t.set(0, 0, -1)
      o.set(0, 1, 0)
    } else {
      // traseira
      const th = (q - straight * 2 - Math.PI * radius) / radius
      p.set(0, radius * Math.cos(th), -straight / 2 - radius * Math.sin(th))
      t.set(0, -Math.sin(th), -Math.cos(th))
      o.set(0, Math.cos(th), -Math.sin(th))
    }
  }

  let phase = 0
  const place = () => {
    for (let i = 0; i < TRACK_SHOES; i++) {
      const s = (i / TRACK_SHOES) * perim + phase
      sample(s, pos, tan, out)
      xAxis.set(-1, 0, 0)
      basis.makeBasis(xAxis, out, tan)
      rot.setFromRotationMatrix(basis)
      mat4.compose(pos, rot, scale)
      shoes.setMatrixAt(i, mat4)
      bars.setMatrixAt(i, mat4)
    }
    shoes.instanceMatrix.needsUpdate = true
    bars.instanceMatrix.needsUpdate = true
  }
  place()

  return {
    group,
    shoes,
    bars,
    advance(dist: number) {
      phase = (phase + dist) % perim
      place()
    },
  }
}

/** parafusos/porcas em círculo (flanges, pinos) — uma chamada, 1 draw call */
export function boltRing(
  parent: THREE.Object3D,
  radius: number,
  count: number,
  boltR: number,
  len: number,
  mat: THREE.Material,
  axis: 'x' | 'y' | 'z' = 'x',
  position: [number, number, number] = [0, 0, 0],
): THREE.InstancedMesh {
  const geo = new THREE.CylinderGeometry(boltR, boltR, len, 6)
  const mesh = new THREE.InstancedMesh(geo, mat, count)
  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const p = new THREE.Vector3()
  const s = new THREE.Vector3(1, 1, 1)
  const rot = new THREE.Euler(
    axis === 'x' ? 0 : axis === 'z' ? Math.PI / 2 : 0,
    0,
    axis === 'x' ? Math.PI / 2 : 0,
  )
  q.setFromEuler(rot)
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2
    const ca = Math.cos(a) * radius
    const sa = Math.sin(a) * radius
    const ox = axis === 'y' ? ca : axis === 'z' ? ca : 0
    const oy = axis === 'x' ? ca : axis === 'z' ? sa : 0
    const oz = axis === 'x' ? sa : axis === 'y' ? sa : 0
    p.set(position[0] + ox, position[1] + oy, position[2] + oz)
    m.compose(p, q, s)
    mesh.setMatrixAt(i, m)
  }
  mesh.instanceMatrix.needsUpdate = true
  parent.add(mesh)
  return mesh
}

/** grade de ventilação (uma malha instanciada de ripas) */
export function louverPanel(
  w: number,
  h: number,
  count: number,
  mat: THREE.Material,
  vertical = false,
): THREE.Group {
  const g = new THREE.Group()
  const geo = vertical
    ? new THREE.BoxGeometry(w / count * 0.55, h, 0.05)
    : new THREE.BoxGeometry(w, h / count * 0.5, 0.05)
  const mesh = new THREE.InstancedMesh(geo, mat, count)
  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const p = new THREE.Vector3()
  const s = new THREE.Vector3(1, 1, 1)
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1) - 0.5
    if (vertical) p.set(t * w, 0, 0)
    else p.set(0, t * h, 0)
    m.compose(p, q, s)
    mesh.setMatrixAt(i, m)
  }
  mesh.instanceMatrix.needsUpdate = true
  g.add(mesh)
  return g
}

/** placa antiderrapante: base escura + nervuras */
export function treadPlate(w: number, d: number, mat: THREE.Material, ribMat: THREE.Material): THREE.Group {
  const g = new THREE.Group()
  const base = plate(w, 0.05, d, mat)
  g.add(base)
  const ribs = Math.max(2, Math.floor(d / 0.16))
  const ribGeo = new THREE.BoxGeometry(w * 0.92, 0.02, 0.035)
  const mesh = new THREE.InstancedMesh(ribGeo, ribMat, ribs)
  const m = new THREE.Matrix4()
  for (let i = 0; i < ribs; i++) {
    const z = -d / 2 + (i + 0.5) * (d / ribs)
    m.makeTranslation(0, 0.035, z)
    mesh.setMatrixAt(i, m)
  }
  mesh.instanceMatrix.needsUpdate = true
  g.add(mesh)
  return g
}

/** farol de trabalho (carcaça + lente) */
/**
 * Adesivo de frota: número grande + nome pequeno, fundo transparente.
 * Feito em canvas — se não houver `document` (ferramentas de render em Node)
 * devolve null e a peça simplesmente não é criada.
 */
const decalCache = new Map<string, THREE.Texture | null>()
export function decalTexture(number: string, name: string, accent = '#2b2b28'): THREE.Texture | null {
  const key = `${number}|${name}|${accent}`
  if (decalCache.has(key)) return decalCache.get(key)!
  if (typeof document === 'undefined') {
    decalCache.set(key, null)
    return null
  }
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 256
  const g = c.getContext('2d')!
  g.clearRect(0, 0, 512, 256)
  // faixa de identificação
  g.fillStyle = accent
  g.fillRect(0, 196, 512, 60)
  g.fillStyle = '#efe6cd'
  g.textAlign = 'center'
  g.font = 'bold 150px system-ui, sans-serif'
  g.fillText(number, 256, 176)
  g.font = 'bold 34px system-ui, sans-serif'
  g.fillText(name, 256, 238)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  decalCache.set(key, tex)
  return tex
}

/** chapa com adesivo aplicado (fica a 2 mm da superfície, sem brigar com ela) */
export function decalPlate(
  w: number,
  h: number,
  number: string,
  name: string,
  accent = '#2b2b28',
): THREE.Mesh | null {
  const map = decalTexture(number, name, accent)
  if (!map) return null
  const geo = new THREE.PlaneGeometry(w, h)
  const mat = new THREE.MeshLambertMaterial({
    map,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  })
  const m = new THREE.Mesh(geo, mat)
  m.renderOrder = 2
  m.userData.noOutline = true // contorno num adesivo viraria uma moldura preta
  return m
}

/**
 * Mancha de barro que só aparece com o uso. Cada máquina guarda um `wear`
 * (0..1) que cresce com o serviço; as manchas acordam em limiares diferentes,
 * então a sujeira vai "chegando" em vez de aparecer toda de uma vez.
 */
export type WearBlob = { mesh: THREE.Mesh; from: number }
export function wearBlob(
  mat: THREE.Material,
  w: number,
  h: number,
  d: number,
  from: number,
): WearBlob {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat)
  mesh.castShadow = false
  mesh.receiveShadow = true
  mesh.scale.setScalar(0.001)
  mesh.visible = false
  mesh.userData.noOutline = true
  return { mesh, from }
}

/** aplica o desgaste nas manchas: 0 = limpa, 1 = usada de obra */
export function applyWear(blobs: WearBlob[], wear: number) {
  for (const b of blobs) {
    const k = THREE.MathUtils.clamp((wear - b.from) / 0.28, 0, 1)
    b.mesh.visible = k > 0.02
    if (b.mesh.visible) b.mesh.scale.setScalar(0.35 + k * 0.65)
  }
}

export function workLight(
  housing: THREE.Material,
  lens: THREE.Material,
  size = 0.16,
): THREE.Group {
  const g = new THREE.Group()
  const body = chamferBox(size, size * 0.8, size * 0.7, housing, 0.012)
  g.add(body)
  const face = plate(size * 0.78, size * 0.62, 0.03, lens)
  face.position.z = size * 0.36
  g.add(face)
  return g
}

// ---------------------------------------------------------------- rodas
export type Wheel = { group: THREE.Group; spin(angle: number): void }

/** pneu com banda de rodagem, aro e cubo (eixo em X) */
export function wheelAssembly(
  radius: number,
  width: number,
  rubber: THREE.Material,
  rimMat: THREE.Material,
  lugs = 9,
): Wheel {
  const g = new THREE.Group()
  const R = radius
  const W = width
  const dark = rubber

  // ---- pneu: carcaça + ombros arredondados (sem ombro o pneu parece um disco)
  const carcass = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.96, R * 0.96, W, 18, 1, true), rubber)
  carcass.rotation.z = Math.PI / 2
  carcass.castShadow = true
  g.add(carcass)

  for (const sx of [-1, 1]) {
    const shoulder = new THREE.Mesh(
      new THREE.CylinderGeometry(R * 0.9, R * 0.78, W * 0.16, 16, 1, true),
      rubber,
    )
    shoulder.rotation.z = Math.PI / 2
    shoulder.position.x = sx * (W * 0.44)
    shoulder.castShadow = true
    g.add(shoulder)
  }

  // ---- banda de rodagem: duas fileiras defasadas, em ângulo (desenho de obra)
  const perRow = Math.max(6, Math.round(lugs * 0.75))
  const lugGeo = new THREE.BoxGeometry(W * 0.4, R * 0.13, R * 0.26)
  for (const row of [-1, 1]) {
    const mesh = new THREE.InstancedMesh(lugGeo, dark, perRow)
    mesh.castShadow = true
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const p = new THREE.Vector3()
    const sc = new THREE.Vector3(1, 1, 1)
    for (let i = 0; i < perRow; i++) {
      const a = (i / perRow) * Math.PI * 2 + (row > 0 ? Math.PI / perRow : 0)
      p.set(row * W * 0.21, Math.cos(a) * (R * 0.92), Math.sin(a) * (R * 0.92))
      q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -a + 0.18 * row)
      m.compose(p, q, sc)
      mesh.setMatrixAt(i, m)
    }
    g.add(mesh)
  }

  // ---- aro: nas duas Faces do pneu (o aro tem de aparecer, é o que dá leitura)
  for (const sx of [-1, 1]) {
    // disco do aro, rente à parede do pneu
    const plateRim = new THREE.Mesh(
      new THREE.CylinderGeometry(R * 0.62, R * 0.62, W * 0.06, 18, 1),
      rimMat,
    )
    plateRim.rotation.z = Math.PI / 2
    plateRim.position.x = sx * (W * 0.47)
    g.add(plateRim)
    // bojo (disco côncavo) mais para dentro
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.5, R * 0.34, W * 0.12, 16, 1), rimMat)
    dish.rotation.z = Math.PI / 2
    dish.position.x = sx * (W * 0.4)
    g.add(dish)
    // cubo + porcas
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.19, R * 0.19, W * 0.1, 10, 1), rimMat)
    hub.rotation.z = Math.PI / 2
    hub.position.x = sx * (W * 0.5)
    g.add(hub)
    boltRing(g, R * 0.36, 8, R * 0.032, W * 0.52, dark, 'x', [sx * (W * 0.5), 0, 0])
    boltRing(g, R * 0.19, 6, R * 0.026, W * 0.56, dark, 'x', [sx * (W * 0.5), 0, 0])
  }

  const inner = new THREE.Group()
  inner.add(g)

  return {
    group: inner,
    spin(angle: number) {
      g.rotation.x += angle
    },
  }
}

/**
 * Contorno de tinta nas peças grandes (estilo desenho técnico da referência).
 * Só entra em malhas com raio acima de `minRadius` e nunca em InstancedMesh —
 * senão vira uma nuvem de linhas e mata o desempenho no celular.
 */
export function addOutlines(
  root: THREE.Object3D,
  minRadius = 0.45,
  color = 0x16160f,
  opacity = 0.72,
  maxCount = 46,
): THREE.LineSegments[] {
  const mat = new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
  })
  // primeiro escolhe as peças maiores: no celular não dá para contornar tudo
  type Cand = { mesh: THREE.Mesh; radius: number }
  const cands: Cand[] = []
  const box = new THREE.Box3()
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!(mesh as any).isMesh) return
    if ((mesh as any).isInstancedMesh) return
    if (mesh.userData.noOutline) return
    const geo = mesh.geometry as THREE.BufferGeometry
    if (!geo?.attributes?.position) return
    geo.computeBoundingBox()
    if (!geo.boundingBox) return
    box.copy(geo.boundingBox)
    const r = box.getSize(new THREE.Vector3()).length() * 0.5
    if (r < minRadius) return
    cands.push({ mesh, radius: r })
  })
  cands.sort((a, b) => b.radius - a.radius)

  const made: THREE.LineSegments[] = []
  for (const c of cands.slice(0, maxCount)) {
    const edges = new THREE.EdgesGeometry(c.mesh.geometry as THREE.BufferGeometry, 32)
    const line = new THREE.LineSegments(edges, mat)
    line.renderOrder = 2
    line.raycast = () => {}
    c.mesh.add(line)
    made.push(line)
  }
  return made
}

/** para-lama em arco (chapa curvada sobre o pneu) */
export function fenderArch(
  radius: number,
  width: number,
  mat: THREE.Material,
  dark: THREE.Material,
): THREE.Group {
  const g = new THREE.Group()
  const shell = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, width, 16, 1, true, Math.PI * 0.08, Math.PI * 0.84),
    mat,
  )
  shell.rotation.z = Math.PI / 2
  shell.castShadow = true
  g.add(shell)
  // borda dobrada (dá espessura à chapa)
  for (const sx of [-1, 1]) {
    const lip = new THREE.Mesh(
      new THREE.CylinderGeometry(radius + 0.025, radius + 0.025, width * 0.07, 16, 1, true, Math.PI * 0.08, Math.PI * 0.84),
      dark,
    )
    lip.rotation.z = Math.PI / 2
    lip.position.x = sx * width * 0.46
    g.add(lip)
  }
  return g
}

export function operatorCab(
  w: number,
  h: number,
  d: number,
  paint: THREE.Material,
  dark: THREE.Material,
  glass: THREE.Material,
  seatMat: THREE.Material,
): { group: THREE.Group; seat: THREE.Vector3 } {
  const g = new THREE.Group()
  const post = 0.075

  // piso com saia (a cabine assenta sobre um caixão, não numa folha)
  const floor = chamferBox(w, 0.16, d, paint, 0.02)
  floor.position.y = 0.08
  g.add(floor)
  const skirt = plate(w + 0.04, 0.1, d + 0.04, dark)
  skirt.position.y = 0.03
  g.add(skirt)

  // colunas de canto com espessura de verdade
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const p = chamferBox(post, h, post, paint, 0.028)
      p.position.set((sx * (w - post)) / 2, h / 2, (sz * (d - post)) / 2)
      g.add(p)
    }
  }
  // travessa superior e inferior em volta do vidro
  for (const y of [0.16, h - 0.05]) {
    const th = y < 0.3 ? 0.14 : 0.1
    for (const sz of [-1, 1]) {
      const rail = plate(w - 0.06, th, 0.08, paint)
      rail.position.set(0, y, (sz * (d - 0.06)) / 2)
      g.add(rail)
    }
    for (const sx of [-1, 1]) {
      const rail = plate(0.08, th, d - 0.06, paint)
      rail.position.set((sx * (w - 0.06)) / 2, y, 0)
      g.add(rail)
    }
  }

  // teto com calha e quebra-sol
  const roof = chamferBox(w + 0.05, 0.13, d + 0.05, paint, 0.06)
  roof.position.y = h
  g.add(roof)
  // calha rente ao teto (o beiral largo dava cara de galpão)
  const gutter = chamferBox(w + 0.055, 0.035, d + 0.055, dark, 0.015)
  gutter.position.y = h - 0.045
  g.add(gutter)
  // caimento do teto: chapa mais estreita por cima, quina arredondada
  const cap = chamferBox(w - 0.04, 0.05, d - 0.04, paint, 0.022)
  cap.position.y = h + 0.085
  g.add(cap)
  for (const zz of [-0.3, 0, 0.3]) {
    const roofRib = plate(w - 0.04, 0.03, 0.06, dark)
    roofRib.position.set(0, h + 0.08, zz)
    g.add(roofRib)
  }
  const visor = plate(w + 0.06, 0.05, 0.34, paint)
  visor.position.set(0, h + 0.02, d / 2 + 0.16)
  visor.rotation.x = -0.16
  g.add(visor)

  // moldura preta de vedação (um aro escuro atrás de cada vidro)
  const seal = (pw: number, ph: number, px: number, py: number, pz: number, axis: 'z' | 'x') => {
    const back = axis === 'z' ? plate(pw + 0.07, ph + 0.07, 0.012, dark) : plate(0.012, ph + 0.07, pw + 0.07, dark)
    back.position.set(px, py, pz)
    g.add(back)
  }

  // vidros: frente, traseira e os dois lados
  const front = plate(w - 0.2, h - 0.42, 0.03, glass)
  seal(w - 0.2, h - 0.42, 0, h / 2 + 0.02, d / 2 - 0.07, 'z')
  front.position.set(0, h / 2 + 0.02, d / 2 - 0.05)
  g.add(front)
  // limpador
  const wiperPivot = new THREE.Group()
  wiperPivot.position.set(-w * 0.18, 0.28, d / 2 - 0.02)
  const wiper = plate(0.03, 0.03, 0.42, dark)
  wiper.position.z = 0.2
  wiperPivot.rotation.x = 0.5
  wiperPivot.add(wiper)
  g.add(wiperPivot)

  seal(w - 0.2, h - 0.5, 0, h / 2, -d / 2 + 0.07, 'z')
  const back = plate(w - 0.2, h - 0.5, 0.03, glass)
  back.position.set(0, h / 2, -d / 2 + 0.05)
  g.add(back)

  for (const sx of [-1, 1]) {
    // janela grande em cima + chapa embaixo (é assim que a cabine é feita)
    seal(d - 0.22, h - 0.6, (sx * (w - 0.06)) / 2 - sx * 0.02, h * 0.665, 0, 'x')
    const side = plate(0.03, h - 0.6, d - 0.22, glass)
    side.position.set((sx * (w - 0.06)) / 2, h * 0.665, 0)
    g.add(side)
    const lower = plate(0.035, 0.44, d - 0.2, paint)
    lower.position.set((sx * (w - 0.06)) / 2, 0.28, 0)
    g.add(lower)
  }

  // porta do lado direito (+X): moldura, dobradiças, maçaneta e vidro próprio
  const dx = -(w - 0.02) / 2
  // moldura da porta nas duas bordas (não atravessa o vidro)
  for (const sz of [-1, 1]) {
    const jamb = plate(0.05, h - 0.3, 0.07, paint)
    jamb.position.set(dx, h / 2, sz * (d / 2 - 0.08))
    g.add(jamb)
  }
  const sillRail = plate(0.05, 0.07, d - 0.16, paint)
  sillRail.position.set(dx, 0.24, 0)
  g.add(sillRail)
  for (const zz of [-d * 0.34, d * 0.34]) {
    const hinge = cylinder(0.035, 0.035, 0.14, dark, 8)
    hinge.position.set(dx - 0.03, h * 0.62, zz)
    g.add(hinge)
    const strap = plate(0.03, 0.1, 0.16, dark)
    strap.position.set(dx - 0.02, h * 0.62, zz + Math.sign(zz) * 0.1)
    g.add(strap)
  }
  const handle = plate(0.055, 0.3, 0.055, dark)
  handle.position.set(dx - 0.05, h * 0.36, d * 0.26)
  g.add(handle)
  // soleira de borracha da porta
  const foot = plate(0.06, 0.03, 0.34, dark)
  foot.position.set(dx - 0.03, 0.07, d * 0.24)
  g.add(foot)
  // metade de baixo da porta é chapa (padrão de escavadeira)
  const doorPanel = plate(0.05, h * 0.34, d - 0.3, paint)
  doorPanel.position.set(dx + 0.01, h * 0.24, 0)
  g.add(doorPanel)

  // degraus + corrimão de acesso (lado direito)
  // escada: degraus + duas longarinas (senão os degraus parecem barras soltas)
  const stepZ = d * 0.4
  for (const y of [0.3, 0.66, 1.02]) {
    const step = plate(0.26, 0.045, 0.2, dark)
    step.position.set(-w / 2 - 0.09, y, stepZ)
    g.add(step)
    // aba antiderrapante
    for (const dx of [-0.06, 0.06]) {
      const nub = plate(0.04, 0.02, 0.16, dark)
      nub.position.set(-w / 2 - 0.09 + dx, y + 0.035, stepZ)
      g.add(nub)
    }
  }
  for (const dz of [-0.09, 0.09]) {
    const rail = plate(0.04, 0.78, 0.035, dark)
    rail.position.set(-w / 2 - 0.2, 0.66, stepZ + dz)
    g.add(rail)
  }
  const ladderFoot = plate(0.24, 0.05, 0.2, dark)
  ladderFoot.position.set(-w / 2 - 0.09, 0.06, stepZ)
  g.add(ladderFoot)
  g.add(
    tube(
      [
        [-w / 2 - 0.06, 1.24, d * 0.42],
        [-w / 2 - 0.2, 1.3, d * 0.42],
        [-w / 2 - 0.2, h - 0.2, d * 0.42],
        [-w / 2 - 0.06, h - 0.14, d * 0.42],
      ],
      0.03,
      dark,
    ),
  )

  // retrovisores: haste dobrável + espelho retangular
  for (const sx of [-1, 1]) {
    const post = cylinder(0.022, 0.022, 0.42, dark, 6)
    post.rotation.z = sx * 0.5
    post.position.set(sx * (w / 2 + 0.14), h - 0.06, d / 2 - 0.02)
    g.add(post)
    const arm = plate(0.05, 0.05, 0.26, dark)
    arm.position.set(sx * (w / 2 + 0.24), h + 0.12, d / 2 + 0.1)
    g.add(arm)
    const glassMirror = plate(0.03, 0.26, 0.34, glass)
    glassMirror.position.set(sx * (w / 2 + 0.24), h + 0.12, d / 2 + 0.26)
    g.add(glassMirror)
    const mirrorBack = plate(0.05, 0.3, 0.38, dark)
    mirrorBack.position.set(sx * (w / 2 + 0.215), h + 0.12, d / 2 + 0.26)
    g.add(mirrorBack)
  }

  // interior
  const seat = plate(w * 0.42, 0.1, d * 0.34, seatMat)
  seat.position.set(0, 0.44, -d * 0.08)
  g.add(seat)
  const backrest = chamferBox(w * 0.42, 0.5, 0.1, seatMat, 0.02)
  backrest.position.set(0, 0.68, -d * 0.26)
  g.add(backrest)
  for (const sx of [-1, 1]) {
    const arm = plate(0.16, 0.06, 0.32, dark)
    arm.position.set(sx * w * 0.3, 0.52, d * 0.04)
    g.add(arm)
    const stick = cylinder(0.02, 0.02, 0.22, dark, 6)
    stick.position.set(sx * w * 0.3, 0.63, d * 0.1)
    g.add(stick)
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 5), dark)
    knob.position.set(sx * w * 0.3, 0.74, d * 0.1)
    g.add(knob)
  }
  const dash = chamferBox(w * 0.78, 0.16, 0.18, dark, 0.02)
  dash.position.set(0, 0.5, d * 0.4)
  g.add(dash)
  const pedals = plate(0.34, 0.05, 0.18, dark)
  pedals.position.set(0, 0.2, d * 0.28)
  g.add(pedals)

  return { group: g, seat: new THREE.Vector3(0, 0.95, 0) }
}

/** cilindro hidráulico dinâmico entre dois pontos (atualizado por frame) */
export class HydraulicCylinder {
  group = new THREE.Group()
  private barrel: THREE.Mesh
  private shaft: THREE.Mesh
  private cap: THREE.Mesh
  private gland: THREE.Mesh
  private baseEye: THREE.Mesh
  private headEye: THREE.Mesh
  private a: THREE.Object3D
  private b: THREE.Object3D
  private r: number
  private vA = new THREE.Vector3()
  private vB = new THREE.Vector3()
  private dir = new THREE.Vector3()

  constructor(
    private root: THREE.Object3D,
    a: THREE.Object3D,
    b: THREE.Object3D,
    r: number,
    steel: THREE.Material,
    chrome: THREE.Material,
    dark: THREE.Material = steel,
  ) {
    this.a = a
    this.b = b
    this.r = r

    // corpo, tampa, gaxeta, haste e olhais de pino
    this.barrel = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1, 10), steel)
    this.cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.14, r * 1.14, r * 0.5, 10), steel)
    this.gland = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.72, r * 0.72, r * 0.5, 8), dark)
    this.shaft = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.5, r * 0.5, 1, 8), chrome)
    const eyeGeo = new THREE.CylinderGeometry(r * 0.55, r * 0.55, r * 2.4, 8)
    eyeGeo.rotateZ(Math.PI / 2)
    this.baseEye = new THREE.Mesh(eyeGeo, dark)
    this.headEye = new THREE.Mesh(eyeGeo, dark)
    for (const m of [this.barrel, this.cap, this.gland, this.shaft, this.baseEye, this.headEye]) {
      m.castShadow = true
      this.group.add(m)
    }
    root.add(this.group)
  }

  update() {
    this.a.getWorldPosition(this.vA)
    this.b.getWorldPosition(this.vB)
    this.root.worldToLocal(this.vA)
    this.root.worldToLocal(this.vB)
    this.dir.copy(this.vB).sub(this.vA)
    const len = Math.max(0.2, this.dir.length())
    const r = this.r

    this.group.position.copy(this.vA)
    this.group.quaternion.setFromUnitVectors(UP, this.dir.normalize())

    // barril ocupa 60 % do vão, haste sai dele até o olhal
    this.barrel.scale.set(1, len * 0.62, 1)
    this.barrel.position.y = len * 0.31
    this.cap.position.y = len * 0.62
    this.gland.position.y = len * 0.64
    this.shaft.scale.set(1, Math.max(0.1, len * 0.5), 1)
    this.shaft.position.y = len * 0.66
    this.baseEye.position.y = 0
    this.headEye.position.y = len - r * 0.4
  }
}
