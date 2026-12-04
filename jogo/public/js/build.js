// Modo de construção: colocar, mover, girar e vender móveis do próprio lote.

import * as THREE from 'three';
import { CATALOG, footprint, itemCells, sellPrice } from '/shared/catalog.js';
import { LOT_BY_ID, W } from '/shared/world.js';
import { buildFurniture } from './render/furniture.js';
import { debounce, uid } from './util.js';

export class BuildMode {
  constructor(game) {
    this.game = game;
    this.active = false;
    this.placing = null;     // { type, rot, moving }
    this.selected = null;
    this.ghost = null;
    this.cell = { x: 0, z: 0 };
    this.valid = false;
    this.why = '';
    this.okMat = new THREE.MeshLambertMaterial({ color: 0x2ec27e, transparent: true, opacity: 0.6 });
    this.badMat = new THREE.MeshLambertMaterial({ color: 0xef476f, transparent: true, opacity: 0.6 });
    this.pointer = { x: 0, y: 0, has: false };
    this.push = debounce(() => this._push(), 350);
  }

  get lot() { return LOT_BY_ID[this.game.lotId]; }

  toggle() { if (this.active) this.exit(); else this.enter(); }

  enter() {
    const g = this.game;
    if (!g.started) return;
    const lot = this.lot;
    if (!lot || lot.type !== 'house') { g.ui.toast('Você só pode construir na sua casa.', '🏗️', 'bad'); return; }
    this.active = true;
    g.runner.clear();
    g.ui.openPanel('build');
    g.ui.showBuildBar(true);
    g.ui.toast('Modo construção: escolha um móvel no catálogo.', '🏗️');
  }

  exit() {
    if (!this.active) return;
    this.active = false;
    this._cancelPlacing();
    this.select(null);
    this.game.ui.showBuildBar(false);
    if (this.game.ui.panel === 'build') this.game.ui.closePanel();
    this._push();
  }

  _push() {
    const g = this.game;
    if (!g.lotId || !g.world.lotFurniture[g.lotId]) return;
    g.net.send({ t: 'lot', furniture: g.world.lotFurniture[g.lotId].map((f) => ({ type: f.type, x: f.x, z: f.z, rot: f.rot })) });
  }

  // ── Catálogo → colocação
  startPlacing(type) {
    const g = this.game, def = CATALOG[type];
    if (!def || !def.build) return;
    this.select(null);
    if (def.price > g.state.money) { g.ui.toast(`Você precisa de §${def.price} para comprar ${def.name}.`, '💸', 'bad'); g.audio.play('error'); return; }
    this.placing = { type, rot: 0, moving: null };
    this._makeGhost();
    g.audio.play('click');
  }

  startMoving(inst) {
    this.select(null);
    this.placing = { type: inst.type, rot: inst.rot, moving: inst };
    inst.group.visible = false;
    this.game.world.refreshLot(inst.lot);
    this._makeGhost();
  }

  _makeGhost() {
    if (this.ghost) this.game.stage.scene.remove(this.ghost);
    const g = buildFurniture(this.placing.type, 0);
    g.traverse((o) => { if (o.isMesh) { o.material = this.okMat; o.castShadow = false; } else if (o.isSprite) o.visible = false; });
    this.ghost = g;
    this.game.stage.scene.add(g);
    if (this.pointer.has) this.pointerMove(this.pointer.x, this.pointer.y);
  }

  _cancelPlacing() {
    if (this.placing && this.placing.moving) {
      const inst = this.placing.moving;
      inst.group.visible = true;
      if (!inst.dead) this.game.world.refreshLot(inst.lot);
    }
    if (this.ghost) { this.game.stage.scene.remove(this.ghost); this.ghost = null; }
    this.placing = null;
  }

  rotate() {
    const g = this.game;
    if (this.placing) {
      this.placing.rot = (this.placing.rot + 1) % 4;
      if (this.pointer.has) this.pointerMove(this.pointer.x, this.pointer.y);
      g.audio.play('click');
      return;
    }
    if (this.selected) {
      const inst = this.selected, rot = (inst.rot + 1) % 4;
      const c = this.canPlace(inst.type, inst.x, inst.z, rot, inst);
      if (!c.ok) { g.ui.toast(c.why, '⚠️', 'bad'); g.audio.play('error'); return; }
      this._setItem(inst, inst.x, inst.z, rot);
      g.audio.play('place');
      this.select(inst);
    }
  }

  /** Verifica se um item pode ficar nessa posição. */
  canPlace(type, x, z, rot, ignore = null) {
    const g = this.game, lot = this.lot;
    const def = CATALOG[type];
    const item = { type, x, z, rot };
    const f = footprint(item);
    const cells = itemCells(item);
    for (const [cx, cz] of cells) {
      if (cx < lot.x || cz < lot.z || cx >= lot.x + lot.w || cz >= lot.z + lot.h) return { ok: false, why: 'Fora do seu lote.' };
      if (this._keepClear().has(cx + ',' + cz)) return { ok: false, why: 'Bloqueia a entrada da casa.' };
    }
    const grid = g.world.grid;
    for (let cz = f.z; cz < f.z + f.h; cz++) for (let cx = f.x; cx < f.x + f.w; cx++) {
      if (cx + 1 < f.x + f.w && (grid.wallV[(cx + 1) + cz * W] & 1)) return { ok: false, why: 'Atravessa uma parede.' };
      if (cz + 1 < f.z + f.h && (grid.wallH[cx + (cz + 1) * W] & 1)) return { ok: false, why: 'Atravessa uma parede.' };
    }
    const mine = new Set(cells.map(([cx, cz]) => cx + ',' + cz));
    for (const inst of g.world.inLot(lot.id)) {
      if (inst === ignore || inst.dead) continue;
      if (!!inst.def.walk !== !!def.walk) continue;
      for (const [cx, cz] of itemCells(inst.item)) {
        if (mine.has(cx + ',' + cz)) return { ok: false, why: 'Espaço ocupado.' };
      }
    }
    return { ok: true, why: '' };
  }

  _keepClear() {
    if (this._kc && this._kcLot === this.lot.id) return this._kc;
    const lot = this.lot, s = lot.shell;
    const dx = s.doors[0].cells[0];
    const set = new Set();
    if (lot.face === 'S') { for (let z = s.z1; z <= s.z1 + 2; z++) set.add(dx + ',' + z); }
    else { for (let z = s.z0 - 2; z <= s.z0; z++) set.add(dx + ',' + z); }
    this._kc = set; this._kcLot = lot.id;
    return set;
  }

  pointerMove(x, y) {
    this.pointer.x = x; this.pointer.y = y; this.pointer.has = true;
    if (!this.placing || !this.ghost) return;
    const g = this.game;
    const gp = g.stage.rig.groundPoint(x, y);
    if (!gp) return;
    const pl = this.placing;
    const f = footprint({ type: pl.type, x: 0, z: 0, rot: pl.rot });
    const cx = Math.floor(gp.x - f.w / 2 + 0.5), cz = Math.floor(gp.z - f.h / 2 + 0.5);
    this.cell = { x: cx, z: cz };
    const c = this.canPlace(pl.type, cx, cz, pl.rot, pl.moving);
    this.valid = c.ok; this.why = c.why;
    const m = this.valid ? this.okMat : this.badMat;
    this.ghost.traverse((o) => { if (o.isMesh) o.material = m; });
    this.ghost.position.set(cx + f.w / 2, 0.02, cz + f.h / 2);
    this.ghost.rotation.y = pl.rot * (Math.PI / 2);
  }

  click(x, y) {
    const g = this.game;
    this.pointerMove(x, y);
    if (this.placing) { this.placeAt(this.cell.x, this.cell.z); return; }
    const hit = g.world.pick(g.stage.rig.ray(x, y));
    if (hit && !hit.loot && hit.inst.lot === this.lot.id) this.select(hit.inst, x, y);
    else this.select(null);
  }

  placeAt(x, z) {
    const g = this.game, pl = this.placing, st = g.state;
    const c = this.canPlace(pl.type, x, z, pl.rot, pl.moving);
    if (!c.ok) { g.ui.toast(c.why, '⚠️', 'bad'); g.audio.play('error'); return; }
    if (pl.moving) {
      const inst = pl.moving;
      this._setItem(inst, x, z, pl.rot);
      this._cancelPlacing();
      g.audio.play('place');
      this.select(inst);
    } else {
      const def = CATALOG[pl.type];
      if (!st.spend(def.price)) { g.ui.toast('Dinheiro insuficiente.', '💸', 'bad'); return; }
      const list = g.world.lotFurniture[this.lot.id];
      list.push({ type: pl.type, x, z, rot: pl.rot, uid: uid() });
      g.world.setLotFurniture(this.lot.id, list);
      st.stats.furnitureBought++;
      g.fx.text(g.player.x, g.player.z, '−§' + def.price, 'bad');
      g.audio.play('place');
      g.ui.toast(`${def.name} comprado!`, def.icon, 'good');
      this._cancelPlacing();
      g.ui.refreshPanel();
    }
    this._freePlayer();
    this.push();
  }

  _setItem(inst, x, z, rot) {
    const list = this.game.world.lotFurniture[this.lot.id];
    const it = list.find((f) => f.uid === inst.id);
    if (it) { it.x = x; it.z = z; it.rot = rot; }
    inst.place(x, z, rot);
    this.game.world.refreshLot(inst.lot);
    this.game.world.rebuildGrid();
    this.push();
  }

  _freePlayer() {
    const g = this.game, p = g.player;
    if (g.world.grid.blocked[Math.floor(p.x) + Math.floor(p.z) * W]) {
      const c = g.world.pf.nearestFree(p.x, p.z, 6);
      if (c) { p.x = c.x + 0.5; p.z = c.z + 0.5; }
    }
  }

  select(inst, sx = null, sy = null) {
    const g = this.game;
    if (this.placing) return;
    this.selected = inst;
    if (!inst) { g.world.clearHighlight(); g.ui.closeMenu(); return; }
    g.world.highlight(inst);
    const P = g.stage.rig.project(inst.cx, 0.5, inst.cz);
    const x = sx ?? P.x, y = sy ?? P.y;
    g.ui.openMenu(x, y, inst.def.name, 'Móvel da sua casa', [
      { icon: '🔄', label: 'Girar', small: 'R', onClick: () => this.rotate() },
      { icon: '✋', label: 'Mover', onClick: () => this.startMoving(inst) },
      { icon: '💰', label: 'Vender', small: '+§' + sellPrice(inst.type), danger: true, onClick: () => { this.selected = inst; this.sellSelected(); } },
    ]);
  }

  sellSelected() {
    const g = this.game, inst = this.selected;
    if (!this.active || !inst || inst.dead) return;
    const price = sellPrice(inst.type);
    const list = g.world.lotFurniture[this.lot.id].filter((f) => f.uid !== inst.id);
    g.world.setLotFurniture(this.lot.id, list);
    g.state.addMoney(price);
    g.fx.text(inst.cx, inst.cz, '+§' + price, 'money');
    g.audio.play('sell');
    g.ui.toast(`${inst.def.name} vendido por §${price}.`, '💰', 'gold');
    this.selected = null;
    g.world.clearHighlight();
    g.ui.closeMenu();
    this.push();
  }

  /** Chamado quando os móveis do lote mudam por outro morador. */
  onLotChanged() {
    if (this.selected && this.selected.dead) this.select(null);
    if (this.placing && this.placing.moving && this.placing.moving.dead) this._cancelPlacing();
  }

  update() { /* nada por quadro */ }
}
