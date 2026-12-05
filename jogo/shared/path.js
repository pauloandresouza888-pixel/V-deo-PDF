// Busca de caminho A* na grade do mundo (com paredes nas arestas).
// Módulo puro — usado pelo servidor (NPCs) e pelo cliente (jogador).

import { isFree, canStep } from './world.js';

const SQRT2 = Math.SQRT2;
const DIRS = [
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  [1, 1, SQRT2], [1, -1, SQRT2], [-1, 1, SQRT2], [-1, -1, SQRT2],
];

function edgeOpen(g, x, z, dx, dz) {
  if (dx === 1) return !(g.wallV[(x + 1) + z * g.w] & 1);
  if (dx === -1) return !(g.wallV[x + z * g.w] & 1);
  if (dz === 1) return !(g.wallH[x + (z + 1) * g.w] & 1);
  return !(g.wallH[x + z * g.w] & 1);
}

/** Linha reta livre entre dois pontos (com uma margem lateral para o corpo)? */
export function lineClear(g, x0, z0, x1, z1) {
  const dx = x1 - x0, dz = z1 - z0;
  const len = Math.hypot(dx, dz);
  if (len < 1e-6) return true;
  const steps = Math.ceil(len / 0.12);
  const px = (-dz / len) * 0.3, pz = (dx / len) * 0.3;
  let cx = Math.floor(x0), cz = Math.floor(z0);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const x = x0 + dx * t, z = z0 + dz * t;
    const nx = Math.floor(x), nz = Math.floor(z);
    if (!isFree(g, nx, nz)) return false;
    if (!isFree(g, Math.floor(x + px), Math.floor(z + pz))) return false;
    if (!isFree(g, Math.floor(x - px), Math.floor(z - pz))) return false;
    if (nx !== cx || nz !== cz) {
      const ddx = nx - cx, ddz = nz - cz;
      if (ddx !== 0 && ddz !== 0) {
        if (!canStep(g, cx, cz, ddx, 0) || !canStep(g, cx, cz, 0, ddz)) return false;
        if (!canStep(g, nx, cz, 0, ddz) || !canStep(g, cx, nz, ddx, 0)) return false;
      } else if (i > 1 && !canStep(g, cx, cz, ddx, ddz)) {
        return false;
      } else if (i === 1 && !edgeOpen(g, cx, cz, ddx, ddz)) {
        return false;
      }
      cx = nx; cz = nz;
    }
  }
  return true;
}

/** Trecho em linha reta que não cruza paredes (ignora móveis). */
export function segmentOpen(g, x0, z0, x1, z1) {
  const w = g.w;
  const dx = x1 - x0, dz = z1 - z0;
  const len = Math.hypot(dx, dz);
  const steps = Math.max(1, Math.ceil(len / 0.1));
  const openX = (x, z, d) => (d === 0 ? true : d === 1 ? !(g.wallV[x + 1 + z * w] & 1) : !(g.wallV[x + z * w] & 1));
  const openZ = (x, z, d) => (d === 0 ? true : d === 1 ? !(g.wallH[x + (z + 1) * w] & 1) : !(g.wallH[x + z * w] & 1));
  let cx = Math.floor(x0), cz = Math.floor(z0);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const nx = Math.floor(x0 + dx * t), nz = Math.floor(z0 + dz * t);
    if (nx === cx && nz === cz) continue;
    const ddx = nx - cx, ddz = nz - cz;
    if (!openX(cx, cz, ddx) || !openZ(cx, cz, ddz) || !openZ(nx, cz, ddz) || !openX(cx, nz, ddx)) return false;
    cx = nx; cz = nz;
  }
  return true;
}

export class PathFinder {
  constructor(g) {
    this.g = null;
    this.n = 0;
    this.heap = [];
    if (g) this.setGrid(g);
  }

  setGrid(g) {
    this.g = g;
    const n = g.w * g.h;
    this.n = n;
    this.gScore = new Float32Array(n);
    this.parent = new Int32Array(n);
    this.stamp = new Uint32Array(n);
    this.closed = new Uint32Array(n);
    this.cur = 0;
    this.heap = [];
  }

  _push(i, f) {
    const h = this.heap;
    h.push(i, f);
    let c = h.length / 2 - 1;
    while (c > 0) {
      const p = (c - 1) >> 1;
      if (h[p * 2 + 1] <= h[c * 2 + 1]) break;
      const ti = h[p * 2], tf = h[p * 2 + 1];
      h[p * 2] = h[c * 2]; h[p * 2 + 1] = h[c * 2 + 1];
      h[c * 2] = ti; h[c * 2 + 1] = tf;
      c = p;
    }
  }

  _pop() {
    const h = this.heap;
    const top = h[0];
    const lf = h.pop(), li = h.pop();
    const n = h.length / 2;
    if (n > 0) {
      h[0] = li; h[1] = lf;
      let p = 0;
      for (;;) {
        const l = p * 2 + 1, r = l + 1;
        let m = p;
        if (l < n && h[l * 2 + 1] < h[m * 2 + 1]) m = l;
        if (r < n && h[r * 2 + 1] < h[m * 2 + 1]) m = r;
        if (m === p) break;
        const ti = h[p * 2], tf = h[p * 2 + 1];
        h[p * 2] = h[m * 2]; h[p * 2 + 1] = h[m * 2 + 1];
        h[m * 2] = ti; h[m * 2 + 1] = tf;
        p = m;
      }
    }
    return top;
  }

  /**
   * Caminho de (sx,sz) até a célula (tx,tz). Retorna lista de pontos {x,z} (centros das células),
   * sem o ponto inicial, ou null se não há caminho.
   */
  find(sx, sz, tx, tz) {
    const g = this.g, w = g.w;
    if (sx < 0 || sz < 0 || tx < 0 || tz < 0 || sx >= w || sz >= g.h || tx >= w || tz >= g.h) return null;
    const si = sx + sz * w, ti = tx + tz * w;
    if (si === ti) return [];
    if (!isFree(g, tx, tz)) return null;
    const stamp = ++this.cur;
    this.heap.length = 0;
    const startBlocked = !isFree(g, sx, sz);
    this.gScore[si] = 0; this.parent[si] = -1; this.stamp[si] = stamp;
    this._push(si, 0);
    const txx = tx, tzz = tz;
    let guard = 0;
    while (this.heap.length) {
      const u = this._pop();
      if (u === ti) {
        const out = [];
        let c = ti;
        while (c !== si) {
          out.push({ x: (c % w) + 0.5, z: Math.floor(c / w) + 0.5 });
          c = this.parent[c];
        }
        out.reverse();
        return out;
      }
      if (this.closed[u] === stamp) continue;
      this.closed[u] = stamp;
      if (++guard > this.n) break;          // cada célula fecha no máximo uma vez
      const ux = u % w, uz = (u / w) | 0;
      const gu = this.gScore[u];
      for (let d = 0; d < 8; d++) {
        const dx = DIRS[d][0], dz = DIRS[d][1];
        const nx = ux + dx, nz = uz + dz;
        if (!isFree(g, nx, nz)) continue;
        const ni = nx + nz * w;
        if (this.closed[ni] === stamp) continue;
        let ok;
        if (d < 4) {
          ok = (u === si && startBlocked) ? edgeOpen(g, ux, uz, dx, dz) : canStep(g, ux, uz, dx, dz);
        } else {
          ok = canStep(g, ux, uz, dx, 0) && canStep(g, ux, uz, 0, dz)
            && canStep(g, nx, uz, 0, dz) && canStep(g, ux, nz, dx, 0);
          if (u === si && startBlocked) {
            ok = edgeOpen(g, ux, uz, dx, 0) && edgeOpen(g, ux, uz, 0, dz)
              && canStep(g, nx, uz, 0, dz) && canStep(g, ux, nz, dx, 0);
          }
        }
        if (!ok) continue;
        const ng = gu + DIRS[d][2];
        if (this.stamp[ni] !== stamp || ng < this.gScore[ni]) {
          this.gScore[ni] = ng; this.parent[ni] = u; this.stamp[ni] = stamp;
          const ax = Math.abs(nx - txx), az = Math.abs(nz - tzz);
          const hcost = (ax + az) + (SQRT2 - 2) * Math.min(ax, az);
          this._push(ni, ng + hcost);
        }
      }
    }
    return null;
  }

  /**
   * Caminho até uma posição exata (tx,tz). Se a célula alvo estiver ocupada, vai até a célula
   * vizinha mais próxima e depois segue em linha reta até o ponto.
   * Retorna { points, slot } ou null.
   */
  pathTo(sx, sz, tx, tz) {
    const g = this.g;
    const cx = Math.floor(tx), cz = Math.floor(tz);
    if (cx < 0 || cz < 0 || cx >= g.w || cz >= g.h) return null;
    let points = null;
    if (isFree(g, cx, cz)) points = this.find(sx, sz, cx, cz);
    if (!points) {
      // O ponto cai sobre um móvel (ou em célula isolada): procura a célula livre mais próxima
      // que seja alcançável e de onde o trecho final em linha reta não atravesse paredes.
      const cand = [];
      for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
        if (!dx && !dz) continue;
        const x = cx + dx, z = cz + dz;
        if (!isFree(g, x, z)) continue;
        const d = Math.hypot(x + 0.5 - tx, z + 0.5 - tz);
        if (d <= 2.4) cand.push([x, z, d]);
      }
      cand.sort((a, b) => a[2] - b[2]);
      let best = null, bd = Infinity;
      for (let i = 0; i < cand.length && i < 12; i++) {
        const [x, z, d] = cand[i];
        if (d >= bd) break;
        if (!segmentOpen(g, x + 0.5, z + 0.5, tx, tz)) continue;
        const p = this.find(sx, sz, x, z);
        if (!p) continue;
        const cost = p.length + d;
        if (cost < bd) { bd = cost; best = p; }
      }
      points = best;
    }
    if (!points) return null;
    return { points, slot: { x: tx, z: tz } };
  }

  /** Remove pontos intermediários quando há linha reta livre. */
  smooth(fromX, fromZ, points) {
    if (!points || points.length <= 2) return points || [];
    const g = this.g;
    const out = [];
    let x = fromX, z = fromZ;
    let i = 0;
    const n = points.length;
    while (i < n) {
      let j = Math.min(n - 1, i + 40);
      for (; j > i; j--) {
        if (lineClear(g, x, z, points[j].x, points[j].z)) break;
      }
      out.push(points[j]);
      x = points[j].x; z = points[j].z;
      i = j + 1;
    }
    return out;
  }

  /** Célula livre mais próxima de (x,z). */
  nearestFree(x, z, maxR = 8) {
    const g = this.g;
    const cx = Math.floor(x), cz = Math.floor(z);
    if (isFree(g, cx, cz)) return { x: cx, z: cz };
    let best = null, bd = Infinity;
    for (let r = 1; r <= maxR; r++) {
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        if (!isFree(g, cx + dx, cz + dz)) continue;
        const d = Math.hypot(cx + dx + 0.5 - x, cz + dz + 0.5 - z);
        if (d < bd) { bd = d; best = { x: cx + dx, z: cz + dz }; }
      }
      if (best) return best;
    }
    return null;
  }
}
