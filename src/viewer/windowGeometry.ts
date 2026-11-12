// Windows in walls: which openings are drawn, the wall pieces around them, and the glass panes.
// An opening is a clean cut through both faces. The wall finish wraps into it (jambs, sill top, soffit), with the
// same world-scale UVs and gradient as the wall, so nothing jumps at the edge of the opening.
import * as THREE from 'three';
import { wallDirection, wallLength } from '../shared/geometry';
import type { Wall } from '../shared/museum';
import { windowSpan } from '../shared/windows';
import { applyWallGradient, endFaceGeometry, wallGeometry } from './wallGeometry';

/** Glass look: a pale, almost clear pane (unlit, no depth write, drawn after the opaque meshes). */
export const GLASS_COLOR = '#c8dfec';
export const GLASS_OPACITY = 0.2;

const EPS = 1e-4; // metres: shorter pieces are not drawn

/** One window as drawn: its span along the wall clipped to [0, length], and its vertical range (not yet clipped to a piece's top). */
export interface WindowCut {
  id: string;
  a: number;
  b: number;
  y0: number;
  y1: number;
  glass: boolean;
}

/**
 * The windows of one wall that are drawn, ordered along the wall. A window past a wall end is clipped to the wall (one wholly
 * outside is skipped); one that overlaps an earlier window along the wall is skipped. Each skip is reported through `warn`.
 */
export function wallWindowCuts(wall: Wall, warn?: (msg: string) => void): WindowCut[] {
  const list = wall.windows;
  if (!list?.length) return [];
  const len = wallLength(wall);
  const out: WindowCut[] = [];
  for (const w of list) {
    const s = windowSpan(w);
    const a = Math.max(0, s.t0), b = Math.min(len, s.t1);
    if (!(b - a > EPS)) {
      warn?.(`Window '${w.id}' on wall '${wall.id}' lies outside the wall and was skipped.`);
      continue;
    }
    if (out.some((o) => a < o.b - 1e-6 && b > o.a + 1e-6)) {
      warn?.(`Window '${w.id}' on wall '${wall.id}' overlaps an earlier window and was skipped.`);
      continue;
    }
    out.push({ id: w.id, a, b, y0: Math.max(0, w.sill), y1: w.sill + w.height, glass: w.glass === true });
  }
  return out.sort((p, q) => p.a - q.a);
}

/** The cuts that fall inside one wall piece `[from, to]` with wall top `top`: spans and heads clipped to it, empty ones dropped. */
export function pieceCuts(cuts: readonly WindowCut[], from: number, to: number, top: number): WindowCut[] {
  const out: WindowCut[] = [];
  for (const c of cuts) {
    let a = Math.max(c.a, from), b = Math.min(c.b, to);
    if (a - from < EPS) a = from;
    if (to - b < EPS) b = to;
    const y0 = c.y0 < EPS ? 0 : c.y0, y1 = Math.min(c.y1, top);
    if (b - a < EPS || y1 - y0 < EPS) continue;
    out.push({ ...c, a, b, y0, y1 });
  }
  return out;
}

type Iv = [number, number];

const diff = (a: Iv[], b: Iv[]): Iv[] => {
  let out = a;
  for (const [lo, hi] of b) out = out.flatMap(([x, y]) => (hi <= x || lo >= y ? [[x, y] as Iv] : ([[x, Math.min(y, lo)], [Math.max(x, hi), y]] as Iv[]).filter(([p, q]) => q - p > EPS)));
  return out;
};
const inter = (a: Iv[], b: Iv[]): Iv[] => {
  const out: Iv[] = [];
  for (const [x, y] of a) for (const [p, q] of b) if (Math.min(y, q) - Math.max(x, p) > EPS) out.push([Math.max(x, p), Math.min(y, q)]);
  return out;
};

interface Column {
  from: number;
  to: number;
  cut?: WindowCut;
}

export interface WindowedPiece {
  from: number;
  to: number;
  top: number;
  capFrom: boolean;
  capTo: boolean;
  stepFrom: number | null;
  stepTo: number | null;
}

/**
 * World-space geometry of one wall piece with openings: the parts beside each opening (full height), a sill box under it and
 * a lintel box over it, and explicit end faces: the jambs inside the opening, and the piece's own cap or step faces. Faces between
 * solid parts are left out. Everything is built in a frame where x is the distance along the wall, then moved onto the wall.
 */
export function windowedPieceGeometries(args: {
  wall: Wall;
  piece: WindowedPiece;
  cuts: readonly WindowCut[];
  thickness: number;
  tileSize: number;
  /** the wall's whole drawn range, as for plain pieces (UV continuity) */
  lo: number;
  hi: number;
  /** vertical gradient, if the finish has one; `height` is the wall's highest top */
  gradient: { bottom: string; top: string; height: number } | null;
}): THREE.BufferGeometry[] {
  const { wall, piece, cuts, thickness: T, tileSize, lo, hi, gradient } = args;
  const top = piece.top;
  const cols: Column[] = [];
  let x = piece.from;
  for (const c of cuts) {
    if (c.a - x > EPS) cols.push({ from: x, to: c.a });
    cols.push({ from: c.a, to: c.b, cut: c });
    x = c.b;
  }
  if (piece.to - x > EPS) cols.push({ from: x, to: piece.to });

  if (!cols.length) return [];
  const solid = (c: Column): Iv[] => (c.cut ? ([[0, c.cut.y0], [c.cut.y1, top]] as Iv[]).filter(([p, q]) => q - p > EPS) : [[0, top]]);
  const geos: THREE.BufferGeometry[] = [];

  const box = (xf: number, xt: number, yb: number, yt: number) => {
    const g = wallGeometry(xt - xf, yt - yb, T, tileSize, { start: false, end: false }, { front: xf - lo, back: hi - xt }, {}, yb);
    g.translate((xf + xt) / 2, (yb + yt) / 2, 0);
    geos.push(g);
  };
  const face = (sign: 1 | -1, at: number, ivs: Iv[]) => {
    for (const [y0, y1] of ivs) geos.push(endFaceGeometry(sign, at, y0, y1, 0, T, tileSize, 0));
  };
  for (const c of cols) for (const [y0, y1] of solid(c)) box(c.from, c.to, y0, y1);

  // the piece's own ends: a cap is the whole end, a step the part above the lower neighbour
  const exposed = (cap: boolean, step: number | null): Iv[] => (cap ? [[0, top]] : step !== null && step < top ? [[Math.max(step, 0), top]] : []);
  const first = cols[0], last = cols[cols.length - 1];
  face(-1, piece.from, inter(solid(first), exposed(piece.capFrom, piece.stepFrom)));
  face(1, piece.to, inter(solid(last), exposed(piece.capTo, piece.stepTo)));
  // inside the piece: wherever one column is solid and its neighbour is not
  for (let i = 0; i + 1 < cols.length; i++) {
    const l = solid(cols[i]), r = solid(cols[i + 1]);
    face(1, cols[i].to, diff(l, r));
    face(-1, cols[i].to, diff(r, l));
  }

  if (gradient) for (const g of geos) applyWallGradient(g, 0, gradient.bottom, gradient.top, gradient.height); // y is the world height already
  const d = wallDirection(wall);
  const m4 = new THREE.Matrix4().compose(
    new THREE.Vector3(wall.a.x, 0, wall.a.y),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.atan2(d.y, d.x)),
    new THREE.Vector3(1, 1, 1),
  );
  for (const g of geos) g.applyMatrix4(m4);
  return geos;
}

/** One double-sided pane per glass opening, in the middle of the wall's thickness. All panes in one geometry; null when none. */
export function glassGeometry(panes: readonly { wall: Wall; a: number; b: number; y0: number; y1: number }[]): THREE.BufferGeometry | null {
  if (!panes.length) return null;
  const pos: number[] = [];
  for (const p of panes) {
    const d = wallDirection(p.wall);
    const A = { x: p.wall.a.x + d.x * p.a, z: p.wall.a.y + d.y * p.a }, B = { x: p.wall.a.x + d.x * p.b, z: p.wall.a.y + d.y * p.b };
    pos.push(A.x, p.y0, A.z, B.x, p.y0, B.z, B.x, p.y1, B.z, A.x, p.y0, A.z, B.x, p.y1, B.z, A.x, p.y1, A.z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

export function glassMaterial(): THREE.Material {
  return new THREE.MeshBasicMaterial({
    color: new THREE.Color(GLASS_COLOR),
    transparent: true,
    opacity: GLASS_OPACITY,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });
}
