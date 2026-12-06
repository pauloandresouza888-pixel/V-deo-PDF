// Avatares: catálogo, carregamento dos modelos (GLB) e preparo para uso no jogo.
//
// Os modelos vêm da biblioteca Microsoft Rocketbox (licença MIT, Copyright (c) 2020 Microsoft),
// convertidos por tools/rb-convert.mjs para jogo/public/assets/avatars/<id>.glb.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

export const AVATAR_DIR = '/assets/avatars/';
export const THUMB_DIR = AVATAR_DIR + 'thumbs/';

/** sex: 'F' | 'M'; job: true para uniformes (só NPCs); label: nome curto na galeria. */
export const AVATARS = {
  Female_Adult_01: { sex: 'F', label: 'Camisa rosa' },
  Female_Adult_02: { sex: 'F', label: 'Suéter branco' },
  Female_Adult_03: { sex: 'F', label: 'Blusa roxa' },
  Female_Adult_04: { sex: 'F', label: 'Jaqueta marrom' },
  Female_Adult_05: { sex: 'F', label: 'Casaco rosa' },
  Female_Adult_06: { sex: 'F', label: 'Lenço e túnica' },
  Female_Adult_07: { sex: 'F', label: 'Jaqueta escura' },
  Female_Adult_08: { sex: 'F', label: 'Camiseta cinza' },
  Female_Adult_09: { sex: 'F', label: 'Terno' },
  Female_Adult_11: { sex: 'F', label: 'Vestido marrom' },
  Female_Adult_12: { sex: 'F', label: 'Jaqueta preta' },
  Female_Adult_13: { sex: 'F', label: 'Blusa cinza' },
  Female_Adult_14: { sex: 'F', label: 'Blazer bege' },
  Female_Adult_15: { sex: 'F', label: 'Camisa azul' },
  Female_Adult_17: { sex: 'F', label: 'Camiseta verde' },
  Female_Party_02: { sex: 'F', label: 'Saia preta' },
  Male_Adult_01: { sex: 'M', label: 'Camiseta listrada' },
  Male_Adult_02: { sex: 'M', label: 'Suéter bege' },
  Male_Adult_03: { sex: 'M', label: 'Jaqueta cinza' },
  Male_Adult_04: { sex: 'M', label: 'Jaqueta preta' },
  Male_Adult_05: { sex: 'M', label: 'Colete' },
  Male_Adult_06: { sex: 'M', label: 'Suéter vermelho' },
  Male_Adult_07: { sex: 'M', label: 'Jaqueta escura' },
  Male_Adult_08: { sex: 'M', label: 'Camisa azul' },
  Male_Adult_09: { sex: 'M', label: 'Camiseta preta' },
  Male_Adult_10: { sex: 'M', label: 'Moletom vermelho' },
  Male_Adult_11: { sex: 'M', label: 'Camisa escura' },
  Male_Adult_12: { sex: 'M', label: 'Jaqueta jeans' },
  Male_Adult_13: { sex: 'M', label: 'Camisa cinza' },
  Male_Adult_15: { sex: 'M', label: 'Túnica branca' },
  Male_Adult_16: { sex: 'M', label: 'Camiseta azul' },
  Male_Adult_17: { sex: 'M', label: 'Moletom azul' },
  // Uniformes (não aparecem na galeria do jogador)
  Chef_Female_01: { sex: 'F', job: true, label: 'Cozinheira' },
  Business_Male_06: { sex: 'M', job: true, label: 'Camisa branca' },
  Business_Male_07: { sex: 'M', job: true, label: 'Camisa e gravata' },
  Medical_Female_02: { sex: 'F', job: true, label: 'Médica' },
  Medical_Male_02: { sex: 'M', job: true, label: 'Médico' },
  Business_Female_02: { sex: 'F', job: true, label: 'Executiva' },
  Business_Female_03: { sex: 'F', job: true, label: 'Advogada' },
  Business_Male_02: { sex: 'M', job: true, label: 'Executivo' },
  Business_Male_04: { sex: 'M', job: true, label: 'Diretor' },
  Construction_Male_01: { sex: 'M', job: true, label: 'Operário' },
  Construction_Male_05: { sex: 'M', job: true, label: 'Operário' },
  Gardener_Male_01: { sex: 'M', job: true, label: 'Jardineiro' },
  Police_Male_01: { sex: 'M', job: true, label: 'Policial' },
  Sports_Female_02: { sex: 'F', job: true, label: 'Treinadora' },
  Sports_Male_04: { sex: 'M', job: true, label: 'Treinador' },
  Wood_Male_01: { sex: 'M', job: true, label: 'Marceneiro' },
};

export const AVATAR_IDS = Object.keys(AVATARS);
/** Modelos que o jogador pode escolher. */
export const GALLERY = AVATAR_IDS.filter((id) => !AVATARS[id].job);
export const DEFAULT_AVATAR = 'Female_Adult_01';

/** Resolve o modelo de um "look" (perfis antigos, sem `avatar`, caem em um modelo fixo). */
export function avatarIdOf(look) {
  const id = look && typeof look.avatar === 'string' ? look.avatar : null;
  if (id && AVATARS[id]) return id;
  if (!id && look && typeof look === 'object' && (look.skin !== undefined || look.hair !== undefined)) {
    const females = GALLERY.filter((k) => AVATARS[k].sex === 'F');
    const n = (look.skin | 0) * 7 + (look.hair | 0) * 3 + (look.hairColor | 0) * 5 + (look.shirt | 0);
    return females[n % females.length];
  }
  return DEFAULT_AVATAR;
}

/**
 * Modelo de cada NPC (por id): uniforme da profissão quando existe, combinando gênero e idade.
 * NPCs de ilhas diferentes podem repetir o modelo sem se cruzarem.
 */
export const NPC_AVATARS = {
  // Ilha do Paraíso
  cida: 'Female_Adult_05', beto: 'Business_Male_07', manuel: 'Business_Male_06', neide: 'Female_Adult_14', helena: 'Medical_Female_02',
  rui: 'Male_Adult_08', tati: 'Sports_Female_02', lia: 'Female_Adult_03', nina: 'Female_Adult_12', caio: 'Gardener_Male_01',
  zeca: 'Male_Adult_05', lara: 'Business_Female_02', jorge: 'Male_Adult_03', lurdinha: 'Female_Adult_02', tonho: 'Construction_Male_01',
  guiomar: 'Female_Adult_09', otavio: 'Business_Male_04',
  // Litoral
  bel: 'Female_Adult_15', tiao: 'Male_Adult_07', margot: 'Female_Adult_06', celina: 'Business_Female_03', diva: 'Female_Adult_11',
  rosa: 'Chef_Female_01', pedro: 'Business_Male_02', lauro: 'Medical_Male_02', tico: 'Male_Adult_13', ze: 'Gardener_Male_01',
  cau: 'Male_Adult_04', arnaldo: 'Wood_Male_01', carmem: 'Female_Adult_05', gil: 'Business_Male_07', nando: 'Construction_Male_05',
  marta: 'Female_Adult_09',
  // Metrópole
  guto: 'Male_Adult_10', max: 'Male_Adult_12', sonia: 'Female_Adult_08', henrique: 'Business_Male_02', kenji: 'Business_Male_06',
  bruna: 'Business_Female_03', igor: 'Male_Adult_01', livia: 'Medical_Female_02', nilo: 'Gardener_Male_01', ivone: 'Female_Adult_14',
  dora: 'Female_Party_02', moura: 'Police_Male_01', valdir: 'Male_Adult_11', juca: 'Male_Adult_05', val: 'Construction_Male_01',
  andre: 'Male_Adult_06', rafa: 'Sports_Male_04',
  // Subúrbio
  neco: 'Male_Adult_09', zelia: 'Female_Adult_02', elza: 'Business_Female_02', celia: 'Female_Adult_11', tomas: 'Business_Male_02',
  anisio: 'Gardener_Male_01', ademir: 'Male_Adult_13', mel: 'Female_Adult_17', dirceu: 'Male_Adult_03', silvia: 'Female_Adult_09',
  duda: 'Sports_Female_02', neusa: 'Female_Adult_05', leo: 'Business_Male_07', biu: 'Construction_Male_05',
};

/** "Look" de um NPC acrescido do modelo. */
export function npcLook(def) {
  const id = NPC_AVATARS[def.id];
  return id ? { ...def.look, avatar: id } : def.look;
}

const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);

/**
 * Tamanho máximo das texturas por nível de detalhe, conforme a qualidade gráfica: os modelos vêm
 * com texturas de 1024² (cabelo 512²) e são reduzidas ao carregar quando o aparelho não dá conta.
 */
const DETAIL = {
  high: { body: 1024, head: 1024, alpha: 512 },
  medium: { body: 512, head: 1024, alpha: 512 },
  low: { body: 256, head: 512, alpha: 256 },
};
let detail = 'high';
export function setAvatarDetail(level) { detail = DETAIL[level] ? level : 'high'; }

let maxLoaded = 28;               // modelos guardados na memória (cada um ocupa ~15–22 MB de GPU)
const cache = new Map();          // id → { p, tpl, refs, stamp }
let stamp = 0;

/** Limita quantos modelos ficam na memória da GPU (dispositivos móveis usam menos). */
export function setAvatarBudget(n) {
  if (Number.isFinite(n) && n >= 2) { maxLoaded = Math.round(n); trim(); }
}

/** Reduz uma textura já decodificada (sem gerar arquivo novo). */
async function shrink(tex, size) {
  const img = tex.image;
  try {
    if (typeof createImageBitmap === 'function' && typeof ImageBitmap !== 'undefined' && img instanceof ImageBitmap) {
      tex.image = await createImageBitmap(img, { resizeWidth: size, resizeHeight: size, resizeQuality: 'high', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
      if (img.close) img.close();
    } else {
      const c = document.createElement('canvas');
      c.width = c.height = size;
      c.getContext('2d').drawImage(img, 0, 0, size, size);
      tex.image = c;
    }
    tex.needsUpdate = true;
  } catch (e) { /* mantém a textura original */ }
}

/** Esfera generosa (em espaço do modelo) que cobre qualquer pose; usada no recorte por câmera. */
const MODEL_SPHERE = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 2.0);
const _m = new THREE.Matrix4();

async function prepare(gltf, id) {
  const scene = gltf.scene;
  scene.updateMatrixWorld(true);
  const rest = new Map();
  const spheres = new Map();        // nome do material → esfera no espaço local da malha
  const box = new THREE.Box3();
  const sizes = DETAIL[detail];
  const pending = [];
  scene.traverse((o) => {
    if (o.isBone) {
      const wq = new THREE.Quaternion(), wp = new THREE.Vector3();
      o.getWorldQuaternion(wq); o.getWorldPosition(wp);
      rest.set(o.name, { q: o.quaternion.clone(), p: o.position.clone(), wq, wqi: wq.clone().invert(), wp, ws: o.getWorldScale(new THREE.Vector3()).x, down: null });
    }
    if (o.isSkinnedMesh) {
      const m = o.material;
      o.castShadow = true; o.receiveShadow = true;
      const hair = m.alphaTest > 0 || m.transparent;       // cabelo, sobrancelhas e cílios
      if (hair) { m.transparent = false; m.alphaTest = 0.24; m.depthWrite = true; m.side = THREE.DoubleSide; }
      m.envMapIntensity = 0.85;
      const max = sizes[hair ? 'alpha' : /head/i.test(m.name) ? 'head' : 'body'];
      for (const k of ['map', 'normalMap']) {
        const t = m[k];
        if (t && t.image && Math.max(t.image.width || 0, t.image.height || 0) > max) pending.push(shrink(t, max));
      }
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      box.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld));
      const s = MODEL_SPHERE.clone();
      s.center.applyMatrix4(_m.copy(o.matrixWorld).invert());
      s.radius /= o.matrixWorld.getMaxScaleOnAxis();
      spheres.set(m.name, s);
    }
  });
  await Promise.all(pending);
  // Referência "osso pendurado" (braço e coxa): rotação que leva a direção de repouso para baixo.
  // Antebraço e panturrilha não precisam: giram em torno do cotovelo/joelho, no referencial do osso pai.
  const limb = (a, b) => {
    const r = rest.get(a), c = rest.get(b);
    if (r && c) r.down = new THREE.Quaternion().setFromUnitVectors(c.wp.clone().sub(r.wp).normalize(), new THREE.Vector3(0, -1, 0));
  };
  for (const s of ['L', 'R']) { limb(`Bip01_${s}_UpperArm`, `Bip01_${s}_Forearm`); limb(`Bip01_${s}_Thigh`, `Bip01_${s}_Calf`); }
  const hip = rest.get('Bip01_L_Thigh') ? rest.get('Bip01_L_Thigh').wp.y : 0.92;
  const neck = rest.get('Bip01_Neck'), sh = rest.get('Bip01_L_UpperArm');
  return { id, scene, rest, spheres, hip, neckY: neck ? neck.wp.y : 1.45, shoulder: sh ? sh.wp.x : 0.17, height: box.max.y, minY: box.min.y };
}

function disposeTemplate(tpl) {
  tpl.scene.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    o.geometry.dispose();
    const m = o.material;
    for (const k of ['map', 'normalMap']) if (m[k]) m[k].dispose();
    m.dispose();
  });
}

/** Joga fora os modelos sem uso mais antigos quando há mais do que o limite na memória. */
function trim() {
  let over = cache.size - maxLoaded;
  if (over <= 0) return;
  const free = [...cache.entries()].filter(([, e]) => e.tpl && e.refs === 0).sort((a, b) => a[1].stamp - b[1].stamp);
  for (const [id, e] of free) {
    if (over-- <= 0) break;
    disposeTemplate(e.tpl);
    cache.delete(id);
  }
}

/** Carrega (uma vez) o modelo de um avatar. Resolve com o modelo pronto para clonar. */
export function avatarModel(id) {
  let e = cache.get(id);
  if (!e) {
    e = { p: null, tpl: null, refs: 0, stamp: 0 };
    e.p = loader.loadAsync(AVATAR_DIR + id + '.glb').then(async (gltf) => { e.tpl = await prepare(gltf, id); return e.tpl; })
      .catch((err) => { cache.delete(id); throw err; });
    cache.set(id, e);
  }
  e.stamp = ++stamp;
  return e.p;
}

/** Um personagem passou a usar o modelo (enquanto estiver em cena, ele não é descartado). */
export function retainAvatar(id) { const e = cache.get(id); if (e) e.refs++; }

/** Um personagem deixou de usar o modelo. */
export function releaseAvatar(id) { const e = cache.get(id); if (e && e.refs > 0) { e.refs--; trim(); } }

/** Carrega vários modelos, avisando o progresso (0..1). */
export async function preloadAvatars(ids, onProgress) {
  const list = [...new Set(ids)].filter((id) => AVATARS[id]);
  let done = 0;
  await Promise.all(list.map((id) => avatarModel(id).then(() => { done++; if (onProgress) onProgress(done / list.length); }, () => { done++; if (onProgress) onProgress(done / list.length); })));
  trim();
}
