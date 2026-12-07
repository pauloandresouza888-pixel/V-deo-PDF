// Personagens do jogo: o jogador local, os outros jogadores e os NPCs.

import * as THREE from 'three';
import { Avatar } from './render/character.js';
import { npcLook } from './render/avatars.js';
import { angleLerp, angleDiff } from './util.js';
import { heightAt, isFree, K } from '/shared/world.js';

const _box = new THREE.Box3();
const _p = new THREE.Vector3();
/** Distância máxima (m) até a qual os vizinhos aparecem; além disso o modelo nem é carregado. */
let npcRange = 135;
/** Reduz o alcance em dispositivos com memória da GPU limitada (menos modelos carregados ao mesmo tempo). */
export function setNpcRange(r) { if (Number.isFinite(r) && r >= 20) npcRange = Math.round(r); }

// Faixas de velocidade e pose de movimento — andar, trote, pisada firme e corrida dão variedade
// ao movimento base (idle/walk/run). O jogador caminha por padrão e corre ao segurar Shift.
// O mundo é ampliado K×, então as velocidades também escalam para manter o ritmo proporcional.
const WALK_SPEED = 2.6 * K, JOG_SPEED = 3.4 * K, STRIDE_SPEED = 4.2 * K, RUN_SPEED = 5.2 * K;
/** Pose de movimento conforme a velocidade real. */
function movePose(speed) {
  if (speed >= RUN_SPEED - 0.15) return 'run';
  if (speed >= STRIDE_SPEED - 0.15) return 'stride';
  if (speed >= JOG_SPEED - 0.15) return 'jog';
  return 'walk';
}

export class Actor {
  constructor(game, look, name, { gem = true } = {}) {
    this.game = game;
    this.name = name;
    this.look = look;
    this.avatar = new Avatar(look, { gem });
    this.root = this.avatar.root;
    this.x = 0; this.z = 0; this.yaw = 0; this.targetYaw = 0;
    this.pose = 'idle';
    this.emote = null; this.emoteUntil = 0;
    this.gone = false; this.visible = true;
    this.isLocal = false; this.isNpc = false;
    this.tag = null; this.bubble = null; this.tagY = 2.2;
    game.stage.scene.add(this.root);
  }

  setPose(p) { this.pose = p; }

  /** Pose temporária (acenar, dançar…). */
  playEmote(pose, dur = 3) {
    this.emote = pose;
    this.emoteUntil = performance.now() + dur * 1000;
  }

  get currentPose() {
    return (this.emote && performance.now() < this.emoteUntil) ? this.emote : this.pose;
  }

  syncVisual(dt) {
    // acompanha o relevo (areia inclinada, água rasa) com um pouco de suavização
    const gy = heightAt(this.x, this.z);
    this.groundY = this.groundY == null ? gy : this.groundY + (gy - this.groundY) * Math.min(1, dt * 12);
    this.root.position.set(this.x, this.groundY, this.z);
    this.root.rotation.y = this.yaw;
    // velocidade real (para a passada acompanhar o deslocamento)
    const vx = (this.x - (this._px ?? this.x)) / Math.max(dt, 1e-3), vz = (this.z - (this._pz ?? this.z)) / Math.max(dt, 1e-3);
    this._px = this.x; this._pz = this.z;
    this.avatar.update(dt, this.currentPose, Math.min(7, Math.hypot(vx, vz)));
  }

  setLook(look) {
    this.look = look;
    this.avatar.setLook(look);
  }

  remove() {
    this.gone = true;
    this.game.stage.scene.remove(this.root);
    this.avatar.dispose();
  }
}

export class LocalPlayer extends Actor {
  constructor(game, look, name) {
    super(game, look, name);
    this.isLocal = true;
    this.path = [];
    this.pi = 0;
    this.run = false;         // segurar Shift: correr
    this.speed = WALK_SPEED;
    this.moving = false;
    this.arrived = true;
    this.goal = null;
    this.stepT = 0;
    this.riding = false;      // na bicicleta: anda mais rápido
  }

  /** Alterna correr (Shift no desktop). No celular, sem corrida — usa o trote. */
  setRun(on) {
    this.run = !!on && !this.riding;
    if (!this.riding) this.speed = this.run ? RUN_SPEED : WALK_SPEED;
  }

  setRiding(on) {
    this.riding = !!on;
    this.speed = this.riding ? 7.2 * K : (this.run ? RUN_SPEED : WALK_SPEED);
    if (this.riding && this.pose === 'idle') this.pose = 'rideStop';
  }

  /** Segue uma lista de pontos; ao chegar, assume a pose final. */
  follow(points, goal) {
    this.path = points;
    this.pi = 0;
    this.goal = goal || null;
    this.arrived = false;
    this.moving = true;
    if (!points.length) this._arrive();
  }

  stop() {
    this.path = [];
    this.arrived = true;
    this.moving = false;
    this.goal = null;
    if (this.pose === 'walk' || this.pose === 'run' || this.pose === 'ride') this.pose = this.riding ? 'rideStop' : 'idle';
  }

  /** Movimento direto em espaço-mundo (dx, dz já no mundo, não necessariamente normalizados).
   *  Usado pelo WASD relativo à câmera. Cancela qualquer caminho de click-to-move. */
  moveDir(dx, dz, dt) {
    if (this.riding) { this.pose = 'ride'; this.moving = true; return; }   // bicicleta: movimento por caminho
    const d = Math.hypot(dx, dz);
    if (d < 0.01) {
      if (this.moving || this.pose === 'walk' || this.pose === 'run') { this.moving = false; this.arrived = true; this.pose = 'idle'; }
      return;
    }
    const sp = (this.run ? RUN_SPEED : WALK_SPEED) * dt;
    const ux = dx / d, uz = dz / d;
    const nx = this.x + ux * sp, nz = this.z + uz * sp;
    const g = this.game.world.grid;
    let bx = nx, bz = nz;
    if (g) {
      const cx = Math.floor(this.x), cz = Math.floor(this.z);
      const ex = Math.floor(nx), ez = Math.floor(nz);
      // Paredes: a aresta cruzada entre as células bloqueia o movimento (bit 1).
      // Porta (bit 2) deixa passar.
      let okX = true, okZ = true;
      if (ex !== cx) {                       // cruza aresta vertical (movimento em X)
        const wall = nx > this.x ? g.wallV[ex + ez * g.w] : g.wallV[cx + cz * g.w];
        okX = !(wall & 1);
      }
      if (ez !== cz) {                       // cruza aresta horizontal (movimento em Z)
        const wall = nz > this.z ? g.wallH[cx + ez * g.w] : g.wallH[cx + cz * g.w];
        okZ = !(wall & 1);
      }
      // Célula destino bloqueada (móvel/terreno) ou parede no caminho → desliza (apenas X ou apenas Z)
      if (!isFree(g, ex, ez) || !okX || !okZ) {
        const onX = okX && isFree(g, ex, cz);
        const onZ = okZ && isFree(g, cx, ez);
        if (onX && onZ) { bx = nx; bz = this.z; }                 // desliza na lateral
        else if (onX) { bx = nx; }
        else if (onZ) { bz = nz; }
        else { this.moving = false; this.arrived = true; this.pose = 'idle'; return; }  // travado
      }
    }
    this.x = bx; this.z = bz;
    this.targetYaw = Math.atan2(dx, dz);
    this.pose = movePose(this.run ? RUN_SPEED : WALK_SPEED);
    this.moving = true; this.arrived = false; this.path = [];
    this.stepT += dt;
    if (this.stepT > 0.34) { this.stepT = 0; this.game.audio.play('step'); }
  }

  _arrive() {
    this.arrived = true;
    this.moving = false;
    this.path = [];
    const g = this.goal;
    if (g) {
      if (g.yaw != null) this.targetYaw = g.yaw;
      this.pose = g.pose || 'idle';
    }
    if (this.riding && this.pose === 'idle') this.pose = 'rideStop';
    this.goal = null;
  }

  update(dt) {
    if (this.path.length) {
      let remaining = this.speed * dt;
      while (remaining > 0 && this.path.length) {
        const tgt = this.path[this.pi];
        const dx = tgt.x - this.x, dz = tgt.z - this.z;
        const d = Math.hypot(dx, dz);
        if (d <= remaining) {
          this.x = tgt.x; this.z = tgt.z;
          remaining -= d;
          this.pi++;
          if (this.pi >= this.path.length) { this._arrive(); break; }
        } else {
          this.x += (dx / d) * remaining;
          this.z += (dz / d) * remaining;
          this.targetYaw = Math.atan2(dx, dz);
          remaining = 0;
        }
      }
      if (this.moving) {
        this.pose = this.riding ? 'ride' : movePose(this.speed);   // andar/trote/pisada/corrida conforme a velocidade
        this.stepT += dt;
        if (this.stepT > 0.34) { this.stepT = 0; if (!this.riding) this.game.audio.play('step'); }
        if (this.riding && this.game.state) this.game.state.stats.bikeDist = (this.game.state.stats.bikeDist || 0) + this.speed * dt;
      }
    }
    this.yaw = angleLerp(this.yaw, this.targetYaw, 1 - Math.exp(-dt * 12));
    this.syncVisual(dt);
  }
}

export class RemoteActor extends Actor {
  constructor(game, look, name, isNpc) {
    super(game, look, name, { gem: !isNpc, lazy: isNpc });     // vizinhos só carregam o modelo quando chegam perto
    this.isNpc = isNpc;
    this.tx = 0; this.tz = 0;
  }

  snap(x, z, yaw) {
    this.x = this.tx = x; this.z = this.tz = z;
    this.yaw = this.targetYaw = yaw || 0;
    this.groundY = heightAt(x, z);
    this.root.position.set(x, this.groundY, z);
    this.root.rotation.y = this.yaw;
  }

  net(x, z, yaw, pose, visible) {
    if (Math.hypot(x - this.x, z - this.z) > 8 * K) this.snap(x, z, yaw);
    this.tx = x; this.tz = z;
    if (Number.isFinite(yaw)) this.targetYaw = yaw;
    if (pose) this.pose = pose;
    if (visible !== undefined) this.visible = !!visible;
  }

  update(dt) {
    const k = 1 - Math.exp(-dt * 11);
    this.x += (this.tx - this.x) * k;
    this.z += (this.tz - this.z) * k;
    this.yaw = angleLerp(this.yaw, this.targetYaw, k);
    this.root.visible = this.visible;
    if (this.visible) {
      this._away = 0;
      if (!this.avatar.loaded && !this.avatar.loading) this.avatar.load();
      this.syncVisual(dt);
    } else if (this.avatar.loaded) {
      // fora de vista por um tempo: devolve o modelo para a memória
      this._away = (this._away || 0) + dt;
      if (this._away > 10) this.avatar.unload();
    }
  }
}

export class Actors {
  constructor(game) {
    this.game = game;
    this.players = new Map();
    this.npcs = new Map();
  }

  addPlayer(uid, name, look, lot, x, z, yaw) {
    this.removePlayer(uid);
    const a = new RemoteActor(this.game, look || {}, name || 'Morador', false);
    a.uid = uid; a.lot = lot;
    a.snap(x, z, yaw);
    this.players.set(uid, a);
    this.game.overlay.attach(a, 'remote', '');
    return a;
  }

  removePlayer(uid) {
    const a = this.players.get(uid);
    if (!a) return;
    this.game.overlay.detach(a);
    a.remove();
    this.players.delete(uid);
  }

  getPlayer(uid) { return this.players.get(uid) || null; }

  addNpc(def) {
    if (this.npcs.has(def.id)) return this.npcs.get(def.id);
    const a = new RemoteActor(this.game, npcLook(def), def.name, true);
    a.id = def.id; a.role = def.role; a.def = def;
    a.snap(67.5, 38.5, 0);
    a.visible = false;
    this.npcs.set(def.id, a);
    this.game.overlay.attach(a, 'npc', def.role);
    return a;
  }

  setNpc(id, x, z, yaw, pose, visible) {
    const a = this.npcs.get(id);
    if (!a) return;
    const p = this.game.player;
    // npcRange está em unidades do mundo ampliado K×
    const near = !p || Math.hypot(x - p.x, z - p.z) < npcRange * K;
    a.net(x, z, yaw, pose, visible && near);
  }

  *all() {
    const p = this.game.player;
    if (p && !p.gone) yield p;
    for (const a of this.players.values()) yield a;
    for (const a of this.npcs.values()) if (a.visible) yield a;
  }

  /** Há alguém (menos "except") a menos de r de (x,z)? */
  near(x, z, r, except = null) {
    for (const a of this.all()) {
      if (a === except || a.gone || a.root.visible === false) continue;
      if (Math.hypot(a.x - x, a.z - z) < r * K) return true;
    }
    return false;
  }

  /** Personagem mais próximo de (x,z) que passa no filtro. */
  nearest(x, z, filter = null, maxDist = Infinity) {
    let best = null, bd = maxDist;
    for (const a of this.all()) {
      if (a.isLocal || a.gone || a.root.visible === false) continue;
      if (filter && !filter(a)) continue;
      const d = Math.hypot(a.x - x, a.z - z);
      if (d < bd) { bd = d; best = a; }
    }
    return best;
  }

  /** Personagem atingido pelo raio. */
  pick(ray) {
    let best = null, bd = Infinity;
    for (const a of this.all()) {
      if (a.gone || a.root.visible === false) continue;
      _box.min.set(a.x - 0.42, 0, a.z - 0.42);
      _box.max.set(a.x + 0.42, 2.05, a.z + 0.42);
      const hit = ray.intersectBox(_box, _p);
      if (!hit) continue;
      const d = hit.distanceTo(ray.origin);
      if (d < bd) { bd = d; best = a; }
    }
    return best ? { actor: best, dist: bd } : null;
  }

  update(dt) {
    for (const a of this.players.values()) a.update(dt);
    for (const a of this.npcs.values()) a.update(dt);
    this._gaze();
  }

  /** Cada personagem vira a cabeça para a pessoa mais próxima (dá vida às conversas e às calçadas). */
  _gaze() {
    const list = this._list || (this._list = []);
    list.length = 0;
    for (const a of this.all()) list.push(a);
    for (const a of list) { a._gNear = null; a._gD = 6.5; }
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      for (let k = i + 1; k < list.length; k++) {
        const b = list[k], d = Math.hypot(a.x - b.x, a.z - b.z);
        if (d < a._gD) { a._gD = d; a._gNear = b; }
        if (d < b._gD) { b._gD = d; b._gNear = a; }
      }
    }
    for (const a of list) a.avatar.lookYaw = a._gNear ? angleDiff(a.yaw, Math.atan2(a._gNear.x - a.x, a._gNear.z - a.z)) : 0;
  }
}
