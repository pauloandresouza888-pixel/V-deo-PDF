// Entrada: mouse, toque e teclado.

export class Input {
  constructor(game) {
    this.game = game;
    this.keys = new Set();
    this.pointers = new Map();
    this.mode = null;          // null | 'pan' | 'rotate' | 'pinch'
    this.grab = null;
    this.pinch = null;
    this.mouse = { x: 0, y: 0, inside: false };
    this.hoverT = 0;

    const cv = game.stage.canvas;
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    cv.addEventListener('pointerdown', (e) => this._down(e));
    window.addEventListener('pointermove', (e) => this._move(e));
    window.addEventListener('pointerup', (e) => this._up(e));
    window.addEventListener('pointercancel', (e) => this._up(e, true));
    cv.addEventListener('wheel', (e) => this._wheel(e), { passive: false });
    cv.addEventListener('pointerleave', () => { this.mouse.inside = false; this.game.hover(null, 0, 0); });
    window.addEventListener('keydown', (e) => this._key(e));
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.key.toLowerCase());
      if (e.key === 'Shift' && this.game.player) this.game.player.setRun(false);
    });
    window.addEventListener('blur', () => { this.keys.clear(); this.pointers.clear(); this.mode = null; if (this.game.player) this.game.player.setRun(false); });
  }

  _down(e) {
    if (!this.game.started) return;
    this.game.audio.init();
    this.game.ui.closeMenu();
    try { e.target.setPointerCapture(e.pointerId); } catch { /* ok */ }
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, button: e.button, type: e.pointerType, moved: false, t: performance.now() });
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      this.mode = 'pinch';
      this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), ang: Math.atan2(b.y - a.y, b.x - a.x), dist: this.game.stage.rig.goalDist, yaw: this.game.stage.rig.goalYaw };
      a.moved = b.moved = true;
    }
  }

  _move(e) {
    if (e.pointerType === 'mouse') { this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.inside = true; }
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    const rig = this.game.stage.rig;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (!p.moved && Math.hypot(p.x - p.sx, p.y - p.sy) > 7) p.moved = true;
    if (this.pointers.size >= 2 && this.mode === 'pinch') {
      const [a, b] = [...this.pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y), ang = Math.atan2(b.y - a.y, b.x - a.x);
      if (this.pinch.d > 10) rig.goalDist = Math.max(7, Math.min(78, this.pinch.dist * (this.pinch.d / d)));
      let da = ang - this.pinch.ang;
      if (da > Math.PI) da -= Math.PI * 2; else if (da < -Math.PI) da += Math.PI * 2;
      rig.goalYaw = this.pinch.yaw - da;
      return;
    }
    if (!p.moved) return;
    // Câmera INZOI: no toque, arrastar com um dedo ORBITA a câmera ao redor do
    // personagem; com mouse, botão direito orbita e o esquerdo faz pan (vista).
    if (!this.mode) this.mode = (p.type === 'touch' || p.button === 2) ? 'rotate' : 'pan';
    if (this.mode === 'rotate') {
      rig.rotate(-dx * 0.006, dy * 0.004);
    } else if (this.mode === 'pan') {
      if (!this.grab) this.grab = rig.groundPoint(p.sx, p.sy);
      const g = rig.groundPoint(p.x, p.y);
      if (this.grab && g) {
        rig.follow = null;
        rig.target.x += this.grab.x - g.x;
        rig.target.z += this.grab.z - g.z;
      }
    }
  }

  _up(e, cancelled = false) {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    this.pointers.delete(e.pointerId);
    const wasMode = this.mode;
    if (this.pointers.size === 0) { this.mode = null; this.grab = null; this.pinch = null; }
    if (cancelled || p.moved) return;
    const quick = performance.now() - p.t < 700;
    if (!quick) return;
    if (p.button === 0) this.game.click(e.clientX, e.clientY);
    else if (p.button === 2) this.game.rightClick();
    void wasMode;
  }

  _wheel(e) {
    e.preventDefault();
    if (!this.game.started) return;
    const rig = this.game.stage.rig;
    rig.zoom(Math.exp(Math.max(-120, Math.min(120, e.deltaY)) * 0.0016));
  }

  _key(e) {
    const tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
      if (e.key === 'Escape') e.target.blur();
      return;
    }
    if (!this.game.started) return;
    const k = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
    this.keys.add(k);
    if (e.repeat) return;
    const g = this.game;
    switch (k) {
      case ' ': g.centerCamera(); break;
      case 'b': g.build.toggle(); break;
      case 'p': g.ui.openPanel('profile'); break;
      case 'c': case 'enter': g.ui.focusChat(); break;
      case 'escape': g.escape(); break;
      case 'r': g.build.rotate(); break;
      case 'delete': case 'backspace': g.build.sellSelected(); break;
      case 'm': g.ui.openPanel('online'); break;
      case 't': g.ui.openPanel('map'); break;
      case 'x': g.toggleBike(); break;
      case 'h': g.ui.showHelp(); break;
      case 'shift': if (g.player) g.player.setRun(true); break;   // correr
      default: break;
    }
  }

  update(dt) {
    const g = this.game;
    if (!g.started) return;
    const rig = g.stage.rig, k = this.keys;
    // Movimento do personagem com WASD, relativo à câmera (Inzoi: câmera orbita livre)
    const fwd = ((k.has('w') || k.has('arrowup')) ? 1 : 0) - ((k.has('s') || k.has('arrowdown')) ? 1 : 0);
    const str = ((k.has('d') || k.has('arrowright')) ? 1 : 0) - ((k.has('a') || k.has('arrowleft')) ? 1 : 0);
    if (fwd || str) {
      // "Frente" no mundo = direção para onde a câmera olha (oposto ao offset da câmera)
      const fdx = -Math.sin(rig.yaw), fdz = -Math.cos(rig.yaw);
      // "Direita" = lateral da câmera
      const rdx = Math.cos(rig.yaw), rdz = -Math.sin(rig.yaw);
      const mdx = fdx * fwd + rdx * str;
      const mdz = fdz * fwd + rdz * str;
      const p = rig.follow;
      if (p && p.moveDir) p.moveDir(mdx, mdz, dt);
    }
    if (k.has('q')) rig.rotate(1.7 * dt, 0);
    if (k.has('e')) rig.rotate(-1.7 * dt, 0);
    if (k.has('=') || k.has('+')) rig.zoom(1 - 1.3 * dt);
    if (k.has('-') || k.has('_')) rig.zoom(1 + 1.3 * dt);

    // Destaque ao passar o mouse
    this.hoverT -= dt;
    if (this.hoverT <= 0 && this.mouse.inside && !this.mode) {
      this.hoverT = 0.07;
      g.hover(this.mouse.x, this.mouse.y);
    }
  }
}
