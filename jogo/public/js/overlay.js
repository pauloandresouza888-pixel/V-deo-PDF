// Camada HTML sobre o mundo 3D: nomes, balões de fala e partículas (emojis, textos).

import { el, clamp } from './util.js';
import { K } from '/shared/world.js';

const P = {};

export class Overlay {
  constructor(game) {
    this.game = game;
    this.root = document.getElementById('labels');
    this.tags = new Map();
    this.fxs = [];
  }

  attach(actor, cls = '', sub = '') {
    if (actor.tag) this.detach(actor);
    const tag = el('div', 'tag ' + cls);
    const mood = el('span', 'mood');
    const nm = el('span', 'nm');
    const sm = el('small');
    tag.append(mood, nm, sm);
    this.root.appendChild(tag);
    actor.tag = tag;
    actor.tagMood = mood; actor.tagName = nm; actor.tagSub = sm;
    actor.tagY = (actor.isNpc ? 2.0 : 2.6) * K;
    this.tags.set(actor, tag);
    this.setName(actor, actor.name, sub);
  }

  setName(actor, name, sub = '') {
    if (!actor.tag) return;
    actor.tagName.textContent = name;
    actor.tagSub.textContent = sub;
    actor.tagSub.style.display = sub ? '' : 'none';
  }

  detach(actor) {
    if (actor.tag) actor.tag.remove();
    if (actor.bubble) actor.bubble.el.remove();
    actor.tag = null; actor.bubble = null;
    this.tags.delete(actor);
  }

  /** Balão de fala sobre o personagem. */
  say(actor, text, cls = '') {
    if (!actor.tag) return;
    if (actor.bubble) actor.bubble.el.remove();
    const b = el('div', 'bubble ' + cls);
    b.textContent = text;
    this.root.appendChild(b);
    actor.bubble = { el: b, until: performance.now() + clamp(2.2 + text.length * 0.055, 2.6, 7) * 1000 };
  }

  emoji(x, z, e, { y = 2.2, dur = 1.7, dx = 0, dz = 0, rise = 0.7 } = {}) {
    this._fx(el('div', 'fx', e), x + dx, z + dz, y * K, dur, rise * K);
  }

  text(x, z, s, cls = '') {
    this._fx(el('div', 'fx-text ' + cls, s), x, z, 2.4 * K, 1.9, 0.9 * K);
  }

  hearts(x, z, n = 3) {
    for (let i = 0; i < n; i++) {
      this.emoji(x, z, ['❤️', '💖', '💕'][i % 3], { dx: (Math.random() - 0.5) * 1.2, dz: (Math.random() - 0.5) * 0.8, y: 2.0 + Math.random() * 0.4, dur: 1.6 + Math.random() * 0.8 });
    }
  }

  confetti(x, z) {
    const e = ['🎉', '✨', '⭐', '🎊', '💫'];
    for (let i = 0; i < 10; i++) {
      this.emoji(x, z, e[i % e.length], { dx: (Math.random() - 0.5) * 2.4, dz: (Math.random() - 0.5) * 1.6, y: 1.5 + Math.random() * 1.2, dur: 1.4 + Math.random() * 0.9, rise: 1.1 });
    }
  }

  _fx(node, x, z, y, dur, rise) {
    this.root.appendChild(node);
    this.fxs.push({ el: node, x, z, y, t: 0, dur, rise });
  }

  update(dt) {
    const rig = this.game.stage.rig;
    const now = performance.now();
    for (const [actor, tag] of this.tags) {
      const b = actor.bubble;
      if (b && now > b.until) { b.el.remove(); actor.bubble = null; }
      const hidden = actor.gone || actor.root.visible === false;
      if (hidden) { tag.style.display = 'none'; if (b) b.el.style.display = 'none'; continue; }
      // a etiqueta acompanha a altura de quem a carrega (e o cristal, no caso do jogador)
      if (actor.avatar) actor.tagY = ((actor.avatar.ready ? actor.avatar.height : 1.8) + (actor.isNpc ? 0.26 : 0.84)) * K;
      rig.project(actor.x, actor.tagY, actor.z, P);
      if (P.behind) { tag.style.display = 'none'; if (b) b.el.style.display = 'none'; continue; }
      tag.style.display = '';
      const tr = `translate(${P.x.toFixed(1)}px,${P.y.toFixed(1)}px) translate(-50%,-100%)`;
      tag.style.transform = tr;
      if (actor.bubble) {
        actor.bubble.el.style.display = '';
        actor.bubble.el.style.transform = `translate(${P.x.toFixed(1)}px,${(P.y - 26).toFixed(1)}px) translate(-50%,-100%)`;
      }
    }
    for (let i = this.fxs.length - 1; i >= 0; i--) {
      const f = this.fxs[i];
      f.t += dt;
      const k = f.t / f.dur;
      if (k >= 1) { f.el.remove(); this.fxs.splice(i, 1); continue; }
      f.y += f.rise * dt;
      rig.project(f.x, f.y, f.z, P);
      if (P.behind) { f.el.style.opacity = 0; continue; }
      f.el.style.transform = `translate(${P.x.toFixed(1)}px,${P.y.toFixed(1)}px) translate(-50%,-50%) scale(${(0.7 + Math.min(1, k * 4) * 0.3).toFixed(2)})`;
      f.el.style.opacity = k < 0.65 ? 1 : ((1 - k) / 0.35).toFixed(2);
    }
  }
}
