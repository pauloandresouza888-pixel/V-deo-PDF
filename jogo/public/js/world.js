// Visão do mundo no cliente: móveis, grade de navegação, seleção e destaque.

import * as THREE from 'three';
import { CATALOG, itemCenter, worldSlots, footprint } from '/shared/catalog.js';
import { buildGrid, publicFurniture, LOTS, LOT_BY_ID, heightAt, islandAt, K } from '/shared/world.js';
import { SEA_LEVEL } from './render/ground.js';
import { PathFinder } from '/shared/path.js';
import { uid, isMobile } from './util.js';
import { buildFurniture, buildOutline, buildLootBox, blanketColor } from './render/furniture.js';
import { disposeGroup, mergeWorld } from './render/geo.js';
import { buildGround } from './render/ground.js';
import { Buildings } from './render/buildings.js';

export class FurnitureInstance {
  constructor(item, lot, lotIndex, isPublic) {
    this.item = item;
    this.type = item.type;
    this.def = CATALOG[item.type];
    this.lot = lot;
    this.public = isPublic;
    this.id = item.uid || (lot + '#' + uid());
    this.x = item.x; this.z = item.z; this.rot = item.rot;
    const c = itemCenter(item);
    this.cx = c.x; this.cz = c.z;
    this.variant = Math.abs(item.x + item.z * 3 + lotIndex) % 8;
    this.group = buildFurniture(item.type, this.variant);
    this.group.scale.setScalar(K);   // o mundo foi ampliado 4x: os móveis acompanham
    this.baseY = baseY(item, isPublic);
    this.group.position.set(c.x, this.baseY, c.z);
    this.group.rotation.y = item.rot * (Math.PI / 2);
    this.slots = worldSlots(item);
    this.box = new THREE.Box3();
    this.dead = false;
    this.tvOn = false;
  }

  /** Regrava posição/rotação (ao mover ou girar no modo construção). */
  place(x, z, rot) {
    this.x = x; this.z = z; this.rot = rot;
    const c = itemCenter(this.item = { ...this.item, x, z, rot });
    this.cx = c.x; this.cz = c.z;
    this.group.position.set(c.x, this.baseY, c.z);
    this.group.rotation.y = rot * (Math.PI / 2);
    this.slots = worldSlots(this.item);
    this.refreshBox();
  }

  refreshBox() {
    this.group.updateMatrixWorld(true);
    this.box.setFromObject(this.group);
  }

  footprint() { return footprint(this.item); }
}

const _p = new THREE.Vector3();
/** Ilha de um item público (pela posição, para lotes sintéticos como 'litoral-ruas'). */
function islandAtPublic(item) {
  const d = islandAt(item.x, item.z);
  return d ? d.id : null;
}
/** Altura da base do objeto: barcos flutuam no mar; o resto acompanha o relevo (a casa é plana). */
function baseY(item, isPublic) {
  if (item.type === 'boat') return SEA_LEVEL + 0.1;
  if (item.type === 'ferry') return SEA_LEVEL + 0.22;
  return isPublic ? heightAt(itemCenter(item).x, itemCenter(item).z) : 0;
}

export class WorldView {
  constructor(stage) {
    this.stage = stage;
    this.group = new THREE.Group();
    stage.scene.add(this.group);
    this.group.add(buildGround(stage, isMobile()));
    this.lotFurniture = {};
    this.items = [];
    this.byLot = {};
    this.grid = null;
    this.pf = new PathFinder(null);
    this.outline = buildOutline();
    stage.scene.add(this.outline);
    this.highlighted = null;
    this.loot = null;
    this.lootBox = null;
    this.buildings = null;
    this.focus = null;          // posição do jogador (para esconder telhados)
    this.lotMeshes = {};     // malhas fundidas por lote (os grupos de cada móvel ficam só como referência)
    this.furnitureMaster = {};  // mobília definida por lote (no celular: montada por streaming, não tudo de uma vez)
  }

  /**
   * (Re)monta as malhas visíveis de um lote: os móveis do lote compartilham poucas malhas
   * (uma por tipo de material), o que reduz bastante o número de draw calls.
   */
  refreshLot(lotId) {
    const old = this.lotMeshes[lotId];
    if (old) { this.group.remove(old); disposeGroup(old); }
    const mg = new THREE.Group();
    const meshes = [];
    for (const inst of this.byLot[lotId] || []) {
      if (inst.dead || !inst.group.visible) continue;
      inst.group.updateMatrixWorld(true);
      for (const o of inst.group.children) {
        if (o.isMesh) {
          const m = new THREE.Mesh(o.geometry, o.material);
          m.matrixAutoUpdate = false;
          m.matrixWorld.copy(o.matrixWorld);
          m.castShadow = o.castShadow; m.receiveShadow = o.receiveShadow; m.renderOrder = o.renderOrder;
          meshes.push(m);
        } else if (o.isSprite) {
          const sp = new THREE.Sprite(o.material);
          sp.position.setFromMatrixPosition(o.matrixWorld);
          sp.scale.copy(o.scale);
          sp.renderOrder = o.renderOrder;
          mg.add(sp);
        }
      }
    }
    for (const m of mergeWorld(meshes)) mg.add(m);
    this.lotMeshes[lotId] = mg;
    this.group.add(mg);
  }

  /** Posições das lâmpadas dos postes (usadas pelas luzes reais à noite). */
  lampSpots() {
    const v = new THREE.Vector3(), out = [];
    for (const inst of this.items) {
      if (inst.type !== 'streetLamp') continue;
      inst.group.updateMatrixWorld(true);
      v.set(0.5, 3.05, 0).applyMatrix4(inst.group.matrixWorld);
      out.push({ x: v.x, y: v.y, z: v.z, d: 0 });
    }
    return out;
  }

  /**
   * Monta o mundo. Com `islandId`, monta só a mobília e os prédios dessa ilha (perfil móvel:
   * as outras ilhas não são construídas, economizando memória da GPU).
   */
  build(lotFurniture, islandId = null) {
    this.island = islandId;
    this.furnitureMaster = { ...lotFurniture };
    this.buildings = new Buildings(buildGrid(null), islandId);
    this.group.add(this.buildings.group);
    const pub = publicFurniture();
    LOTS.forEach((lot, i) => {
      if (islandId && lot.island !== islandId) return;
      for (const f of pub) {
        if (f.lot === lot.id) this._add(f, lot.id, i, true);
      }
    });
    // Mobiliário de rua e de píer (lotes sintéticos, como 'litoral-ruas'): não pertencem a um lote do mapa
    const extra = new Set();
    for (const f of pub) {
      if (LOT_BY_ID[f.lot]) continue;
      if (islandId && !islandAtPublic(f)) continue;
      this._add(f, f.lot, -1, true);
      extra.add(f.lot);
    }
    for (const lot of LOTS) {
      if (islandId && lot.island !== islandId) continue;
      if (lot.type === 'house' && lotFurniture[lot.id]) {
        if (islandId) {
          // Celular: não monta a mobília de todas as casas de uma vez (1.2M de triângulos).
          // A mobília é montada por streaming (só a do entorno do jogador).
        } else {
          this.setLotFurniture(lot.id, lotFurniture[lot.id], false);
        }
      }
    }
    for (const lot of LOTS) {
      if (islandId && lot.island !== islandId) continue;
      this.refreshLot(lot.id);
    }
    for (const id of extra) this.refreshLot(id);
    this.rebuildGrid();
  }

  /** Reconstrói o mundo para outra ilha (troca de ilha no celular): descarta o que havia e rebuilda. */
  rebuildIsland(islandId, lotFurniture) {
    if (this.buildings) { this.group.remove(this.buildings.group); disposeGroup(this.buildings.group); }
    this.buildings = null;
    for (const inst of this.items) {
      inst.dead = true;
      this.group.remove(inst.group);
      disposeGroup(inst.group);
    }
    this.items = [];
    this.byLot = {};
    this.lotMeshes = {};
    this.build(lotFurniture || this.lotFurniture, islandId);
  }

  _add(item, lotId, lotIndex, isPublic) {
    const inst = new FurnitureInstance({ ...item }, lotId, lotIndex, isPublic);
    this.group.add(inst.group);
    inst.group.traverse((o) => { if (o.isMesh || o.isSprite) o.visible = false; });   // quem desenha é a malha do lote
    inst.refreshBox();
    this.items.push(inst);
    (this.byLot[lotId] || (this.byLot[lotId] = [])).push(inst);
    return inst;
  }

  _removeLot(lotId) {
    const list = this.byLot[lotId] || [];
    for (const inst of list) {
      inst.dead = true;
      this.group.remove(inst.group);
      disposeGroup(inst.group);
    }
    const old = this.lotMeshes[lotId];
    if (old) { this.group.remove(old); disposeGroup(old); delete this.lotMeshes[lotId]; }
    this.items = this.items.filter((i) => i.lot !== lotId);
    this.byLot[lotId] = [];
  }

  /** Define a mobília de um lote sem montar as malhas (usado no streaming móvel). */
  defineFurniture(lotId, list) {
    this.furnitureMaster[lotId] = (list || []).map((f) => ({ type: f.type, x: f.x, z: f.z, rot: f.rot, uid: f.uid || uid() }));
  }

  /**
   * Streaming de mobília (celular): monta a mobília das casas próximas ao jogador e
   * descarta a das casas distantes, para não carregar 1.2M de triângulos de uma vez.
   */
  streamFurniture(px, pz, buildR = 90, disposeR = 160) {
    let changed = false;
    for (const lot of LOTS) {
      if (lot.type !== 'house') continue;
      if (this.island && lot.island !== this.island) continue;
      const list = this.furnitureMaster[lot.id];
      if (!list || !list.length) continue;
      const cx = lot.x + lot.w / 2, cz = lot.z + lot.h / 2;
      const d = Math.hypot(cx - px, cz - pz);
      const has = (this.byLot[lot.id] || []).length > 0;
      if (!has && d < buildR) { this.setLotFurniture(lot.id, list, false); changed = true; }
      else if (has && d > disposeR) { this._removeLot(lot.id); changed = true; }
    }
    if (changed) this.rebuildGrid();
  }

  /** Troca os móveis de uma casa (lote). */
  setLotFurniture(lotId, list, rebuild = true) {
    const lotIndex = LOTS.findIndex((l) => l.id === lotId);
    this._removeLot(lotId);
    this.lotFurniture[lotId] = list.map((f) => ({ type: f.type, x: f.x, z: f.z, rot: f.rot, uid: f.uid || uid() }));
    for (const f of this.lotFurniture[lotId]) {
      if (!CATALOG[f.type]) continue;
      this._add(f, lotId, lotIndex, false);
    }
    this.refreshLot(lotId);
    if (rebuild) this.rebuildGrid();
  }

  rebuildGrid() {
    this.grid = buildGrid(this.lotFurniture);
    this.pf.setGrid(this.grid);
  }

  inLot(lotId) { return this.byLot[lotId] || []; }

  /** Cor da manta da cama (o personagem dorme coberto com a mesma cor). */
  blanketOf(inst) {
    if (inst && inst.type === 'hospitalBed') return 0x8ecae6;
    return blanketColor(inst && inst.variant != null ? inst.variant : 0);
  }

  /** Primeiro item do tipo pedido no lote (ou em qualquer lugar). */
  findType(type, lotId = null) {
    const list = lotId ? this.inLot(lotId) : this.items;
    return list.find((i) => i.type === type && !i.dead) || null;
  }

  nearestOfTypes(types, x, z, lotId = null, maxDist = Infinity) {
    let best = null, bd = maxDist;
    for (const inst of this.items) {
      if (inst.dead || !types.includes(inst.type)) continue;
      if (lotId && inst.lot !== lotId) continue;
      const d = Math.hypot(inst.cx - x, inst.cz - z);
      if (d < bd) { bd = d; best = inst; }
    }
    return best;
  }

  /** Móvel atingido pelo raio (o mais próximo da câmera). */
  pick(ray) {
    let best = null, bd = Infinity;
    for (const inst of this.items) {
      if (inst.dead) continue;
      const hit = ray.intersectBox(inst.box, _p);
      if (!hit) continue;
      const d = hit.distanceTo(ray.origin);
      if (d < bd) { bd = d; best = inst; }
    }
    if (this.lootBox && !best) {
      const hit = ray.intersectBox(this.lootBox, _p);
      if (hit) return { loot: true, dist: hit.distanceTo(ray.origin) };
    }
    return best ? { inst: best, dist: bd } : null;
  }

  highlight(inst) {
    if (this.highlighted === inst) return;
    this.highlighted = inst;
    if (!inst) { this.outline.visible = false; return; }
    const b = inst.box;
    const sx = b.max.x - b.min.x, sy = b.max.y - b.min.y, sz = b.max.z - b.min.z;
    this.outline.position.set((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2);
    this.outline.scale.set(sx + 0.08, sy + 0.08, sz + 0.08);
    this.outline.visible = true;
  }

  highlightBox(box, color = 0x2ec27e) {
    this.highlighted = null;
    const sx = box.max.x - box.min.x, sy = box.max.y - box.min.y, sz = box.max.z - box.min.z;
    this.outline.position.set((box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2, (box.min.z + box.max.z) / 2);
    this.outline.scale.set(sx, sy, sz);
    this.outline.material.color.setHex(color);
    this.outline.visible = true;
  }

  clearHighlight() {
    this.highlighted = null;
    this.outline.visible = false;
    this.outline.material.color.setHex(0x2ec27e);
  }

  // ── TV
  toggleTV(lotId) {
    const tv = this.findType('tv', lotId);
    if (!tv) return false;
    return this.setTV(tv, !tv.tvOn);
  }
  setTV(tv, on) {
    tv.tvOn = on;
    const m = tv.group.userData.screenMat;
    if (m) {
      if (m.emissiveMap) {
        // Tela com imagem: acesa mostra o programa, apagada fica escura
        m.emissive.setHex(on ? 0xffffff : 0x000000);
        m.emissiveIntensity = on ? 1.0 : 0;
        m.color.setHex(on ? 0xffffff : 0x101418);
      } else {
        m.emissive.setHex(on ? 0x66b3ff : 0x000000);
        m.emissiveIntensity = on ? 0.9 : 0;
        m.color.setHex(on ? 0x2a4a6a : 0x101418);
      }
    }
    return on;
  }
  anyTVOn(lotId) {
    return this.inLot(lotId).some((i) => i.type === 'tv' && i.tvOn);
  }

  // ── Caixa-surpresa
  setLoot(loot) {
    this.clearLoot();
    if (!loot) return;
    this.loot = loot;
    const g = buildLootBox();
    this.lootY = heightAt(loot.x, loot.z);
    g.position.set(loot.x, this.lootY, loot.z);
    this.group.add(g);
    this.lootBox = new THREE.Box3(new THREE.Vector3(loot.x - 0.45, 0, loot.z - 0.45), new THREE.Vector3(loot.x + 0.45, 0.9, loot.z + 0.45));
    this.lootMesh = g;
  }
  clearLoot() {
    if (this.lootMesh) { this.group.remove(this.lootMesh); this.lootMesh = null; }
    this.loot = null; this.lootBox = null;
  }

  update(dt, camYaw, time) {
    if (this.buildings) this.buildings.update(camYaw, dt, this.stage.camera.position, this.focus);
    if (this.lootMesh) {
      this.lootMesh.rotation.y = time * 1.5;
      this.lootMesh.position.y = (this.lootY || 0) + 0.12 + Math.sin(time * 3) * 0.08;
    }
  }
}
