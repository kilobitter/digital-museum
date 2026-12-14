import { describe, expect, it } from 'vitest';
import type { Area, Museum, Wall } from '../shared/museum';
import { defaultMuseum } from '../shared/validate';
import { computeFloorBounds } from './collision';
import { computeInside, type InsidePlan } from './inside';

const T = 0.2;
const wall = (id: string, ax: number, ay: number, bx: number, by: number): Wall => ({ id, a: { x: ax, y: ay }, b: { x: bx, y: by } });
const area = (id: string, x: number, y: number, w: number, h: number, extra: Partial<Area> = {}): Area => ({ id, name: id, rect: { x, y, w, h }, floor: { color: '#fff', tileSize: 1 }, ...extra });

function museumWith(walls: Wall[], areas: Area[] = [], spawn = { x: 2, y: 2 }): Museum {
  const m = defaultMuseum();
  m.settings.wallThickness = T;
  m.settings.spawn = { ...spawn, yawDeg: 0 };
  m.walls = walls;
  m.areas = areas;
  return m;
}
const rectOf = (m: Museum) => {
  const b = computeFloorBounds(m, 2);
  return { x: b.minX, y: b.minY, w: b.maxX - b.minX, h: b.maxY - b.minY };
};
const plan = (m: Museum) => computeInside(m, rectOf(m));
const room = (x0: number, y0: number, x1: number, y1: number, id = 'r'): Wall[] => [
  wall(`${id}n`, x0, y0, x1, y0), wall(`${id}e`, x1, y0, x1, y1), wall(`${id}s`, x1, y1, x0, y1), wall(`${id}w`, x0, y1, x0, y0),
];
const area2 = (p: InsidePlan) => p.rects.reduce((s, r) => s + r.w * r.h, 0);
const disjoint = (p: InsidePlan) => {
  for (let i = 0; i < p.rects.length; i++) for (let j = i + 1; j < p.rects.length; j++) {
    const a = p.rects[i], b = p.rects[j];
    const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    if (ox > 1e-9 && oy > 1e-9) return false;
  }
  return true;
};

describe('computeInside: closed rooms', () => {
  it('a square room is inside including the wall thickness, at off-grid coordinates', () => {
    const m = museumWith(room(0.37, 0.37, 4.13, 4.13), [], { x: 2, y: 2 });
    const p = plan(m);
    expect(p.fallback).toBe(false);
    expect(p.rects).toHaveLength(1);
    const r = p.rects[0];
    expect(r.x).toBeCloseTo(0.37 - T / 2, 6);
    expect(r.y).toBeCloseTo(0.37 - T / 2, 6);
    expect(r.x + r.w).toBeCloseTo(4.13 + T / 2, 6);
    expect(r.y + r.h).toBeCloseTo(4.13 + T / 2, 6);
    expect(p.contains({ x: 2, y: 2 })).toBe(true);
    expect(p.contains({ x: 0.3, y: 2 })).toBe(true); // under the wall
    expect(p.contains({ x: 0.2, y: 2 })).toBe(false); // past the outer face
    expect(p.contains({ x: 4.3, y: 2 })).toBe(false);
    expect(p.contains({ x: 4.2, y: 2 })).toBe(true);
    expect(p.contains({ x: -50, y: 2 })).toBe(false);
  });
  it('an L-shaped room: the notch is outside', () => {
    const outline: [number, number][] = [[0, 0], [6, 0], [6, 3], [3, 3], [3, 6], [0, 6]];
    const walls = outline.map(([x, y], i) => { const [bx, by] = outline[(i + 1) % outline.length]; return wall(`l${i}`, x, y, bx, by); });
    const p = plan(museumWith(walls, [], { x: 1, y: 1 }));
    expect(p.fallback).toBe(false);
    expect(p.contains({ x: 1, y: 5 })).toBe(true);
    expect(p.contains({ x: 5, y: 1 })).toBe(true);
    expect(p.contains({ x: 4.5, y: 4.5 })).toBe(false); // the notch
    expect(p.contains({ x: 3, y: 3 })).toBe(true); // the wall corner
    expect(area2(p)).toBeCloseTo(6.2 * 6.2 - 3 * 3, 6); // the notch is 3 x 3 beyond the wall faces
    expect(disjoint(p)).toBe(true);
  });
});

describe('computeInside: areas', () => {
  const closed = () => room(0, 0, 4, 4);
  it('a terrace area touching the building is inside, exactly its rect', () => {
    const p = plan(museumWith(closed(), [area('t', 4.1, 1, 1.5, 2)], { x: 2, y: 2 }));
    expect(p.contains({ x: 4.15, y: 1.5 })).toBe(true);
    expect(p.contains({ x: 5.59, y: 2.9 })).toBe(true);
    expect(p.contains({ x: 5.61, y: 2 })).toBe(false);
    expect(p.contains({ x: 5, y: 0.99 })).toBe(false);
    expect(p.contains({ x: 5, y: 3.01 })).toBe(false);
    expect(area2(p)).toBeCloseTo(4.2 * 4.2 + 1.5 * 2, 6);
    expect(disjoint(p)).toBe(true);
  });
  it('an area floating free of any wall is inside', () => {
    const p = plan(museumWith(closed(), [area('f', 10, 10, 2, 2)], { x: 2, y: 2 }));
    expect(p.contains({ x: 11, y: 11 })).toBe(true);
    expect(p.contains({ x: 9.9, y: 11 })).toBe(false);
    expect(p.contains({ x: 12.1, y: 11 })).toBe(false);
  });
  it('a gap between two areas that is not walled is outside', () => {
    const p = plan(museumWith(closed(), [area('a', 5, 0, 2, 4), area('b', 8, 0, 2, 4)], { x: 2, y: 2 }));
    expect(p.contains({ x: 6, y: 2 })).toBe(true);
    expect(p.contains({ x: 7.5, y: 2 })).toBe(false);
    expect(p.contains({ x: 9, y: 2 })).toBe(true);
  });
  it('areas of any kind count (ceiling, open sky, roomHeight only)', () => {
    const areas = [area('a', 5, 0, 1, 1, { floor: undefined, ceiling: { color: '#fff', tileSize: 1 } }), area('b', 7, 0, 1, 1, { floor: undefined, openSky: true }), area('c', 9, 0, 1, 1, { floor: undefined, roomHeight: 5 })];
    const p = plan(museumWith(closed(), areas, { x: 2, y: 2 }));
    for (const x of [5.5, 7.5, 9.5]) expect(p.contains({ x, y: 0.5 })).toBe(true);
    expect(p.contains({ x: 6.5, y: 0.5 })).toBe(false);
  });
  it('areas block the flood like walls: a covered entrance keeps the room enclosed', () => {
    const open = [wall('n', 0, 0, 4, 0), wall('e', 4, 0, 4, 1.5), wall('e2', 4, 2.5, 4, 4), wall('s', 4, 4, 0, 4), wall('w', 0, 4, 0, 0)];
    const gap = plan(museumWith(open, [], { x: 2, y: 2 }));
    expect(gap.fallback).toBe(true);
    expect(gap.reason).toBe('spawn');
    expect(gap.rects).toEqual([rectOf(museumWith(open))]);
    expect(gap.contains({ x: -30, y: -30 })).toBe(true);
    expect(gap.outsideSpans({ x: 0, y: 0 }, { x: 1, y: 0 }, 0, 5)).toEqual([]);
    const covered = plan(museumWith(open, [area('door', 4, 1.5, 1, 1)], { x: 2, y: 2 }));
    expect(covered.fallback).toBe(false);
    expect(covered.contains({ x: 2, y: 2 })).toBe(true);
    expect(covered.contains({ x: 4.5, y: 2 })).toBe(true);
    expect(covered.contains({ x: 4.5, y: 1.2 })).toBe(false);
  });
  it('a walled courtyard with an open-sky area is inside', () => {
    const m = museumWith(room(0, 0, 8, 4), [area('yard', 5, 1, 2, 2, { openSky: true })], { x: 1, y: 2 });
    const p = plan(m);
    expect(p.contains({ x: 6, y: 2 })).toBe(true);
  });
  it('the spawn on a wall counts as inside; an area poking out of the bounds is inside', () => {
    const m = museumWith(room(0, 0, 4, 4), [area('far', 20, 20, 3, 3)], { x: 0, y: 2 });
    const p = plan(m);
    expect(p.fallback).toBe(false);
    expect(p.contains({ x: 21, y: 21 })).toBe(true);
    expect(p.contains({ x: 19, y: 21 })).toBe(false);
  });
});

describe('computeInside: diagonal walls', () => {
  // A diamond room.
  const diamond = (t = T) => {
    const c: [number, number][] = [[5, 0], [10, 5], [5, 10], [0, 5]];
    const walls = c.map(([x, y], i) => { const [bx, by] = c[(i + 1) % 4]; return wall(`d${i}`, x, y, bx, by); });
    return { walls, t };
  };
  it('is enclosed, with no gap on the inner face and at most 0.04 m past the outer face', () => {
    const { walls } = diamond();
    const m = museumWith(walls, [], { x: 5, y: 5 });
    const p = plan(m);
    expect(p.fallback).toBe(false);
    // distance from a plan point to the diamond's outline (inside-out signed along the wall normals)
    const half = T / 2;
    const segDist = (x: number, y: number) => Math.min(...walls.map((w) => {
      const dx = w.b.x - w.a.x, dy = w.b.y - w.a.y;
      const t = Math.min(1, Math.max(0, ((x - w.a.x) * dx + (y - w.a.y) * dy) / (dx * dx + dy * dy)));
      return Math.hypot(x - (w.a.x + dx * t), y - (w.a.y + dy * t));
    }));
    let worstOver = 0, gaps = 0, shortfall = 0;
    for (let x = -1; x <= 11; x += 0.013) for (let y = -1; y <= 11; y += 0.013) {
      const inside = p.contains({ x, y });
      const roomSide = Math.abs(x - 5) + Math.abs(y - 5) <= 5; // within the diamond's centre line
      const d = segDist(x, y);
      if (roomSide && !inside) gaps++; // the room and the inner half of the wall must be inside
      if (!roomSide && !inside) shortfall = Math.max(shortfall, half - d); // hidden under the outer half of the wall
      if (!roomSide && d > half && inside) worstOver = Math.max(worstOver, d - half); // past the outer face
    }
    expect(gaps).toBe(0);
    expect(worstOver).toBeLessThanOrEqual(0.04);
    expect(shortfall).toBeLessThanOrEqual(0.04);
  });
  it('a thin diagonal wall still closes the room', () => {
    const { walls } = diamond();
    const m = museumWith(walls, [], { x: 5, y: 5 });
    m.settings.wallThickness = 0.05;
    const p = computeInside(m, rectOf(m));
    expect(p.fallback).toBe(false);
    expect(p.contains({ x: -1, y: 5 })).toBe(false);
  });
});

describe('InsidePlan.outsideSpans', () => {
  it('lists where a line is outside', () => {
    const p = plan(museumWith(room(0, 0, 4, 4)));
    expect(p.outsideSpans({ x: -3, y: 2 }, { x: 1, y: 0 }, 0, 10)).toEqual([[0, expect.closeTo(2.9, 6)], [expect.closeTo(7.1, 6), 10]]);
    expect(p.outsideSpans({ x: 1, y: 1 }, { x: 1, y: 0 }, 0, 2)).toEqual([]);
    expect(p.outsideSpans({ x: -1, y: -1 }, { x: 1, y: 1 }, 0, 10).length).toBe(2); // diagonal line
  });
});

describe('computeInside: performance', () => {
  // 100 x 60 m: 20 x 12 cells of 5 m, walls on every cell edge (axis-aligned), about 500 wall segments.
  function bigMuseum() {
    const walls: Wall[] = [];
    let n = 0;
    for (let i = 0; i <= 20; i++) for (let j = 0; j < 12; j++) walls.push(wall(`v${n++}`, i * 5, j * 5, i * 5, j * 5 + 5));
    for (let j = 0; j <= 12; j++) for (let i = 0; i < 20; i++) walls.push(wall(`h${n++}`, i * 5, j * 5, i * 5 + 5, j * 5));
    // every wall on its own grid line (jitter): the worst case for the grid
    walls.forEach((w, k) => { const o = k * 0.0007; if (w.a.x === w.b.x) { w.a.x += o; w.b.x += o; } else { w.a.y += o; w.b.y += o; } });
    return museumWith(walls, [], { x: 2.5, y: 2.5 });
  }
  it('500 walls in well under 150 ms', () => {
    const m = bigMuseum();
    expect(m.walls.length).toBeGreaterThan(500);
    computeInside(m, rectOf(m)); // warm up
    const t0 = performance.now();
    const p = computeInside(m, rectOf(m));
    const ms = performance.now() - t0;
    console.log(`computeInside 500 walls: ${ms.toFixed(1)} ms, ${p.rects.length} rects`);
    expect(p.fallback).toBe(false);
    expect(ms).toBeLessThan(150);
    expect(p.rects.length).toBeLessThan(600);
    expect(disjoint(p)).toBe(true);
  });
});
