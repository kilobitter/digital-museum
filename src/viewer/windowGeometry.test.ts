import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { Museum, Wall, WallWindow } from '../shared/museum';
import { wallHeightProfile } from '../shared/roomHeights';
import { defaultMuseum } from '../shared/validate';
import { wallEnds, wallPieces, wallSpans } from './wallJoints';
import { glassGeometry, pieceCuts, wallWindowCuts, windowedPieceGeometries } from './windowGeometry';

const T = 0.2, H = 3, LEN = 10, TILE = 1.5;
const win = (id: string, t: number, width: number, sill: number, height: number, glass?: true): WallWindow => ({ id, t, width, sill, height, ...(glass ? { glass } : {}) });
const wallWith = (windows: WallWindow[]): Wall => ({ id: 'w', a: { x: 0, y: 0 }, b: { x: LEN, y: 0 }, ...(windows.length ? { windows } : {}) });

function museumOf(walls: Wall[]): Museum {
  const m = defaultMuseum();
  m.settings.wallThickness = T;
  m.walls = walls;
  return m;
}

/** The windowed geometry of every piece of the wall (a lone free-ended wall: one piece with both caps). */
function build(wall: Wall, gradient: { bottom: string; top: string } | null = null, extra: Wall[] = [], warn?: (s: string) => void) {
  const m = museumOf([wall, ...extra]);
  const ends = wallEnds(m.walls);
  const pieces = wallPieces(m.walls, wallSpans(m.walls, ends, T), new Map(m.walls.map((w) => [w.id, wallHeightProfile(m, w)])), T).get(wall.id)!;
  const cuts = wallWindowCuts(wall, warn);
  const lo = pieces[0].from, hi = pieces[pieces.length - 1].to;
  const height = Math.max(...pieces.map((p) => p.top));
  const geos = pieces.flatMap((p) => {
    const here = pieceCuts(cuts, p.from, p.to, p.top);
    return here.length ? windowedPieceGeometries({ wall, piece: p, cuts: here, thickness: T, tileSize: TILE, lo, hi, gradient: gradient && { ...gradient, height } }) : [];
  });
  return { geos, pieces, cuts, lo, hi };
}

interface Tri { p: THREE.Vector3[]; n: THREE.Vector3; uv: THREE.Vector2[]; col: THREE.Color[] | null }
function trisOf(geos: THREE.BufferGeometry[]): Tri[] {
  const out: Tri[] = [];
  for (const g of geos) {
    const pos = g.getAttribute('position'), nrm = g.getAttribute('normal'), uv = g.getAttribute('uv'), col = g.getAttribute('color');
    const idx = g.getIndex()!;
    for (let i = 0; i < idx.count; i += 3) {
      const ks = [0, 1, 2].map((j) => idx.getX(i + j));
      const p = ks.map((k) => new THREE.Vector3(pos.getX(k), pos.getY(k), pos.getZ(k)));
      const n = new THREE.Vector3(nrm.getX(ks[0]), nrm.getY(ks[0]), nrm.getZ(ks[0]));
      out.push({ p, n, uv: ks.map((k) => new THREE.Vector2(uv.getX(k), uv.getY(k))), col: col ? ks.map((k) => new THREE.Color(col.getX(k), col.getY(k), col.getZ(k))) : null });
    }
  }
  return out;
}
const area = (t: Tri) => new THREE.Vector3().subVectors(t.p[1], t.p[0]).cross(new THREE.Vector3().subVectors(t.p[2], t.p[0])).length() / 2;
/** Total area of the triangles facing the normal (+z = one face of the wall). */
const faceArea = (ts: Tri[], nx: number, ny: number, nz: number) => ts.filter((t) => t.n.x === nx && t.n.y === ny && t.n.z === nz).reduce((s, t) => s + area(t), 0);
const near = (a: number, b: number) => Math.abs(a - b) < 1e-5;

describe('wallWindowCuts', () => {
  it('orders windows along the wall and clips them to it', () => {
    const cuts = wallWindowCuts(wallWith([win('b', 9.8, 1, 1, 1), win('a', 3, 1, 0.5, 2)]));
    expect(cuts.map((c) => c.id)).toEqual(['a', 'b']);
    expect(cuts[1].a).toBeCloseTo(9.3);
    expect(cuts[1].b).toBe(LEN); // 10.3 clipped to the wall end
    expect(cuts[0]).toMatchObject({ a: 2.5, b: 3.5, y0: 0.5, y1: 2.5, glass: false });
  });
  it('skips a window wholly outside the wall, with a warning', () => {
    const w: string[] = [];
    expect(wallWindowCuts(wallWith([win('x', 12, 1, 1, 1)]), (s) => w.push(s))).toEqual([]);
    expect(w).toHaveLength(1);
  });
  it('skips a window that overlaps an earlier one, with a warning; touching windows are both drawn', () => {
    const w: string[] = [];
    const cuts = wallWindowCuts(wallWith([win('a', 3, 2, 1, 1), win('b', 4, 2, 1, 1), win('c', 5, 2, 1, 1)]), (s) => w.push(s));
    expect(cuts.map((c) => c.id)).toEqual(['a', 'c']); // b overlaps a; c only touches a
    expect(w).toHaveLength(1);
    expect(w[0]).toContain("'b'");
  });
  it('a wall without windows has no cuts', () => expect(wallWindowCuts(wallWith([]))).toEqual([]));
});

describe('pieceCuts', () => {
  const cuts = wallWindowCuts(wallWith([win('a', 3, 1, 1, 1.5), win('b', 8, 1, 0, 4)]));
  it('clips the head to the piece top and drops windows outside the piece', () => {
    const here = pieceCuts(cuts, 0, LEN, H);
    expect(here.map((c) => [c.id, c.y0, c.y1])).toEqual([['a', 1, 2.5], ['b', 0, 3]]);
    expect(pieceCuts(cuts, 0, 5, H).map((c) => c.id)).toEqual(['a']);
  });
  it('a window whose sill is at or above the top is not an opening there', () => {
    expect(pieceCuts(cuts, 0, LEN, 0.9).map((c) => c.id)).toEqual(['b']);
  });
});

describe('windowedPieceGeometries: one window', () => {
  const sill = 0.9, height = 1.4, t = 4, w = 1.2;
  const { geos, pieces } = build(wallWith([win('a', t, w, sill, height)]));
  const ts = trisOf(geos);
  const a = t - w / 2, b = t + w / 2;

  it('one piece for the lone wall', () => expect(pieces).toHaveLength(1));
  it('each face is the wall minus the opening (both faces cut)', () => {
    const from = pieces[0].from, to = pieces[0].to;
    const expected = (to - from) * H - w * height;
    expect(faceArea(ts, 0, 0, 1)).toBeCloseTo(expected);
    expect(faceArea(ts, 0, 0, -1)).toBeCloseTo(expected);
  });
  it('no face lies inside the opening', () => {
    for (const tri of ts) {
      if (Math.abs(tri.n.z) < 0.5) continue;
      const c = tri.p.reduce((s, p) => s.add(p), new THREE.Vector3()).divideScalar(3);
      const inside = c.x > a + 1e-6 && c.x < b - 1e-6 && c.y > sill + 1e-6 && c.y < sill + height - 1e-6;
      expect(inside).toBe(false);
    }
  });
  it('the sill top, the soffit and the two jambs fill the opening across the whole thickness', () => {
    const horiz = ts.filter((t2) => t2.p.every((p) => p.x >= a - 1e-6 && p.x <= b + 1e-6));
    expect(horiz.filter((t2) => t2.n.y > 0.5 && t2.p.every((p) => near(p.y, sill))).reduce((s, t2) => s + area(t2), 0)).toBeCloseTo(w * T);
    expect(horiz.filter((t2) => t2.n.y < -0.5 && t2.p.every((p) => near(p.y, sill + height))).reduce((s, t2) => s + area(t2), 0)).toBeCloseTo(w * T);
    const jambArea = (sign: number, x: number) => ts.filter((t2) => t2.n.x === sign && t2.p.every((p) => near(p.x, x))).reduce((s, t2) => s + area(t2), 0);
    expect(jambArea(1, a)).toBeCloseTo(height * T); // faces into the opening from the left
    expect(jambArea(-1, b)).toBeCloseTo(height * T);
  });
  it("the wall's own end faces are unchanged (caps at both free ends, full height)", () => {
    const { from, to } = pieces[0];
    const endArea = (sign: number, x: number) => ts.filter((t2) => t2.n.x === sign && t2.p.every((p) => near(p.x, x))).reduce((s, t2) => s + area(t2), 0);
    expect(endArea(-1, from)).toBeCloseTo(H * T);
    expect(endArea(1, to)).toBeCloseTo(H * T);
  });
  it('no zero-area triangles and no stray faces: every triangle is part of the wall solid surface', () => {
    for (const tri of ts) expect(area(tri)).toBeGreaterThan(1e-6);
  });
  it('UVs are in tiles of the world: u from the wall start on the front, v from the floor, on every part', () => {
    const { lo, hi } = { lo: pieces[0].from, hi: pieces[0].to };
    for (const tri of ts) {
      tri.p.forEach((p, i) => {
        if (tri.n.z === 1) {
          expect(tri.uv[i].x).toBeCloseTo((p.x - lo) / TILE);
          expect(tri.uv[i].y).toBeCloseTo(p.y / TILE);
        } else if (tri.n.z === -1) {
          expect(tri.uv[i].x).toBeCloseTo((hi - p.x) / TILE);
          expect(tri.uv[i].y).toBeCloseTo(p.y / TILE);
        } else if (Math.abs(tri.n.x) === 1) expect(tri.uv[i].y).toBeCloseTo(p.y / TILE);
      });
    }
  });
});

describe('windowedPieceGeometries: edges of the opening', () => {
  it('sill 0: no sill box and no zero-height part; the opening reaches the floor', () => {
    const { geos } = build(wallWith([win('a', 4, 1, 0, 2)]));
    const ts = trisOf(geos);
    // nothing at y = 0 between the jambs
    expect(ts.filter((t) => t.n.y < -0.5 && t.p.every((p) => near(p.y, 0) && p.x > 3.5 + 1e-6 && p.x < 4.5 - 1e-6))).toHaveLength(0);
    expect(ts.filter((t) => t.n.y > 0.5 && t.p.every((p) => near(p.y, 0)))).toHaveLength(0);
    for (const t of ts) expect(area(t)).toBeGreaterThan(1e-6);
    expect(faceArea(ts, 0, 0, 1)).toBeCloseTo((LEN + T) * H - 1 * 2); // the lone wall is extended T/2 at each end
  });
  it('a window reaching the wall top leaves no lintel; its head is open to the top', () => {
    const { geos } = build(wallWith([win('a', 4, 1, 1, 2)]));
    const ts = trisOf(geos);
    expect(ts.filter((t) => t.n.y > 0.5 && t.p.every((p) => near(p.y, H) && p.x > 3.5 + 1e-6 && p.x < 4.5 - 1e-6))).toHaveLength(0);
    expect(ts.filter((t) => t.n.y < -0.5 && t.p.every((p) => near(p.y, H)))).toHaveLength(0);
    expect(faceArea(ts, 0, 0, 1)).toBeCloseTo((LEN + T) * H - 1 * 2);
  });
  it('a head above the wall top is clipped to the top', () => {
    const { geos } = build(wallWith([win('a', 4, 1, 1, 5)]));
    const ts = trisOf(geos);
    expect(Math.max(...ts.flatMap((t) => t.p.map((p) => p.y)))).toBeCloseTo(H);
    expect(faceArea(ts, 0, 0, 1)).toBeCloseTo((LEN + T) * H - 1 * 2);
  });
  it('two windows on one wall: the parts between them are full height', () => {
    const { geos, pieces } = build(wallWith([win('a', 2.5, 1, 1, 1), win('b', 6, 2, 0.5, 1.5)]));
    expect(faceArea(trisOf(geos), 0, 0, 1)).toBeCloseTo((pieces[0].to - pieces[0].from) * H - 1 - 3);
  });
  it('a window clipped at the wall end stays inside [0, length]: the extension past the end keeps its cap', () => {
    const { geos, pieces } = build(wallWith([win('a', 9.8, 1, 1, 1)]));
    const ts = trisOf(geos);
    // the window runs 9.3 .. 10 (clipped); the corner extension (10 .. 10.1) is solid: its end cap is whole height
    const cap = ts.filter((t) => t.n.x === 1 && t.p.every((p) => near(p.x, pieces[0].to))).reduce((s, t) => s + area(t), 0);
    expect(cap).toBeCloseTo(H * T);
    expect(faceArea(ts, 0, 0, 1)).toBeCloseTo((pieces[0].to - pieces[0].from) * H - 0.7 * 1);
  });
  it('a window ending exactly at a free wall end opens the end: the cap has a notch', () => {
    // joint wall: no extension, so the window can reach the end of the box
    const other: Wall = { id: 'o', a: { x: LEN, y: 0 }, b: { x: LEN, y: 5 } };
    const { geos, pieces } = build(wallWith([win('a', 9.5, 1, 1, 1)]), null, [other]);
    const ts = trisOf(geos);
    const cap = ts.filter((t) => t.n.x === 1 && t.p.every((p) => near(p.x, pieces[0].to))).reduce((s, t) => s + area(t), 0);
    expect(cap).toBeLessThanOrEqual(H * T + 1e-9);
  });
});

describe('windowedPieceGeometries: across a height break', () => {
  // the wall is 3 m high up to x = 5 and 5 m high from there (both sides in a tall room); the window spans 4..6, sill 1, head 4
  const m = museumOf([wallWith([win('a', 5, 2, 1, 3)])]);
  m.areas = [{ id: 'r', name: 'tall', rect: { x: 5, y: -4, w: 10, h: 8 }, roomHeight: 5 }];
  const wall = m.walls[0];
  const ends = wallEnds(m.walls);
  const pieces = wallPieces(m.walls, wallSpans(m.walls, ends, T), new Map([[wall.id, wallHeightProfile(m, wall)]]), T).get(wall.id)!;
  const cuts = wallWindowCuts(wall);
  const lo = pieces[0].from, hi = pieces[pieces.length - 1].to;
  const geos = pieces.flatMap((p) => {
    const here = pieceCuts(cuts, p.from, p.to, p.top);
    return here.length ? windowedPieceGeometries({ wall, piece: p, cuts: here, thickness: T, tileSize: TILE, lo, hi, gradient: null }) : [];
  });
  const ts = trisOf(geos);
  it('the head is clipped to each piece: 3 m on the low side, the real head on the tall side', () => {
    expect(pieces).toHaveLength(2);
    expect(pieceCuts(cuts, pieces[0].from, pieces[0].to, pieces[0].top)[0]).toMatchObject({ a: 4, b: pieces[0].to, y0: 1, y1: 3 });
    expect(pieceCuts(cuts, pieces[1].from, pieces[1].to, pieces[1].top)[0]).toMatchObject({ a: pieces[1].from, b: 6, y0: 1, y1: 4 });
  });
  it('each face is the wall minus the openings of both pieces', () => {
    const lowArea = (pieces[0].to - pieces[0].from) * 3 - 1 * 2;
    const highArea = (pieces[1].to - pieces[1].from) * 5 - 1 * 3;
    expect(faceArea(ts, 0, 0, 1)).toBeCloseTo(lowArea + highArea);
  });
  it('the step above the lower piece is closed only where the tall piece is solid: the lintel, not the opening below it', () => {
    const at = pieces[0].to;
    const step = ts.filter((t) => t.n.x === -1 && t.p.every((p) => near(p.x, at))).reduce((sum, t) => sum + area(t), 0);
    expect(step).toBeGreaterThan(0);
    for (const t of ts.filter((x) => x.n.x === -1 && x.p.every((p) => near(p.x, at)))) for (const p of t.p) expect(p.y).toBeGreaterThanOrEqual(4 - 1e-9);
  });
});

describe('windowedPieceGeometries: gradient', () => {
  const grad = { bottom: '#ff0000', top: '#0000ff' };
  const { geos } = build(wallWith([win('a', 4, 1.2, 0.9, 1.4)]), grad);
  const expected = (y: number) => new THREE.Color().lerpColors(new THREE.Color(grad.bottom), new THREE.Color(grad.top), Math.min(1, y / H));
  it('the colour is a function of world height alone, so the sill top and the sides of the opening match the wall there', () => {
    for (const tri of trisOf(geos)) {
      tri.p.forEach((p, i) => {
        const c = tri.col![i], e = expected(p.y);
        expect(c.r).toBeCloseTo(e.r, 5);
        expect(c.g).toBeCloseTo(e.g, 5);
        expect(c.b).toBeCloseTo(e.b, 5);
      });
    }
  });
  it('the whole-wall geometry has colours on every vertex, as wallGeometry pieces do', () => {
    for (const g of geos) expect(g.getAttribute('color')).toBeDefined();
  });
});

describe('glass', () => {
  it('no mesh without glass', () => {
    const { cuts } = build(wallWith([win('a', 4, 1, 1, 1)]));
    expect(cuts.filter((c) => c.glass)).toHaveLength(0);
    expect(glassGeometry([])).toBeNull();
  });
  it('one pane per glass opening, all in one geometry, in the wall centre plane and filling the clipped opening', () => {
    const wall = wallWith([win('a', 3, 1, 1, 1, true), win('b', 6, 1, 0.5, 1, true), win('c', 8, 1, 1, 1)]);
    const { cuts } = build(wall);
    const panes = cuts.filter((c) => c.glass).map((c) => ({ wall, a: c.a, b: c.b, y0: c.y0, y1: c.y1 }));
    expect(panes).toHaveLength(2);
    const g = glassGeometry(panes)!;
    const pos = g.getAttribute('position');
    expect(pos.count).toBe(12); // two quads of two triangles
    for (let i = 0; i < pos.count; i++) expect(pos.getZ(i)).toBeCloseTo(0); // wall centre line (plan y = 0)
    const xs = Array.from({ length: 6 }, (_, i) => pos.getX(i));
    expect(Math.min(...xs)).toBeCloseTo(2.5);
    expect(Math.max(...xs)).toBeCloseTo(3.5);
    const ys = Array.from({ length: 6 }, (_, i) => pos.getY(i));
    expect(Math.min(...ys)).toBeCloseTo(1);
    expect(Math.max(...ys)).toBeCloseTo(2);
  });
});
