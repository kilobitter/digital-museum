// Which part of the plan is INSIDE the museum (pure 2D, no three.js). A plan point is inside when it is enclosed by walls
// or covered by an area; only space that is neither is outside (no floor, no ceiling, the sky shows). Computed by flooding
// a coordinate-compressed grid from the border of the bounds through every cell that is neither under a wall nor under an
// area: what the flood reaches is outside, every other cell is inside.
import type { Museum, Vec2 } from '../shared/museum';

interface Rect { x: number; y: number; w: number; h: number }

export interface InsidePlan {
  /** Disjoint axis-aligned rects whose union is the inside (clipped to the bounds). The whole bounds when `fallback`. */
  rects: Rect[];
  /** Is plan point p inside? O(log n). Always true when `fallback`. */
  contains(p: Vec2): boolean;
  /**
   * Sub-intervals [lo, hi] of s in [s0, s1] where the point p0 + s * dir is NOT inside (dir need not be a unit vector).
   * Empty when `fallback`.
   */
  outsideSpans(p0: Vec2, dir: Vec2, s0: number, s1: number): [number, number][];
  /** True when the whole bounds rectangle is used instead of the real inside (see `reason`). */
  fallback: boolean;
  /** Why it is a fallback: the spawn point is not inside, or the grid would be unreasonably large. */
  reason?: 'spawn' | 'too-large';
}

/** Spacing of the extra grid lines along diagonal walls (m). Walls that are axis-aligned and areas need no such lines. */
export const DIAGONAL_CELL = 0.05;
const AXIS_TOL = 1e-6; // a wall this close to axis-aligned (m over its whole length) counts as axis-aligned
const SNAP = 1e-7; // grid lines closer than this are one line
const MAX_CELLS = 6_000_000;

const lowerBound = (a: number[], v: number): number => {
  let lo = 0, hi = a.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (a[m] < v) lo = m + 1;
    else hi = m;
  }
  return lo;
};

/** Index of the line closest to v. */
const nearest = (a: number[], v: number): number => {
  const i = lowerBound(a, v);
  if (i === 0) return 0;
  if (i === a.length) return a.length - 1;
  return v - a[i - 1] <= a[i] - v ? i - 1 : i;
};

/** Sort and merge lines closer than SNAP. */
function cleanLines(v: number[]): number[] {
  v.sort((p, q) => p - q);
  const out: number[] = [];
  for (const e of v) if (out.length === 0 || e - out[out.length - 1] > SNAP) out.push(e);
  return out;
}

function fallbackPlan(bounds: Rect, reason: 'spawn' | 'too-large'): InsidePlan {
  return { rects: [{ ...bounds }], contains: () => true, outsideSpans: () => [], fallback: true, reason };
}

export function computeInside(museum: Museum, bounds: Rect): InsidePlan {
  const T = museum.settings.wallThickness;
  const x0 = bounds.x, x1 = bounds.x + bounds.w, y0 = bounds.y, y1 = bounds.y + bounds.h;
  const rBand = /* centre distance that makes the diagonal band connected */ Math.max(T / 2, (DIAGONAL_CELL * Math.SQRT2) / 2);

  // Grid lines.
  const xl: number[] = [x0, x1], yl: number[] = [y0, y1];
  const addX = (v: number) => { if (v > x0 && v < x1) xl.push(v); };
  const addY = (v: number) => { if (v > y0 && v < y1) yl.push(v); };
  for (const a of museum.areas) {
    addX(a.rect.x); addX(a.rect.x + a.rect.w);
    addY(a.rect.y); addY(a.rect.y + a.rect.h);
  }
  const axis: { wall: (typeof museum.walls)[number]; horizontal: boolean }[] = [];
  const diagonal: (typeof museum.walls) = [];
  for (const w of museum.walls) {
    const dx = w.b.x - w.a.x, dy = w.b.y - w.a.y;
    if (Math.abs(dy) <= AXIS_TOL && Math.abs(dx) > AXIS_TOL) {
      axis.push({ wall: w, horizontal: true });
      const y = (w.a.y + w.b.y) / 2;
      addY(y - T / 2); addY(y + T / 2);
      addX(Math.min(w.a.x, w.b.x) - T / 2); addX(Math.max(w.a.x, w.b.x) + T / 2);
    } else if (Math.abs(dx) <= AXIS_TOL && Math.abs(dy) > AXIS_TOL) {
      axis.push({ wall: w, horizontal: false });
      const x = (w.a.x + w.b.x) / 2;
      addX(x - T / 2); addX(x + T / 2);
      addY(Math.min(w.a.y, w.b.y) - T / 2); addY(Math.max(w.a.y, w.b.y) + T / 2);
    } else diagonal.push(w);
  }
  let diagLines = 0;
  for (const w of diagonal) {
    const lines = (lo: number, hi: number, add: (v: number) => void) => {
      const k0 = Math.floor((lo - rBand - DIAGONAL_CELL) / DIAGONAL_CELL), k1 = Math.ceil((hi + rBand + DIAGONAL_CELL) / DIAGONAL_CELL);
      for (let k = k0; k <= k1; k++) { add(k * DIAGONAL_CELL); diagLines++; }
    };
    lines(Math.min(w.a.x, w.b.x), Math.max(w.a.x, w.b.x), addX);
    lines(Math.min(w.a.y, w.b.y), Math.max(w.a.y, w.b.y), addY);
    if (diagLines > 20_000_000) break;
  }
  const xs = cleanLines(xl), ys = cleanLines(yl);
  const nx = xs.length - 1, ny = ys.length - 1;
  if (nx < 1 || ny < 1 || nx * ny > MAX_CELLS) return fallbackPlan(bounds, 'too-large');

  // Blocked cells: under a wall or under an area.
  const blocked = new Uint8Array(nx * ny);
  const markRange = (ia: number, ib: number, ja: number, jb: number) => {
    for (let j = ja; j < jb; j++) blocked.fill(1, j * nx + ia, j * nx + ib);
  };
  const markRect = (rx0: number, ry0: number, rx1: number, ry1: number) => {
    const ia = nearest(xs, Math.max(rx0, x0)), ib = nearest(xs, Math.min(rx1, x1));
    const ja = nearest(ys, Math.max(ry0, y0)), jb = nearest(ys, Math.min(ry1, y1));
    if (ib > ia && jb > ja) markRange(ia, ib, ja, jb);
  };
  for (const a of museum.areas) markRect(a.rect.x, a.rect.y, a.rect.x + a.rect.w, a.rect.y + a.rect.h);
  for (const { wall: w, horizontal } of axis) {
    if (horizontal) {
      const y = (w.a.y + w.b.y) / 2;
      markRect(Math.min(w.a.x, w.b.x) - T / 2, y - T / 2, Math.max(w.a.x, w.b.x) + T / 2, y + T / 2);
    } else {
      const x = (w.a.x + w.b.x) / 2;
      markRect(x - T / 2, Math.min(w.a.y, w.b.y) - T / 2, x + T / 2, Math.max(w.a.y, w.b.y) + T / 2);
    }
  }
  // Diagonal (and degenerate) walls: every cell whose centre lies within rBand of the segment. Because rBand is at least half a
  // cell diagonal, the marked cells form a 4-connected band, so the flood cannot leak through it.
  const cellAt = (a: number[], v: number): number => Math.min(Math.max(lowerBound(a, v + 1e-12) - 1, 0), a.length - 2);
  for (const w of diagonal) {
    const dx = w.b.x - w.a.x, dy = w.b.y - w.a.y, len = Math.hypot(dx, dy);
    const sx = Math.max(1, Math.ceil(len / 0.02));
    const l2 = len * len;
    for (let s = 0; s <= sx; s++) {
      const px = w.a.x + (dx * s) / sx, py = w.a.y + (dy * s) / sx;
      if (px + rBand < x0 || px - rBand > x1 || py + rBand < y0 || py - rBand > y1) continue;
      const ia = cellAt(xs, px - rBand), ib = cellAt(xs, px + rBand);
      const ja = cellAt(ys, py - rBand), jb = cellAt(ys, py + rBand);
      for (let j = ja; j <= jb; j++) {
        const cy = (ys[j] + ys[j + 1]) / 2;
        for (let i = ia; i <= ib; i++) {
          if (blocked[j * nx + i]) continue;
          const cx = (xs[i] + xs[i + 1]) / 2;
          const t = l2 > 0 ? Math.min(1, Math.max(0, ((cx - w.a.x) * dx + (cy - w.a.y) * dy) / l2)) : 0;
          if (Math.hypot(cx - (w.a.x + dx * t), cy - (w.a.y + dy * t)) <= rBand) blocked[j * nx + i] = 1;
        }
      }
    }
  }

  // Flood from the border through free cells (4-connected): reached = outside.
  const outside = new Uint8Array(nx * ny);
  const stack = new Int32Array(nx * ny);
  let sp = 0;
  const push = (i: number, j: number) => {
    const k = j * nx + i;
    if (blocked[k] || outside[k]) return;
    outside[k] = 1;
    stack[sp++] = k;
  };
  for (let i = 0; i < nx; i++) { push(i, 0); push(i, ny - 1); }
  for (let j = 0; j < ny; j++) { push(0, j); push(nx - 1, j); }
  while (sp > 0) {
    const k = stack[--sp];
    const i = k % nx, j = (k - i) / nx;
    if (i > 0) push(i - 1, j);
    if (i < nx - 1) push(i + 1, j);
    if (j > 0) push(i, j - 1);
    if (j < ny - 1) push(i, j + 1);
  }

  const inBounds = (p: Vec2) => p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1;
  const areaCovers = (p: Vec2) => museum.areas.some((a) => p.x > a.rect.x && p.x < a.rect.x + a.rect.w && p.y > a.rect.y && p.y < a.rect.y + a.rect.h);
  const contains = (p: Vec2): boolean => {
    if (!inBounds(p)) return areaCovers(p); // an area poking out of the bounds is inside by definition
    return outside[cellAt(ys, p.y) * nx + cellAt(xs, p.x)] === 0;
  };

  // Rects: runs along each row, extended downward while the next row has an identical run.
  const rects: Rect[] = [];
  let prev = new Map<string, Rect>();
  for (let j = 0; j < ny; j++) {
    const cur = new Map<string, Rect>();
    let i = 0;
    while (i < nx) {
      if (outside[j * nx + i]) { i++; continue; }
      let k = i + 1;
      while (k < nx && !outside[j * nx + k]) k++;
      const key = `${i}|${k}`;
      const above = prev.get(key);
      if (above) {
        above.h = ys[j + 1] - above.y;
        cur.set(key, above);
      } else {
        const r = { x: xs[i], y: ys[j], w: xs[k] - xs[i], h: ys[j + 1] - ys[j] };
        rects.push(r);
        cur.set(key, r);
      }
      i = k;
    }
    prev = cur;
  }

  const spawn = { x: museum.settings.spawn.x, y: museum.settings.spawn.y };
  if (!contains(spawn)) return fallbackPlan(bounds, 'spawn');

  const outsideSpans = (p0: Vec2, dir: Vec2, s0: number, s1: number): [number, number][] => {
    if (!(s1 > s0)) return [];
    // parameters where the line crosses a grid line
    const cuts = [s0, s1];
    const cross = (lines: number[], o: number, d: number) => {
      if (Math.abs(d) < 1e-12) return;
      const a = (o + d * s0), b = (o + d * s1);
      const lo = Math.min(a, b), hi = Math.max(a, b);
      for (let k = lowerBound(lines, lo); k < lines.length && lines[k] <= hi; k++) {
        const s = (lines[k] - o) / d;
        if (s > s0 && s < s1) cuts.push(s);
      }
    };
    cross(xs, p0.x, dir.x);
    cross(ys, p0.y, dir.y);
    cuts.sort((p, q) => p - q);
    const out: [number, number][] = [];
    for (let k = 0; k + 1 < cuts.length; k++) {
      if (cuts[k + 1] - cuts[k] < 1e-9) continue;
      const m = (cuts[k] + cuts[k + 1]) / 2;
      if (contains({ x: p0.x + dir.x * m, y: p0.y + dir.y * m })) continue;
      const last = out[out.length - 1];
      if (last && Math.abs(last[1] - cuts[k]) < 1e-9) last[1] = cuts[k + 1];
      else out.push([cuts[k], cuts[k + 1]]);
    }
    return out;
  };

  return { rects, contains, outsideSpans, fallback: false };
}
