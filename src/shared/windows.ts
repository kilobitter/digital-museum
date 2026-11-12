// Geometry of windows and paintings on a wall, in one place so the viewer, the editor and the check agree.
// Pure; no three.js, no DOM. Along-wall values are metres from the wall's point `a`, heights are metres above the floor.
import { wallLength } from './geometry';
import type { Museum, Wall, WallWindow } from './museum';
import { wallHeightProfile } from './roomHeights';

/** A painting's frame is 0.04 m larger than its image (see scene.ts), so 0.02 m on every side. */
export const FRAME_MARGIN = 0.02;
/** Edges that touch (or overlap by less than this) do not count as overlapping. */
export const OVERLAP_TOL = 1e-6;

/** A rectangle on a wall face: along the wall `t0..t1`, vertically `y0..y1`. */
export interface WallRect {
  t0: number;
  t1: number;
  y0: number;
  y1: number;
}

/** The opening of a window along the wall: `[t - width/2, t + width/2]`. */
export function windowSpan(w: Pick<WallWindow, 't' | 'width'>): { t0: number; t1: number } {
  return { t0: w.t - w.width / 2, t1: w.t + w.width / 2 };
}

/** The opening of a window as a rectangle: along the span, vertically `[sill, sill + height]`. */
export function windowRect(w: Pick<WallWindow, 't' | 'width' | 'sill' | 'height'>): WallRect {
  const s = windowSpan(w);
  return { t0: s.t0, t1: s.t1, y0: w.sill, y1: w.sill + w.height };
}

/** A painting with its frame: `imageHeight` is the picture's height (the frame adds FRAME_MARGIN on each side). */
export function paintingRect(p: { t: number; width: number; centerHeight: number }, imageHeight: number): WallRect {
  return {
    t0: p.t - p.width / 2 - FRAME_MARGIN,
    t1: p.t + p.width / 2 + FRAME_MARGIN,
    y0: p.centerHeight - imageHeight / 2 - FRAME_MARGIN,
    y1: p.centerHeight + imageHeight / 2 + FRAME_MARGIN,
  };
}

/** True when the rectangles share area; touching edges do not count. */
export function rectsOverlap(a: WallRect, b: WallRect): boolean {
  return Math.min(a.t1, b.t1) - Math.max(a.t0, b.t0) > OVERLAP_TOL && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > OVERLAP_TOL;
}

/**
 * A painting on either face of the wall conflicts with a window of that wall (the opening cuts both faces), so the face
 * does not matter here: pass any painting of that wall.
 */
export function paintingHitsWindow(p: { t: number; width: number; centerHeight: number }, imageHeight: number, w: WallWindow): boolean {
  return rectsOverlap(paintingRect(p, imageHeight), windowRect(w));
}

/**
 * Two windows of one wall conflict when their spans overlap along the wall, whatever their heights: the viewer builds one
 * opening per stretch of wall, so windows cannot be stacked.
 */
export function windowsOverlap(a: Pick<WallWindow, 't' | 'width'>, b: Pick<WallWindow, 't' | 'width'>): boolean {
  const x = windowSpan(a), y = windowSpan(b);
  return Math.min(x.t1, y.t1) - Math.max(x.t0, y.t0) > OVERLAP_TOL;
}

/** The lowest wall top over `t0..t1` of a wall (the wall's height profile, clamped to the wall): how high a window there may reach. */
export function windowTopLimit(m: Museum, wall: Wall, t0: number, t1: number): number {
  const len = wallLength(wall);
  const lo = Math.min(Math.max(Math.min(t0, t1), 0), len), hi = Math.min(Math.max(Math.max(t0, t1), 0), len);
  let best = Infinity;
  for (const p of wallHeightProfile(m, wall)) if (p.to > lo + 1e-9 && p.from < hi - 1e-9) best = Math.min(best, p.top);
  if (best === Infinity) {
    const prof = wallHeightProfile(m, wall);
    const mid = (lo + hi) / 2;
    best = (prof.find((p) => mid <= p.to + 1e-9) ?? prof[prof.length - 1]).top;
  }
  return best;
}
