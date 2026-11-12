// Windows in walls: placing, moving and editing them. Pure; no React, no DOM.
// A window is an opening through both faces of a wall. It may not cover a painting on that wall, nor another window.
import type { Museum, Vec2, Wall, WallWindow } from '../shared/museum';
import { closestPointOnSegment, wallDirection, wallLength } from '../shared/geometry';
import { paintingHitsWindow, windowSpan, windowTopLimit, windowsOverlap } from '../shared/windows';
import { MIN_PIECE_M, wallsThrough } from './doorway';
import { findWall, newId, paintingHeight, round4, snapValue } from './model';

export const WINDOW_MIN_W = 0.3;
export const WINDOW_MAX_W = 6;
export const WINDOW_MIN_H = 0.3;
export const WINDOW_SNAP = 0.05;

export interface WindowOptions {
  width: number;
  sill: number;
  height: number;
  glass: boolean;
}
export const WINDOW_DEFAULTS: WindowOptions = { width: 1.2, sill: 0.9, height: 1.4, glass: false };

const finite = (v: unknown, dflt: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : dflt);
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** Options with every number in range (width 0.3-6, height 0.3 and up, sill 0 and up); bad numbers become the defaults. */
export function sanitizeWindowOptions(o: Partial<WindowOptions>): WindowOptions {
  return {
    width: clamp(finite(o.width, WINDOW_DEFAULTS.width), WINDOW_MIN_W, WINDOW_MAX_W),
    sill: Math.max(0, finite(o.sill, WINDOW_DEFAULTS.sill)),
    height: Math.max(WINDOW_MIN_H, finite(o.height, WINDOW_DEFAULTS.height)),
    glass: o.glass === true,
  };
}

/** A window's centre stays at least this far from each wall end. */
export const windowEndMargin = (m: Museum): number => Math.max(MIN_PIECE_M, m.settings.wallThickness / 2 + 0.05);

export const findWindow = (m: Museum, wallId: string, id: string): WallWindow | undefined => findWall(m, wallId)?.windows?.find((w) => w.id === id);

/** The wall with this list of windows; an empty list removes the field (a museum without windows never carries `windows`). */
export function withWindows(w: Wall, list: WallWindow[]): Wall {
  const { windows: _old, ...rest } = w;
  return list.length ? { ...rest, windows: list } : rest;
}

const mapWall = (m: Museum, wallId: string, fn: (w: Wall) => Wall): Museum => ({ ...m, walls: m.walls.map((w) => (w.id === wallId ? fn(w) : w)) });

const IN_THE_WAY_WINDOW = 'Another window is in the way there.';
const IN_THE_WAY_PAINTING = 'A painting is in the way there.';

/** Why `win` (as it would sit on `wall`) cannot be there: another window, or a painting on either face. Null when it fits. `ignoreId`: the window being moved. */
export function windowConflict(m: Museum, wall: Wall, win: WallWindow, ignoreId?: string): string | null {
  if (wall.windows?.some((o) => o.id !== ignoreId && windowsOverlap(o, win))) return IN_THE_WAY_WINDOW;
  for (const k of m.works) {
    if (k.wallId === wall.id && paintingHitsWindow(k, paintingHeight(m, k.mediaId, k.width), win)) return IN_THE_WAY_PAINTING;
  }
  return null;
}

/** Centre inside the wall: the opening keeps `windowEndMargin` from both ends. Null when the wall is too short for this width. */
function centreWithin(m: Museum, wall: Wall, t: number, width: number): number | null {
  const margin = windowEndMargin(m), len = wallLength(wall);
  const lo = margin + width / 2, hi = len - margin - width / 2;
  if (lo > hi + 1e-9) return null;
  return round4(clamp(t, lo, hi));
}

interface Plan {
  wallId: string;
  /** The window as it would be placed (without id), or null when it cannot be. */
  win: Omit<WallWindow, 'id'> | null;
  reason: string | null;
  /** The opening's two ends on the plan, for the preview. */
  line: { a: Vec2; b: Vec2 } | null;
}

const lineOf = (wall: Wall, t0: number, t1: number): { a: Vec2; b: Vec2 } => {
  const d = wallDirection(wall);
  return { a: { x: wall.a.x + d.x * t0, y: wall.a.y + d.y * t0 }, b: { x: wall.a.x + d.x * t1, y: wall.a.y + d.y * t1 } };
};

/**
 * Where a window of `o` centred near `t` goes on `wall`. The centre slides inside the wall's end margins (`slide`; without it a
 * centre that would have to move is refused), the top is clamped to the lowest wall top over the span, then the sill so the height
 * still fits. Refused when the wall is too short or a painting or another window is in the way.
 */
function planWindow(m: Museum, wall: Wall, t: number, o: WindowOptions, slide: boolean): Plan {
  const bad = (reason: string, line: Plan['line'] = null): Plan => ({ wallId: wall.id, win: null, reason, line });
  const c = centreWithin(m, wall, t, o.width);
  if (c === null) return bad('This wall is too short for a window this wide.', lineOf(wall, t - o.width / 2, t + o.width / 2));
  if (!slide && Math.abs(c - t) > 0.02) return bad('Too close to the end of the wall.');
  const top = windowTopLimit(m, wall, c - o.width / 2, c + o.width / 2);
  const height = round4(Math.min(o.height, top));
  const sill = round4(Math.max(0, Math.min(o.sill + height, top) - height));
  const win: Omit<WallWindow, 'id'> = { t: c, width: o.width, sill, height, ...(o.glass ? { glass: true as const } : {}) };
  const line = lineOf(wall, c - o.width / 2, c + o.width / 2);
  const why = windowConflict(m, wall, { id: '', ...win });
  return why ? bad(why, line) : { wallId: wall.id, win, reason: null, line };
}

export interface WindowTarget {
  wallId: string;
  /** The (snapped) centre asked for; the placed centre may be slid inside the wall. */
  centreT: number;
  main: Plan;
  /** Back-to-back or same-line walls the opening passes through; each is `win: null` when blocked. */
  partners: Plan[];
}

/** Plans the main window and its partners at a wall and centre. Pure; nothing is placed. */
export function planWindowTarget(m: Museum, wallId: string, centreT: number, o: WindowOptions): WindowTarget | null {
  const wall = findWall(m, wallId);
  if (!wall || wallLength(wall) === 0) return null;
  const opts = sanitizeWindowOptions(o);
  const main = planWindow(m, wall, centreT, opts, true);
  const partners: Plan[] = [];
  if (main.win) {
    const d = wallDirection(wall);
    const c = { x: wall.a.x + d.x * main.win.t, y: wall.a.y + d.y * main.win.t };
    for (const o2 of wallsThrough(m, wall.id, d, c)) {
      const same: WindowOptions = { width: main.win.width, sill: main.win.sill, height: main.win.height, glass: main.win.glass === true };
      partners.push(planWindow(m, o2.wall, round4(o2.t), same, false));
    }
  }
  return { wallId, centreT, main, partners };
}

/** The wall under the cursor and what a window there would be (centre snapped to 0.05 m). Same reach as the Door tool. */
export function findWindowTarget(m: Museum, p: Vec2, tol: number, o: WindowOptions): WindowTarget | null {
  let best: { wall: Wall; t: number; dist: number } | null = null;
  const reach = Math.max(tol, m.settings.wallThickness / 2 + 0.15);
  for (const wall of m.walls) {
    if (wallLength(wall) === 0) continue;
    const cp = closestPointOnSegment(p, wall.a, wall.b);
    if (cp.dist <= reach && (!best || cp.dist < best.dist)) best = { wall, t: cp.t, dist: cp.dist };
  }
  if (!best) return null;
  return planWindowTarget(m, best.wall.id, round4(snapValue(best.t, WINDOW_SNAP)), o);
}

export type PlaceResult =
  | { ok: true; museum: Museum; /** every window placed, the main one first */ placed: { wallId: string; id: string }[]; /** partners that were blocked */ skipped: number }
  | { ok: false; reason: string };

/** Puts the window in (and one in each partner wall that can take it). Nothing is placed when the main window is blocked. */
export function placeWindow(m: Museum, target: WindowTarget, o: WindowOptions): PlaceResult {
  const plan = planWindowTarget(m, target.wallId, target.centreT, o);
  if (!plan) return { ok: false, reason: 'Wall not found.' };
  if (!plan.main.win) return { ok: false, reason: plan.main.reason ?? 'No window fits there.' };
  let museum = m;
  const placed: { wallId: string; id: string }[] = [];
  let skipped = 0;
  for (const p of [plan.main, ...plan.partners]) {
    if (!p.win) {
      skipped++;
      continue;
    }
    const wall = findWall(museum, p.wallId)!;
    const id = newId('win', (wall.windows ?? []).map((w) => w.id));
    const win: WallWindow = { id, ...p.win };
    museum = mapWall(museum, p.wallId, (w) => withWindows(w, [...(w.windows ?? []), win]));
    placed.push({ wallId: p.wallId, id });
  }
  return { ok: true, museum, placed, skipped };
}

export type WindowEdit = { ok: true; museum: Museum } | { ok: false; reason: string };

export interface WindowPatch {
  t?: number;
  width?: number;
  sill?: number;
  height?: number;
  glass?: boolean;
}

/**
 * Changes a window. Numbers are clamped (width 0.3-6 m; sill from 0 to the wall top minus 0.3; height from 0.3 up to the wall top;
 * a changed position or width keeps the opening inside the wall's end margins). Refused, with the reason, when the result would
 * cover a painting or overlap another window.
 */
export function tryEditWindow(m: Museum, wallId: string, id: string, patch: WindowPatch): WindowEdit {
  const wall = findWall(m, wallId), win = findWindow(m, wallId, id);
  if (!wall || !win) return { ok: true, museum: m };
  const { glass, ...nums } = patch;
  const next: WallWindow = { ...win };
  if (nums.width !== undefined) next.width = round4(clamp(nums.width, WINDOW_MIN_W, WINDOW_MAX_W));
  if (nums.t !== undefined || nums.width !== undefined) {
    const c = centreWithin(m, wall, nums.t ?? win.t, next.width);
    if (c === null) return { ok: false, reason: 'This wall is too short for a window this wide.' };
    next.t = c;
  }
  const span = windowSpan(next);
  const top = windowTopLimit(m, wall, span.t0, span.t1);
  if (nums.sill !== undefined) {
    next.sill = round4(clamp(nums.sill, 0, Math.max(0, top - WINDOW_MIN_H)));
    next.height = round4(Math.max(WINDOW_MIN_H, Math.min(next.height, top - next.sill)));
  }
  if (nums.height !== undefined) next.height = round4(clamp(nums.height, WINDOW_MIN_H, Math.max(WINDOW_MIN_H, top - next.sill)));
  if (glass !== undefined) {
    if (glass) next.glass = true;
    else delete next.glass;
  }
  const why = windowConflict(m, wall, next, id);
  if (why) return { ok: false, reason: why };
  return { ok: true, museum: mapWall(m, wallId, (w) => withWindows(w, (w.windows ?? []).map((x) => (x.id === id ? next : x)))) };
}

export function deleteWindow(m: Museum, wallId: string, id: string): Museum {
  return mapWall(m, wallId, (w) => withWindows(w, (w.windows ?? []).filter((x) => x.id !== id)));
}
