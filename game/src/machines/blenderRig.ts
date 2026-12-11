import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'
import type { TrackBelt } from './parts'
import { JOINT_TRAVEL, type ExcavatorRig } from './excavatorRig'

/**
 * Mede a caçamba do arquivo: onde ela morde, onde fica a pá e qual volume ela
 * carrega. Antes esses números eram os da caçamba feita em código — e no modelo
 * desenhado à mão eles caíam fora da pá (a terra sumia 1 m à frente dela).
 *
 * Tudo sai no frame do pivô (posição 0,0,0 da caçamba), e "para baixo" é o que
 * era baixo no mundo na pose salva no arquivo — é assim que o modelo enfrenta
 * o chão quando o braço está encostado nele.
 */
function measureBucket(bucket: THREE.Object3D) {
  const inv = new THREE.Matrix4().copy(bucket.matrixWorld).invert()
  const box = new THREE.Box3()
  const pts: THREE.Vector3[] = []
  const v = new THREE.Vector3()
  let tris = 0
  bucket.traverse((o) => {
    const m = o as THREE.Mesh
    if (!(m as unknown as { isMesh?: boolean }).isMesh) return
    const pos = m.geometry.getAttribute('position')
    tris += pos.count
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos as THREE.BufferAttribute, i).applyMatrix4(m.matrixWorld).applyMatrix4(inv)
      box.expandByPoint(v)
      pts.push(v.clone())
    }
  })
  if (!pts.length) return null

  const size = box.getSize(new THREE.Vector3())
  const center = box.getCenter(new THREE.Vector3())
  const down = new THREE.Vector3(0, -1, 0).transformDirection(inv).normalize()
  const up = down.clone().negate()

  // o eixo comprido da pá: é ao longo dele que os dentes se distribuem
  const axis: 'x' | 'y' | 'z' = size.x >= size.y && size.x >= size.z ? 'x' : size.y >= size.z ? 'y' : 'z'
  const lo = box.min[axis]
  const hi = box.max[axis]

  // 6 fatias ao longo da pá; em cada uma, a crista de baixo (média dos pontos
  // que estão a menos de 4 cm do mais baixo) é um ponto de mordida
  const SLICES = 6
  const bite: THREE.Vector3[] = []
  for (let s = 0; s < SLICES; s++) {
    const a = lo + ((hi - lo) * s) / SLICES
    const b = lo + ((hi - lo) * (s + 1)) / SLICES
    let low = -Infinity
    for (const p of pts) {
      if (p[axis] < a || p[axis] > b) continue
      const d = p.dot(down)
      if (d > low) low = d
    }
    if (!Number.isFinite(low)) continue
    const ridge = new THREE.Vector3()
    let n = 0
    for (const p of pts) {
      if (p[axis] < a || p[axis] > b) continue
      if (p.dot(down) < low - 0.04) continue
      ridge.add(p)
      n++
    }
    if (n) bite.push(ridge.multiplyScalar(1 / n))
  }

  // a pá morde no meio do fundo: média dos pontos de contato
  const tip = new THREE.Vector3()
  for (const p of bite) tip.add(p)
  if (bite.length) tip.multiplyScalar(1 / bite.length)

  // volume útil: a meia-caixa da pá, descontada a parede; a boca abre para cima
  // na pose do arquivo (é assim que o modelo foi salvo)
  const r = size.clone().multiplyScalar(0.42)
  const reach = Math.abs(size.x * up.x) + Math.abs(size.y * up.y) + Math.abs(size.z * up.z)
  const o = center.clone().addScaledVector(up, reach * 0.42)

  return {
    bite,
    tip,
    pocket: { c: center.clone(), r, n: up.clone(), o },
    tris,
  }
}

/**
 * Escavadeira montada no Blender (`blender/escavadeira.py`).
 *
 * Diferente do Tripo — uma malha soldada que eu tinha de partir na marra — este
 * arquivo já vem em PEÇAS, cada uma com o pivô na junta:
 *
 *     chassi ─ casa ─ lanca ─ braco ─ cacamba
 *
 * O jogo só precisa achar esses quatro nós pelo nome e girar. Todo o resto
 * (medidas de esteira, comprimento de lança e braço, ângulos de repouso) é lido
 * do próprio arquivo, então mexer no modelo no Blender não quebra o jogo.
 *
 * Nomes esperados (os demais são livres):
 *   chassi, casa, lanca, braco, cacamba  -> nós vazios (pivôs)
 *   esteira_esq, esteira_dir             -> opcional: só para medir a esteira
 *
 * A esteira que rola é desenhada aqui: o jogo sempre rolou sapata por sapata
 * com a `trackBelt`, então é ela que entra, no lugar da malha parada do arquivo.
 */
/** decodificador do Draco: o arquivo comprimido precisa dele para abrir */
let dracoLoader: DRACOLoader | null = null
function getDraco(): DRACOLoader | null {
  // sem DOM (teste em Node) não há como buscar o decodificador
  if (typeof document === 'undefined') return null
  if (!dracoLoader) {
    dracoLoader = new DRACOLoader()
    dracoLoader.setDecoderPath(new URL('draco/', document.baseURI).href)
  }
  return dracoLoader
}

export async function loadBlenderRig(url: string, data?: ArrayBuffer): Promise<ExcavatorRig | null> {
  let gltf: { scene: THREE.Group }
  try {
    const loader = new GLTFLoader()
    // exportar com "Compression → Draco" deixa o arquivo várias vezes menor;
    // o jogo abre os dois jeitos (comprimido ou não)
    const draco = getDraco()
    if (draco) loader.setDRACOLoader(draco)
    gltf = data ? await loader.parseAsync(data, '') : await loader.loadAsync(url)
  } catch {
    return null
  }

  const root = gltf.scene
  root.updateMatrixWorld(true)

  // diagnóstico do arquivo: tamanho de malha é o que decide se ele sobe fácil
  {
    let tris = 0
    let meshes = 0
    root.traverse((o) => {
      const m = o as THREE.Mesh
      if (!(m as unknown as { isMesh?: boolean }).isMesh) return
      meshes++
      const g = m.geometry
      tris += (g.getIndex()?.count ?? g.getAttribute('position').count) / 3
    })
    console.info(`[blender-rig] ${meshes} malhas, ${Math.round(tris).toLocaleString('pt-BR')} triângulos`)
  }
  const get = (name: string) => root.getObjectByName(name)

  const chassi = get('chassi') as THREE.Group | undefined
  const casa = get('casa') as THREE.Group | undefined
  const lanca = get('lanca') as THREE.Group | undefined
  const braco = get('braco') as THREE.Group | undefined
  const cacamba = get('cacamba') as THREE.Object3D | undefined
  if (!chassi || !casa || !lanca || !braco) {
    console.warn('[blender-rig] faltam os pivôs chassi/casa/lanca/braco no GLB')
    return null
  }

  // material: o jogo é todo Lambert flat; o PBR do Blender deixa a máquina
  // escura demais no sol da tarde. A TEXTURA que ele pintar no Blender vem
  // junto: o arquivo traz a imagem embutida, então ela é mantida — antes o mapa
  // era jogado fora e a peça pintada aparecia lisa, de uma cor só.
  let mapa: THREE.Texture | null = null
  root.traverse((o) => {
    const m = o as THREE.Mesh
    if (!(m as unknown as { isMesh?: boolean }).isMesh) return
    m.castShadow = true
    m.receiveShadow = false
    const one = (mat: THREE.Material): THREE.Material => {
      const src = mat as THREE.MeshStandardMaterial
      if (!(src as unknown as { isMeshStandardMaterial?: boolean }).isMeshStandardMaterial) return mat
      const map = src.map ?? null
      if (map) {
        map.colorSpace = THREE.SRGBColorSpace
        map.anisotropy = 4
        map.needsUpdate = true
        mapa = map
      }
      const out = new THREE.MeshLambertMaterial({
        // no glTF a cor base é fator × textura: mantendo o fator, se a imagem
        // não carregar a peça ainda sai na cor certa em vez de branca
        color: src.color ? src.color.clone() : new THREE.Color('#c8c8c8'),
        map,
        transparent: (src.opacity ?? 1) < 1,
        opacity: src.opacity ?? 1,
        // A malha de IA é uma casca aberta: as bordas de cada peça são
        // recortadas por triângulo inteiro, então sobra beirada serrilhada.
        // Descartando a face de trás (padrão), essas beiradas viram buraco
        // preto e a máquina parece papel amassado. Com os dois lados, a
        // costura aparece como chapa dobrada e some no desenho.
        side: THREE.DoubleSide,
      })
      return out
    }
    m.material = Array.isArray(m.material) ? m.material.map(one) : one(m.material)
  })
  if (mapa) console.info('[blender-rig] modelo com textura: a imagem do arquivo é usada')


  // medidas do trem de rodagem, tiradas do próprio modelo
  let trackLen = 4.9
  let trackHalfW = 1.24
  let trackY = 0.46
  const meta = chassi.userData as { trackLen?: number; trackHalfW?: number; trackY?: number }
  if (typeof meta.trackLen === 'number' && typeof meta.trackHalfW === 'number') {
    // medida declarada pelo próprio arquivo (nos `extras` do nó chassi)
    trackLen = meta.trackLen
    trackHalfW = meta.trackHalfW
    trackY = meta.trackY ?? trackY
  } else {
    // modelo sem nós de esteira (por exemplo o cortado de uma malha só):
    // o chassi é o próprio trem de rodagem, então mede pelas malhas DELE
    // (setFromObject(chassi) pegaria a casa e o braço, que são filhos)
    const box = new THREE.Box3()
    const tmpBox = new THREE.Box3()
    for (const filho of chassi.children) {
      const m = filho as THREE.Mesh
      if (!(m as unknown as { isMesh?: boolean }).isMesh) continue
      box.union(tmpBox.setFromObject(m))
    }
    if (!box.isEmpty()) {
      const size = box.getSize(new THREE.Vector3())
      trackLen = Math.max(1.5, size.z)
      trackHalfW = Math.max(0.5, size.x / 2)
      trackY = size.y / 2
    }
  }
  // esteiras: se o arquivo trouxe as duas malhas de esteira, ELAS rolam em
  // volta do próprio circuito. Sem esse nó o modelo já traz a esteira
  // desenhada e não entra nada do jogo no lugar.
  const belts: TrackBelt[] = []
  for (const name of ['esteira_esq', 'esteira_dir']) {
    const b = get(name)
    if (!b) continue
    const box = new THREE.Box3().setFromObject(b)
    if (!box.isEmpty()) {
      trackLen = Math.max(1.5, box.max.z - box.min.z)
      trackHalfW = (Math.abs(box.min.x) + Math.abs(box.max.x)) / 2
      trackY = (box.min.y + box.max.y) / 2
    }
    const info = (b.userData?.belt ?? {}) as { r?: number; halfZ?: number }
    let mesh: THREE.Mesh | null = null
    b.traverse((o) => {
      const m = o as THREE.Mesh
      if ((m as unknown as { isMesh?: boolean }).isMesh && !mesh) mesh = m
    })
    if (mesh && typeof info.r === 'number' && typeof info.halfZ === 'number') {
      belts.push(new MeshBelt(mesh, info.r, info.halfZ))
    }
  }
  if (belts.length) console.info('[blender-rig] esteiras do arquivo rolam no circuito')

  // sentido da caçamba: o arquivo marca para onde a boca olha
  const bocaMarca = (cacamba?.userData as { boca?: { z?: number } } | undefined)?.boca
  const bucketFlip = typeof bocaMarca?.z === 'number' ? bocaMarca.z < 0 : undefined

  // boca do escapamento: o arquivo marca a posição no nó `escapamento`
  let smoke: THREE.Vector3 | undefined
  const esc = get('escapamento')
  const boca = (esc?.userData as { fumaca?: { x: number; y: number; z: number } } | undefined)?.fumaca
  if (boca) {
    chassi.updateMatrixWorld(true)
    smoke = casa.worldToLocal(new THREE.Vector3(boca.x, boca.y, boca.z))
  }

  // juntas e ângulos de repouso vêm do arquivo
  const boomRest = lanca.rotation.x
  const stickRest = braco.rotation.x
  const stickPos = braco.position.clone()
  const stickTip = cacamba ? cacamba.position.clone() : new THREE.Vector3(0, 0, 3.05)
  const boomLen = Math.max(1, stickPos.length())
  const stickLen = Math.max(1, stickTip.length())

  // onde a caçamba do arquivo morde e carrega (medido da malha dela)
  const bucketInfo = cacamba ? measureBucket(cacamba) : null
  if (bucketInfo) {
    console.info(
      `[blender-rig] caçamba: ${bucketInfo.bite.length} pontos de mordida, ` +
        `pá em (${bucketInfo.tip.toArray().map((n) => n.toFixed(2)).join(', ')})`,
    )
  }

  // hidráulica: a camisa fica na peça de cima, a haste na de baixo.
  // Modelo que já traz os cilindros modelados (marcador `cilindros_proprios`)
  // não recebe os do jogo — senão aparece cilindro dobrado.
  const temCilindros = !!get('cilindros_proprios')
  const cylinders: ExcavatorRig['cylinders'] = temCilindros
    ? []
    : [
    {
      a: casa,
      pa: new THREE.Vector3(0, 0.18, 0.5),
      b: lanca,
      pb: new THREE.Vector3(0, 0.5, 1.9),
      r: 0.1,
    },
    {
      a: lanca,
      pa: new THREE.Vector3(0, 0.72, boomLen - 0.8),
      b: braco,
      pb: new THREE.Vector3(0, 0.1, stickLen * 0.45),
      r: 0.09,
    },
    {
      a: braco,
      pa: new THREE.Vector3(0, 0.12, stickLen * 0.45),
      b: cacamba ?? braco,
      pb: new THREE.Vector3(0, 0.22, 0.3),
      r: 0.08,
    },
  ]

  return {
    body: chassi,
    house: casa,
    boom: lanca,
    stick: braco,
    boomRest,
    stickRest,
    boomLen,
    stickLen,
    stickPos,
    stickTip,
    trackLen,
    trackHalfW,
    seat: new THREE.Vector3(-0.72, 1.85, 0.66),
    lamp: new THREE.Vector3(-0.9, 1.9, 1.3),
    smoke,
    bucketFlip,
    cylinders,
    bucket: cacamba,
    bite: bucketInfo?.bite,
    tip: bucketInfo?.tip,
    pocket: bucketInfo?.pocket,
    limits: JOINT_TRAVEL,
    belts: belts.length === 2 ? [belts[0], belts[1]] : undefined,
  }
}

/**
 * Esteira que veio no GLB. O arquivo traz a esteira como malha pronta (sapatas
 * e grousers modelados), então "rolar" é deslizar os vértices em volta do
 * circuito do trem de rodagem — um estádio (dois trechos retos e duas pontas
 * arredondadas). Cada vértice guarda onde ele cai no circuito e o quanto está
 * fora dele (a espessura da sapata); a cada quadro ele anda o mesmo tanto.
 *
 * Só os vértices perto do circuito andam: o que está no miolo (quadro, roletes)
 * fica parado, senão a estrutura interna deslizaria junto com a esteira.
 */
class MeshBelt implements TrackBelt {
  group = new THREE.Group()
  /** instâncias vazias: o jogo só usa estas esteiras pela origem */
  shoes = new THREE.InstancedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial(), 0)
  bars = new THREE.InstancedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial(), 0)

  private geo: THREE.BufferGeometry
  private pos: THREE.BufferAttribute
  private s0: Float32Array
  private dy: Float32Array
  private dz: Float32Array
  private anda: Uint8Array
  private perim: number
  private reta: number
  private raio: number
  private hz: number
  private fase = 0

  constructor(
    mesh: THREE.Mesh,
    raio: number,
    halfZ: number,
    private readonly limite = 0.34,
  ) {
    // a malha continua pendurada no nó do arquivo (é ela que desenha); o
    // `group` existe só para o resto do jogo tratar igual à esteira de código
    this.geo = mesh.geometry
    this.pos = this.geo.getAttribute('position') as THREE.BufferAttribute
    this.raio = Math.max(0.05, raio)
    this.hz = Math.max(this.raio + 0.02, halfZ)
    this.reta = 2 * (this.hz - this.raio)
    this.perim = 2 * this.reta + 2 * Math.PI * this.raio
    // a esteira nunca sai do envelope de repouso: a caixa de descarte é fixa
    if (!this.geo.boundingSphere) this.geo.computeBoundingSphere()
    const n = this.pos.count
    this.s0 = new Float32Array(n)
    this.dy = new Float32Array(n)
    this.dz = new Float32Array(n)
    this.anda = new Uint8Array(n)
    for (let i = 0; i < n; i++) {
      const y = this.pos.getY(i)
      const z = this.pos.getZ(i)
      const { s, py, pz } = this.maisPerto(y, z)
      this.s0[i] = s
      this.dy[i] = y - py
      this.dz[i] = z - pz
      this.anda[i] = Math.hypot(this.dy[i], this.dz[i]) < limite ? 1 : 0
    }
  }

  /** ponto do circuito na distância `s` (sentido: fundo para a frente) */
  private ponto(s: number, out: { y: number; z: number }) {
    const P = this.perim
    let q = s % P
    if (q < 0) q += P
    const L = this.reta
    const C = Math.PI * this.raio
    const h = L / 2
    if (q < L) {
      out.y = -this.raio
      out.z = -h + q
    } else if (q < L + C) {
      const a = (q - L) / this.raio
      out.y = -this.raio * Math.cos(a)
      out.z = h + this.raio * Math.sin(a)
    } else if (q < 2 * L + C) {
      out.y = this.raio
      out.z = h - (q - L - C)
    } else {
      const a = (q - 2 * L - C) / this.raio
      out.y = this.raio * Math.cos(a)
      out.z = -h - this.raio * Math.sin(a)
    }
  }

  private tmp = { y: 0, z: 0 }

  /** onde o vértice cai no circuito e qual o ponto mais próximo dele */
  private maisPerto(y: number, z: number) {
    const h = this.reta / 2
    const C = Math.PI * this.raio
    let s: number
    if (Math.abs(z) <= h) {
      s = y < 0 ? z + h : this.reta + C + (h - z)
    } else if (z > h) {
      const a = Math.atan2(z - h, -y)
      s = this.reta + (a < 0 ? a + Math.PI * 2 : a) * this.raio
    } else {
      const a = Math.atan2(-(z + h), y)
      s = 2 * this.reta + C + (a < 0 ? a + Math.PI * 2 : a) * this.raio
    }
    this.ponto(s, this.tmp)
    return { s, py: this.tmp.y, pz: this.tmp.z }
  }

  /** avança a esteira `dist` metros (positivo = máquina indo para a frente) */
  advance(dist: number) {
    if (!isFinite(dist) || dist === 0) return
    this.fase -= dist
    if (this.fase > this.perim) this.fase -= this.perim
    if (this.fase < -this.perim) this.fase += this.perim
    const arr = this.pos.array as Float32Array
    const p = this.tmp
    for (let i = 0; i < this.anda.length; i++) {
      if (!this.anda[i]) continue
      this.ponto(this.s0[i] + this.fase, p)
      arr[i * 3 + 1] = p.y + this.dy[i]
      arr[i * 3 + 2] = p.z + this.dz[i]
    }
    this.pos.needsUpdate = true
  }
}
