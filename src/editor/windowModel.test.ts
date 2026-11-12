import { describe, expect, it } from 'vitest';
import type { Museum, Vec2, Wall, WallWindow, Work } from '../shared/museum';
import { defaultMuseum, parseMuseum } from '../shared/validate';
import { cutDoorTarget, cutDoorway, findDoorTarget } from './doorway';
import { hitTest, windowAt } from './hit';
import { mergeMuseum } from './importMerge';
import { EMPTY_SEL, deleteSelection, duplicateSelection, fromSelection, moveSelection, singleOf, toggleItem } from './multiSelect';
import {
  addMedia, computeWarnings, fillWall, findHangTarget, flipWork, hangWork, moveWall, setWallFinish, setWorkT, setWorkWidth, tryEditWork, updateWork,
} from './model';
import {
  WINDOW_DEFAULTS, deleteWindow, findWindow, findWindowTarget, placeWindow, planWindowTarget, sanitizeWindowOptions, tryEditWindow, windowConflict, windowEndMargin,
} from './windowModel';

const wall = (id: string, ax: number, ay: number, bx: number, by: number, windows?: WallWindow[]): Wall => ({ id, a: { x: ax, y: ay }, b: { x: bx, y: by }, ...(windows ? { windows } : {}) });
const win = (id: string, t: number, width = 1.2, sill = 0.9, height = 1.4, glass?: true): WallWindow => ({ id, t, width, sill, height, ...(glass ? { glass } : {}) });
const hit = (m: Museum, p: Vec2) => hitTest(m, p, 0.1, null);
const IMG = { kind: 'image' as const, file: 'media/a.png', name: 'a.png', width: 1000, height: 500 }; // aspect 2:1

/** One 10 m wall 'a' (and optional extra walls) with one image in the library. */
function museumOf(walls: Wall[], works: Work[] = []): Museum {
  const m = defaultMuseum();
  const r = addMedia(m, IMG);
  return { ...r.museum, walls, works: works.map((w) => ({ ...w, mediaId: r.id })) };
}
const painting = (id: string, wallId: string, t: number, o: Partial<Work> = {}): Work => ({ id, mediaId: '', wallId, side: 1, t, centerHeight: 1.5, width: 1, ...o });
const place = (m: Museum, wallId: string, t: number, o: Partial<typeof WINDOW_DEFAULTS> = {}) => {
  const target = planWindowTarget(m, wallId, t, { ...WINDOW_DEFAULTS, ...o })!;
  return placeWindow(m, target, { ...WINDOW_DEFAULTS, ...o });
};
const windowsOf = (m: Museum, wallId: string) => m.walls.find((w) => w.id === wallId)?.windows;

describe('options', () => {
  it('sanitize clamps to the limits and falls back on bad numbers', () => {
    expect(sanitizeWindowOptions({ width: 99, sill: -1, height: 0.01, glass: true })).toEqual({ width: 6, sill: 0, height: 0.3, glass: true });
    expect(sanitizeWindowOptions({ width: NaN })).toEqual(WINDOW_DEFAULTS);
    expect(sanitizeWindowOptions({ width: 0.1 }).width).toBe(0.3);
  });
});

describe('placing a window', () => {
  const m = museumOf([wall('a', 0, 0, 10, 0)]);
  it('puts a window where asked, with an id unique on its wall, and nothing else changes', () => {
    const r = place(m, 'a', 4);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(windowsOf(r.museum, 'a')).toEqual([{ id: expect.stringMatching(/^win-/), t: 4, width: 1.2, sill: 0.9, height: 1.4 }]);
    expect(r.placed).toHaveLength(1);
    expect(r.skipped).toBe(0);
    expect(m.walls[0].windows).toBeUndefined(); // the input is not mutated
    expect(parseMuseum(JSON.parse(JSON.stringify(r.museum))).ok).toBe(true);
  });
  it('glass is stored as true and an open window has no glass field', () => {
    const g = place(m, 'a', 4, { glass: true });
    if (g.ok) expect(windowsOf(g.museum, 'a')![0].glass).toBe(true);
    const o = place(m, 'a', 4, { glass: false });
    if (o.ok) expect('glass' in windowsOf(o.museum, 'a')![0]).toBe(false);
  });
  it('slides inside the wall so the opening keeps the end margin from each end', () => {
    const margin = windowEndMargin(m);
    expect(margin).toBeCloseTo(0.15);
    const lo = place(m, 'a', 0.1);
    const hi = place(m, 'a', 9.95);
    if (!lo.ok || !hi.ok) throw new Error('expected placement');
    expect(windowsOf(lo.museum, 'a')![0].t).toBeCloseTo(0.15 + 0.6);
    expect(windowsOf(hi.museum, 'a')![0].t).toBeCloseTo(10 - 0.15 - 0.6);
  });
  it('a thick wall asks for more margin: half the thickness plus 5 cm', () => {
    const thick = { ...m, settings: { ...m.settings, wallThickness: 0.6 } };
    expect(windowEndMargin(thick)).toBeCloseTo(0.35);
  });
  it('clamps the top to the wall top, then moves the sill down so the height still fits', () => {
    const r = place(m, 'a', 5, { sill: 2.5, height: 1.4 });
    if (!r.ok) throw new Error('expected placement');
    const w = windowsOf(r.museum, 'a')![0];
    expect(w.height).toBeCloseTo(1.4);
    expect(w.sill).toBeCloseTo(1.6);
    expect(w.sill + w.height).toBeCloseTo(3);
  });
  it('a window taller than the wall is cut to the wall height with the sill at the floor', () => {
    const r = place(m, 'a', 5, { sill: 1, height: 5 });
    if (!r.ok) throw new Error('expected placement');
    expect(windowsOf(r.museum, 'a')![0]).toMatchObject({ sill: 0, height: 3 });
  });
  it('under a lower room height the top follows the lowest wall top over the span', () => {
    const low = { ...m, areas: [{ id: 'r', name: 'low', rect: { x: 6, y: -3, w: 6, h: 6 }, roomHeight: 2.2 }] };
    const high = place(low, 'a', 8, { sill: 1, height: 1.4 });
    // both sides low from x = 6: the wall top is 2.2 there? the area covers both sides, so the wall is 2.2 high
    if (!high.ok) throw new Error('expected placement');
    const w = windowsOf(high.museum, 'a')![0];
    expect(w.sill + w.height).toBeLessThanOrEqual(2.2 + 1e-9);
  });
  it('is refused with a reason when the wall is too short', () => {
    const short = museumOf([wall('a', 0, 0, 1.2, 0)]);
    const r = place(short, 'a', 0.6);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/too short/);
  });
  it('is refused over a painting on the other face, and over one on the same face (the opening cuts both)', () => {
    for (const side of [1, -1] as const) {
      const withWork = museumOf([wall('a', 0, 0, 10, 0)], [painting('k', 'a', 4, { side })]);
      const r = place(withWork, 'a', 4);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.reason).toMatch(/painting/);
    }
  });
  it('a painting beside the window, or just above or below it, does not block it', () => {
    const near = museumOf([wall('a', 0, 0, 10, 0)], [painting('k', 'a', 4, { width: 1, centerHeight: 0.4 }), painting('j', 'a', 7)]);
    // k: image 1 x 0.5, centre 0.4: top = 0.4 + 0.25 + 0.02 = 0.67 < sill 0.9
    expect(place(near, 'a', 4).ok).toBe(true);
  });
  it('is refused over another window', () => {
    const one = place(m, 'a', 4);
    if (!one.ok) throw new Error('expected placement');
    const r = place(one.museum, 'a', 4.5);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/window/);
    expect(place(one.museum, 'a', 5.4).ok).toBe(true); // 4.6 + 0.6 touches
  });
  it('finds the wall under the cursor with the centre snapped to 0.05 m, the same reach as the Door tool', () => {
    const t = findWindowTarget(m, { x: 3.62, y: 0.2 }, 0.1, WINDOW_DEFAULTS)!;
    expect(t.wallId).toBe('a');
    expect(t.centreT).toBeCloseTo(3.6);
    expect(findWindowTarget(m, { x: 3, y: 2 }, 0.1, WINDOW_DEFAULTS)).toBeNull();
    const door = findDoorTarget(m, { x: 3.62, y: 0.2 }, 0.1, 1.2)!;
    expect(door.wallId).toBe(t.wallId);
  });
});

describe('back-to-back walls', () => {
  // two rooms sharing a line: wall 'a' (y = 0) and wall 'b' (y = 0.2), the same direction, 4 m long
  const m = museumOf([wall('a', 0, 0, 4, 0), wall('b', 0, 0.2, 4, 0.2)]);
  it('a matching window goes into each partner wall', () => {
    const r = place(m, 'a', 2, { glass: true });
    if (!r.ok) throw new Error('expected placement');
    expect(r.placed.map((p) => p.wallId)).toEqual(['a', 'b']);
    expect(windowsOf(r.museum, 'a')![0]).toMatchObject({ t: 2, width: 1.2, sill: 0.9, height: 1.4, glass: true });
    expect(windowsOf(r.museum, 'b')![0]).toMatchObject({ t: 2, width: 1.2, sill: 0.9, height: 1.4, glass: true });
  });
  it('an opposite-direction partner gets its own t, measured from its own a', () => {
    const rev = museumOf([wall('a', 0, 0, 4, 0), wall('b', 4, 0.2, 0, 0.2)]);
    const r = place(rev, 'a', 1);
    if (!r.ok) throw new Error('expected placement');
    expect(windowsOf(r.museum, 'b')![0].t).toBeCloseTo(3);
  });
  it('a blocked partner is skipped and counted; the main window is still placed', () => {
    const blocked = { ...m, works: [painting('k', 'b', 2, { mediaId: m.media[0].id })] };
    const r = place(blocked, 'a', 2);
    if (!r.ok) throw new Error('expected placement');
    expect(r.skipped).toBe(1);
    expect(windowsOf(r.museum, 'a')).toHaveLength(1);
    expect(windowsOf(r.museum, 'b')).toBeUndefined();
  });
  it('a blocked main window places nothing, partners included', () => {
    const blocked = { ...m, works: [painting('k', 'a', 2, { mediaId: m.media[0].id })] };
    const r = place(blocked, 'a', 2);
    expect(r.ok).toBe(false);
    const t = planWindowTarget(blocked, 'a', 2, WINDOW_DEFAULTS)!;
    expect(t.main.win).toBeNull();
    expect(t.partners).toHaveLength(0);
  });
  it('a partner whose end margin would push the window sideways is skipped, not misaligned', () => {
    const shortB = museumOf([wall('a', 0, 0, 4, 0), wall('b', 0, 0.2, 2.2, 0.2)]);
    const r = place(shortB, 'a', 2);
    if (!r.ok) throw new Error('expected placement');
    expect(r.skipped).toBe(1);
    expect(windowsOf(r.museum, 'b')).toBeUndefined();
  });
});

describe('editing a window', () => {
  const base = museumOf([wall('a', 0, 0, 10, 0, [win('w1', 3), win('w2', 7)])], [painting('k', 'a', 5, { width: 1 })]);
  it('moving along the wall clamps at the end margins', () => {
    const r = tryEditWindow(base, 'a', 'w1', { t: -3 });
    expect(r.ok).toBe(true);
    if (r.ok) expect(findWindow(r.museum, 'a', 'w1')!.t).toBeCloseTo(0.75);
    const far = tryEditWindow(base, 'a', 'w2', { t: 99 });
    if (far.ok) expect(findWindow(far.museum, 'a', 'w2')!.t).toBeCloseTo(9.25);
    else throw new Error('expected a move');
  });
  it('a move onto a painting or another window is refused with the reason, and the museum is not changed', () => {
    const onPainting = tryEditWindow(base, 'a', 'w1', { t: 4.9 });
    expect(onPainting).toEqual({ ok: false, reason: expect.stringMatching(/painting/) });
    const onWindow = tryEditWindow(base, 'a', 'w1', { t: 6.5 });
    expect(onWindow).toEqual({ ok: false, reason: expect.stringMatching(/window/) });
  });
  it('a drag keeps the last valid position: a refused step changes nothing, the next free one is taken', () => {
    // the painting's frame is 4.48..5.52; a 1.2 m window centred at 3.8 reaches 4.4 (free), at 3.9 reaches 4.5 (overlap)
    let cur = base;
    const steps: [number, boolean][] = [[3.5, true], [3.8, true], [3.9, false], [4.2, false], [3.6, true]];
    for (const [t, ok] of steps) {
      const r = tryEditWindow(cur, 'a', 'w1', { t });
      expect(r.ok).toBe(ok);
      if (r.ok) cur = r.museum;
      if (t === 4.2) expect(findWindow(cur, 'a', 'w1')!.t).toBeCloseTo(3.8); // still where the last accepted step left it
    }
    expect(findWindow(cur, 'a', 'w1')!.t).toBeCloseTo(3.6);
  });
  it('width and glass edits keep the rest; glass false removes the field', () => {
    const g = tryEditWindow(base, 'a', 'w1', { glass: true });
    if (!g.ok) throw new Error('expected edit');
    expect(findWindow(g.museum, 'a', 'w1')!.glass).toBe(true);
    const o = tryEditWindow(g.museum, 'a', 'w1', { glass: false });
    if (!o.ok) throw new Error('expected edit');
    expect('glass' in findWindow(o.museum, 'a', 'w1')!).toBe(false);
  });
  it('limits clamp: width 0.3-6, sill up to the wall top minus 0.3, height up to the wall top', () => {
    const lone = museumOf([wall('a', 0, 0, 10, 0, [win('w2', 5)])]);
    const edit = (patch: Parameters<typeof tryEditWindow>[3]) => {
      const r = tryEditWindow(lone, 'a', 'w2', patch);
      if (!r.ok) throw new Error(r.reason);
      return findWindow(r.museum, 'a', 'w2')!;
    };
    expect(edit({ width: 40 }).width).toBe(6);
    expect(edit({ width: 0.01 }).width).toBe(0.3);
    const s = edit({ sill: 9 });
    expect(s.sill).toBeCloseTo(2.7);
    expect(s.height).toBeCloseTo(0.3);
    expect(edit({ sill: -4 }).sill).toBe(0);
    expect(edit({ height: 9 }).height).toBeCloseTo(3 - 0.9);
    expect(edit({ height: 0.01 }).height).toBeCloseTo(0.3);
  });
  it('an edit that would overlap is refused: a wider window onto a neighbour, a taller one onto a painting', () => {
    expect(tryEditWindow(base, 'a', 'w1', { width: 6 }).ok).toBe(false);
    const high = museumOf([wall('a', 0, 0, 10, 0, [win('w1', 5, 1.2, 1.9, 0.5)])], [painting('k', 'a', 5, { centerHeight: 0.8 })]);
    expect(tryEditWindow(high, 'a', 'w1', { sill: 0.9 }).ok).toBe(false); // lowers onto the painting's top (0.8 + 0.27 = 1.07)
  });
  it('deleting the last window removes the windows field altogether', () => {
    const one = museumOf([wall('a', 0, 0, 10, 0, [win('w1', 3)])]);
    const gone = deleteWindow(one, 'a', 'w1');
    expect('windows' in gone.walls[0]).toBe(false);
    expect(JSON.stringify(gone)).not.toContain('windows');
    expect(deleteWindow(base, 'a', 'w1').walls[0].windows!.map((w) => w.id)).toEqual(['w2']);
  });
  it('windowConflict names the blocker', () => {
    expect(windowConflict(base, base.walls[0], win('n', 5))).toMatch(/painting/);
    expect(windowConflict(base, base.walls[0], win('n', 7.5))).toMatch(/window/);
    expect(windowConflict(base, base.walls[0], win('n', 7.5), 'w2')).toBeNull(); // ignoring itself
  });
});

describe('paintings and windows', () => {
  const m = museumOf([wall('a', 0, 0, 10, 0, [win('w1', 5, 1.2, 0.9, 1.4)])]);
  const image = m.media[0].id;
  const target = (t: number, side: 1 | -1 = 1) => ({ wallId: 'a', side, t, point: { x: t, y: 0 } });

  it('hangWork refuses a spot over the window, on either face, and allows a clear one', () => {
    expect(hangWork(m, image, target(5))).toBeNull();
    expect(hangWork(m, image, target(5, -1))).toBeNull();
    expect(hangWork(m, image, target(2))).not.toBeNull();
  });
  it('hang near the window: the frame margin counts', () => {
    // default width 1 (image 1 x 0.5), centre height 1.5: it hangs 0.02 beyond the image
    expect(hangWork(m, image, target(5 + 0.6 + 0.5 + 0.02 - 0.001))).toBeNull();
    expect(hangWork(m, image, target(5 + 0.6 + 0.5 + 0.02 + 0.001))).not.toBeNull();
  });
  it('fillWall skips the slots a window takes and says how many were hung', () => {
    const r = fillWall(m, 'a', { side: 1, width: 1, gap: 0.5, centerHeight: 1.5 }, () => 0.1);
    if (!r.ok) throw new Error(r.reason);
    const free = fillWall({ ...m, walls: [{ ...m.walls[0], windows: undefined }] }, 'a', { side: 1, width: 1, gap: 0.5, centerHeight: 1.5 }, () => 0.1);
    if (!free.ok) throw new Error('expected a fill');
    expect(r.count).toBeLessThan(free.count);
    expect(r.museum.works).toHaveLength(r.count);
    for (const k of r.museum.works) expect(Math.abs(k.t - 5) - (k.width / 2 + 0.6 + 0.02)).toBeGreaterThanOrEqual(-1e-6); // none over the opening, frame included
  });
  it('fillWall with every slot taken by windows reports it', () => {
    const wide = museumOf([wall('a', 0, 0, 3, 0, [win('w1', 1.5, 2.8, 0, 3)])]);
    const r = fillWall(wide, 'a', { side: 1, width: 1, gap: 0.5, centerHeight: 1.5 }, () => 0.1);
    expect(r.ok).toBe(false);
  });
  it('setWorkT, setWorkWidth, centre height and a swapped painting are refused when they would cover the window; the museum comes back unchanged', () => {
    const w = museumOf([wall('a', 0, 0, 10, 0, [win('w1', 5, 1.2, 0.9, 1.4)])], [painting('k', 'a', 2, { width: 1 })]);
    expect(setWorkT(w, 'k', 5)).toBe(w);
    expect(setWorkT(w, 'k', 3).works[0].t).toBe(3);
    expect(setWorkWidth(w, 'k', 7)).toBe(w); // from 1.5..2.5 to 2 +- 3.5 reaches the window
    const up = { ...w, walls: [{ ...w.walls[0], windows: [win('w1', 2, 1.2, 2, 0.5)] }] }; // window above the painting (2..2.5)
    expect(updateWork(up, 'k', { centerHeight: 2.2 })).toBe(up);
    expect(updateWork(up, 'k', { centerHeight: 1.6 })).not.toBe(up);
    const r = tryEditWork(w, 'k', { t: 5 });
    expect(r).toEqual({ ok: false, reason: expect.stringMatching(/window/) });
  });
  it('flipping to the other face is never blocked (the opening cuts both faces, so nothing changes)', () => {
    const w = museumOf([wall('a', 0, 0, 10, 0, [win('w1', 2, 1.2, 2, 0.5)])], [painting('k', 'a', 5)]);
    expect(flipWork(w, 'k').works[0].side).toBe(-1);
  });
  it('a work that already overlaps (an old file) can still be changed in ways that stay clear, and unrelated edits are never blocked', () => {
    const old = museumOf([wall('a', 0, 0, 10, 0, [win('w1', 5)])], [painting('k', 'a', 5)]);
    expect(updateWork(old, 'k', { hideLabel: true }).works[0].hideLabel).toBe(true);
    expect(setWorkT(old, 'k', 2).works[0].t).toBe(2);
  });
  it('hang click uses findHangTarget unchanged', () => {
    expect(findHangTarget(m, { x: 2, y: 0.3 })!.wallId).toBe('a');
  });
});

describe('doorways', () => {
  const m = museumOf([wall('a', 0, 0, 10, 0, [win('w1', 1.5), win('w2', 5), win('w3', 8.5, 1.4, 0, 2)])]);
  it('windows on either side stay with their piece (t re-based on the second), and a window in the gap is removed and returned', () => {
    const r = cutDoorway(m, 'a', 5, 1.2);
    if (!r.ok) throw new Error(r.reason);
    const [first, second] = r.museum.walls;
    expect(first.windows).toEqual([win('w1', 1.5)]);
    expect(second.windows).toHaveLength(1);
    expect(second.windows![0]).toMatchObject({ id: 'w3', width: 1.4, sill: 0, height: 2 });
    expect(second.windows![0].t).toBeCloseTo(2.9);
    expect(r.removedWindows.map((w) => w.id)).toEqual(['w2']);
  });
  it('a piece without windows has no windows field; a window on the first piece only', () => {
    const only = museumOf([wall('a', 0, 0, 10, 0, [win('w1', 1.5)])]);
    const r = cutDoorway(only, 'a', 6, 1.2);
    if (!r.ok) throw new Error(r.reason);
    expect(r.museum.walls[0].windows).toEqual([win('w1', 1.5)]);
    expect('windows' in r.museum.walls[1]).toBe(false);
    expect(r.removedWindows).toEqual([]);
  });
  it('a window touching the gap edge is removed', () => {
    const touching = museumOf([wall('a', 0, 0, 10, 0, [win('w1', 4.2, 1.2)])]); // 3.6..4.8 against gap 4.4..5.6
    const r = cutDoorway(touching, 'a', 5, 1.2);
    if (!r.ok) throw new Error(r.reason);
    expect(r.removedWindows).toHaveLength(1);
  });
  it('the door tool reports windows removed in the partner walls too', () => {
    const two = museumOf([wall('a', 0, 0, 10, 0, [win('w1', 5)]), wall('b', 0, 0.2, 10, 0.2, [win('w9', 5)])]);
    const target = findDoorTarget(two, { x: 5, y: 0.1 }, 0.2, 1.2)!;
    const r = cutDoorTarget(two, target, 1.2);
    if (!r.ok) throw new Error(r.reason);
    expect(r.removedWindows).toHaveLength(2);
  });
});

describe('walls carry their windows', () => {
  const m = museumOf([wall('a', 0, 0, 10, 0, [win('w1', 3, 1.2, 0.9, 1.4, true)])]);
  it('move, finish and rotate keep them', () => {
    expect(moveWall(m, 'a', { x: 1, y: 1 }).walls[0].windows).toEqual(m.walls[0].windows);
    expect(setWallFinish(m, 'a', { color: '#ff0000', tileSize: 1 }).walls[0].windows).toEqual(m.walls[0].windows);
    expect(moveSelection(m, { ...EMPTY_SEL, walls: ['a'] }, { x: 1, y: 1 }).walls[0].windows).toEqual(m.walls[0].windows);
  });
  it('duplicating a wall copies its windows (same ids, separate objects) and the works', () => {
    const r = duplicateSelection(m, { ...EMPTY_SEL, walls: ['a'] }, { x: 0, y: 2 });
    const copy = r.museum.walls[1];
    expect(copy.id).not.toBe('a');
    expect(copy.windows).toEqual(m.walls[0].windows);
    expect(copy.windows![0]).not.toBe(m.walls[0].windows![0]);
  });
  it('duplicating a lone work along its wall is skipped when the copy would cover a window', () => {
    const w = museumOf([wall('a', 0, 0, 10, 0, [win('w1', 5)])], [painting('k', 'a', 2)]);
    expect(duplicateSelection(w, { ...EMPTY_SEL, works: ['k'] }, { x: 3, y: 0 }).museum.works).toHaveLength(1); // copy at 5 is over the window
    expect(duplicateSelection(w, { ...EMPTY_SEL, works: ['k'] }, { x: 1, y: 0 }).museum.works).toHaveLength(2);
  });
  it('importing a museum brings the windows of its walls along, as copies', () => {
    const host = museumOf([wall('h', 0, 0, 4, 0)]);
    const r = mergeMuseum(host, m, new Map(m.media.map((x) => [x.id, { file: 'media/n.png' }])));
    const imported = r.museum.walls[1];
    expect(imported.windows).toEqual(m.walls[0].windows);
    expect(imported.windows![0]).not.toBe(m.walls[0].windows![0]);
    expect('windows' in r.museum.walls[0]).toBe(false);
  });
  it('deleting a wall takes its windows with it; a selected window can be deleted alone', () => {
    const sel = { ...EMPTY_SEL, windows: [{ wallId: 'a', id: 'w1' }] };
    expect('windows' in deleteSelection(m, sel).walls[0]).toBe(false);
    expect(deleteSelection(m, { ...EMPTY_SEL, walls: ['a'] }).walls).toHaveLength(0);
  });
});

describe('selecting windows', () => {
  it('a window is a single selection, round-trips through MultiSel and toggles', () => {
    const s = fromSelection({ type: 'window', wallId: 'a', id: 'w1' });
    expect(singleOf(s, 'build')).toEqual({ type: 'window', wallId: 'a', id: 'w1' });
    expect(toggleItem(s, { kind: 'window', wallId: 'a', id: 'w1' }).windows).toEqual([]);
    expect(toggleItem(EMPTY_SEL, { kind: 'window', wallId: 'a', id: 'w1' }).windows).toEqual([{ wallId: 'a', id: 'w1' }]);
  });
  it('the Select tool hits a window inside its opening before the wall, and the wall elsewhere', () => {
    const m = museumOf([wall('a', 0, 0, 10, 0, [win('w1', 3, 1.2)])]);
    expect(hit(m, { x: 3.2, y: 0.05 })).toEqual({ type: 'window', wallId: 'a', id: 'w1' });
    expect(hit(m, { x: 2, y: 0.05 })).toEqual({ type: 'wall', id: 'a' });
    expect(hit(m, { x: 3.7, y: 0.05 })).toEqual({ type: 'wall', id: 'a' }); // just past the edge (3.6)
    expect(windowAt(m, { x: 3, y: 1.5 }, 0.1)).toBeNull(); // too far from the wall
  });
});

describe('warnings', () => {
  it('a window past the end of its wall and one above the wall top are reported with the window as target', () => {
    const m = museumOf([wall('a', 0, 0, 4, 0, [win('p', 3.8, 1.2), win('q', 1, 1, 2.5, 1)])]);
    const kinds = computeWarnings(m).map((w) => [w.kind, w.target]);
    expect(kinds).toContainEqual(['window-past-wall-end', { type: 'window', wallId: 'a', id: 'p' }]);
    expect(kinds).toContainEqual(['window-above-wall', { type: 'window', wallId: 'a', id: 'q' }]);
  });
  it('a window that fits gives none', () => {
    expect(computeWarnings(museumOf([wall('a', 0, 0, 10, 0, [win('p', 3)])])).filter((w) => w.kind.startsWith('window'))).toEqual([]);
  });
});
