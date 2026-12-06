// Utilidades gerais

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const rand = (a, b) => a + Math.random() * (b - a);
export const randInt = (a, b) => Math.floor(rand(a, b + 1));
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const TAU = Math.PI * 2;

export const WEEKDAYS = ['Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado', 'Domingo'];
export const WEEKDAYS_SHORT = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

export function fmtMoney(n) {
  return '§ ' + Math.round(n).toLocaleString('pt-BR');
}

export function fmtClock(gameMin) {
  const m = ((Math.floor(gameMin) % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60), mm = m % 60;
  return String(h).padStart(2, '0') + ':' + String(mm).padStart(2, '0');
}

/** Diferença angular mais curta de a para b. */
export function angleDiff(a, b) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}
export const angleLerp = (a, b, t) => a + angleDiff(a, b) * t;

/** Cria um elemento HTML. */
export function el(tag, cls, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  return e;
}

/** Escapa texto para uso seguro em HTML. */
export function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export class Emitter {
  constructor() { this._h = {}; }
  on(type, fn) {
    (this._h[type] || (this._h[type] = [])).push(fn);
    return this;
  }
  off(type, fn) {
    const a = this._h[type];
    if (a) this._h[type] = a.filter((f) => f !== fn);
  }
  emit(type, ...args) {
    const a = this._h[type];
    if (a) for (const fn of a.slice()) fn(...args);
  }
}

export function debounce(fn, ms) {
  let t = null;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Armazenamento local seguro (funciona em modo privado). */
export const store = {
  get(k, d = null) {
    try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; }
  },
  set(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sem armazenamento */ }
  },
  del(k) {
    try { localStorage.removeItem(k); } catch { /* ok */ }
  },
};

/** Dispositivo móvel (toque) com tela pequena: perfil de memória reduzido (?mobile=1 força). */
export function isMobile() {
  try {
    if (typeof location !== 'undefined' && new URLSearchParams(location.search).has('mobile')) return true;
    return typeof matchMedia === 'function'
      && matchMedia('(pointer: coarse)').matches
      && Math.min(screen.width, screen.height) < 900;
  } catch (e) { return false; }
}

export function uid() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}
