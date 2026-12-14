import { describe, expect, it } from 'vitest';
import { defaultMuseum } from './validate';
import type { Wall, WallWindow } from './museum';
import { FRAME_MARGIN, paintingHitsWindow, paintingRect, rectsOverlap, windowRect, windowSpan, windowTopLimit, windowsOverlap } from './windows';

const win = (o: Partial<WallWindow> = {}): WallWindow => ({ id: 'w', t: 3, width: 1, sill: 1, height: 1, ...o });

describe('window and painting rectangles', () => {
  it('the opening runs t +- width/2 and sill..sill+height', () => {
    expect(windowSpan(win())).toEqual({ t0: 2.5, t1: 3.5 });
    expect(windowRect(win())).toEqual({ t0: 2.5, t1: 3.5, y0: 1, y1: 2 });
  });
  it('a painting counts with its frame: 0.02 m on every side', () => {
    expect(FRAME_MARGIN).toBe(0.02);
    const r = paintingRect({ t: 2, width: 1, centerHeight: 1.5 }, 0.6);
    expect(r.t0).toBeCloseTo(1.48);
    expect(r.t1).toBeCloseTo(2.52);
    expect(r.y0).toBeCloseTo(1.18);
    expect(r.y1).toBeCloseTo(1.82);
  });
});

describe('rectsOverlap', () => {
  const a = { t0: 0, t1: 1, y0: 0, y1: 1 };
  it('overlapping rectangles overlap', () => expect(rectsOverlap(a, { t0: 0.5, t1: 2, y0: 0.5, y1: 2 })).toBe(true));
  it('touching edges do not count, along or above', () => {
    expect(rectsOverlap(a, { t0: 1, t1: 2, y0: 0, y1: 1 })).toBe(false);
    expect(rectsOverlap(a, { t0: 0, t1: 1, y0: 1, y1: 2 })).toBe(false);
    expect(rectsOverlap(a, { t0: 1 - 1e-7, t1: 2, y0: 0, y1: 1 })).toBe(false); // within the 1e-6 tolerance
    expect(rectsOverlap(a, { t0: 1 - 1e-4, t1: 2, y0: 0, y1: 1 })).toBe(true);
  });
  it('disjoint in one direction is enough', () => expect(rectsOverlap(a, { t0: 0, t1: 1, y0: 5, y1: 6 })).toBe(false));
});

describe('paintingHitsWindow', () => {
  // window 2.5..3.5 x 1..2
  it('a painting whose frame edge just touches the opening is fine; one centimetre further in is not', () => {
    expect(paintingHitsWindow({ t: 1.98, width: 1, centerHeight: 1.5 }, 0.5, win())).toBe(false); // frame edge at 2.5: touches
    expect(paintingHitsWindow({ t: 1.99, width: 1, centerHeight: 1.5 }, 0.5, win())).toBe(true); // 1 cm into the opening, by the frame margin only
  });
  it('the frame margin counts: the image alone would clear the window', () => {
    // image edge at 2.495 (< 2.5), frame edge at 2.515
    expect(paintingHitsWindow({ t: 1.995, width: 1, centerHeight: 1.5 }, 0.5, win())).toBe(true);
  });
  it('a painting above or below the opening does not hit it', () => {
    expect(paintingHitsWindow({ t: 3, width: 1, centerHeight: 2.6 }, 0.5, win())).toBe(false);
    expect(paintingHitsWindow({ t: 3, width: 1, centerHeight: 0.4 }, 0.5, win())).toBe(false);
  });
});

describe('windowsOverlap', () => {
  it('overlaps along the wall, not when they only touch', () => {
    expect(windowsOverlap(win(), win({ t: 3.5 }))).toBe(true);
    expect(windowsOverlap(win(), win({ t: 4 }))).toBe(false);
    expect(windowsOverlap(win(), win({ t: 5 }))).toBe(false);
  });
});

describe('windowTopLimit', () => {
  it('is the lowest wall top over the span', () => {
    const m = defaultMuseum();
    const wall: Wall = { id: 'w', a: { x: 0, y: 0 }, b: { x: 10, y: 0 } };
    m.walls = [wall];
    expect(windowTopLimit(m, wall, 1, 2)).toBe(3);
    m.areas = [{ id: 'a', name: 'tall', rect: { x: 4, y: -5, w: 10, h: 10 }, roomHeight: 5 }]; // both sides tall from x = 4
    expect(windowTopLimit(m, wall, 5, 6)).toBe(5);
    expect(windowTopLimit(m, wall, 3, 5)).toBe(3); // the span reaches into the low part
  });
});
