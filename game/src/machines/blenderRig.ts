import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { TrackBelt } from './parts'
import { heavyBelt } from './escavadeiraModelada'
import type { ExcavatorRig } from './excavatorRig'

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
export async function loadBlenderRig(url: string): Promise<ExcavatorRig | null> {
  let gltf: { scene: THREE.Group }
  try {
    gltf = await new GLTFLoader().loadAsync(url)
  } catch {
    return null
  }

  const root = gltf.scene
  root.updateMatrixWorld(true)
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
  // escura demais no sol da tarde
  root.traverse((o) => {
    const m = o as THREE.Mesh
    if (!(m as unknown as { isMesh?: boolean }).isMesh) return
    m.castShadow = true
    m.receiveShadow = false
    const src = m.material as THREE.MeshStandardMaterial
    if (src && (src as unknown as { isMeshStandardMaterial?: boolean }).isMeshStandardMaterial) {
      m.material = new THREE.MeshLambertMaterial({
        color: src.color ? src.color.clone() : new THREE.Color('#c8c8c8'),
      })
    }
  })

  // a caçamba do arquivo sai de cena: o jogo usa a dele, com boca e fundo de
  // verdade, porque é ela que segura a terra e encosta no terreno
  if (cacamba) cacamba.visible = false

  // medidas do trem de rodagem, tiradas do próprio modelo
  let trackLen = 4.9
  let trackHalfW = 1.24
  let trackY = 0.46
  const gizmos: THREE.Object3D[] = []
  for (const name of ['esteira_esq', 'esteira_dir']) {
    const b = get(name)
    if (!b) continue
    const box = new THREE.Box3().setFromObject(b)
    if (!box.isEmpty()) {
      trackLen = Math.max(1.5, box.max.z - box.min.z)
      trackHalfW = (Math.abs(box.min.x) + Math.abs(box.max.x)) / 2
      trackY = (box.min.y + box.max.y) / 2
    }
    b.visible = false
    gizmos.push(b)
  }

  // esteiras que rolam, no lugar das paradas
  const beltMat = new THREE.MeshLambertMaterial({ color: 0x24272b, flatShading: true })
  const grouserMat = new THREE.MeshLambertMaterial({ color: 0x3d434a, flatShading: true })
  const beltRadius = Math.max(0.3, Math.min(0.55, trackLen * 0.085))
  const belts: TrackBelt[] = []
  for (const side of [-1, 1]) {
    // a esteira detalhada (sapata com talões, elos e pino), a mesma do modelo vivo
    const belt = heavyBelt(trackLen, 0.68, beltRadius, beltMat, grouserMat)
    belt.group.position.set(side * trackHalfW, trackY, 0)
    belt.group.userData.noOutline = true
    chassi.add(belt.group)
    belts.push(belt)
  }

  // juntas e ângulos de repouso vêm do arquivo
  const boomRest = lanca.rotation.x
  const stickRest = braco.rotation.x
  const stickPos = braco.position.clone()
  const stickTip = cacamba ? cacamba.position.clone() : new THREE.Vector3(0, 0, 3.05)
  const boomLen = Math.max(1, stickPos.length())
  const stickLen = Math.max(1, stickTip.length())

  // hidráulica: a camisa fica na peça de cima, a haste na de baixo
  const cylinders: ExcavatorRig['cylinders'] = [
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
    cylinders,
    belts: [belts[0], belts[1]],
  }
}
