import { describe, expect, it } from 'vitest';
import { HoldTimer } from './holdTimer';

describe('HoldTimer', () => {
  it('fires once after the button is held for the full time', () => {
    const h = new HoldTimer(5);
    expect(h.update(true, 10)).toEqual({ held: 0, fire: false });
    expect(h.update(true, 12.5)).toEqual({ held: 2.5, fire: false });
    expect(h.update(true, 14.99).fire).toBe(false);
    expect(h.update(true, 15).fire).toBe(true);
  });
  it('does not fire again while the button stays down', () => {
    const h = new HoldTimer(5);
    h.update(true, 0);
    expect(h.update(true, 5).fire).toBe(true);
    expect(h.update(true, 11)).toEqual({ held: 0, fire: false });
    expect(h.update(true, 100).fire).toBe(false);
  });
  it('letting go early cancels, and a new hold starts from zero', () => {
    const h = new HoldTimer(5);
    h.update(true, 0);
    h.update(true, 4);
    expect(h.update(false, 4.1)).toEqual({ held: 0, fire: false });
    h.update(true, 6);
    expect(h.update(true, 10.9).fire).toBe(false);
    expect(h.update(true, 11).fire).toBe(true);
  });
  it('can fire again after letting go', () => {
    const h = new HoldTimer(5);
    h.update(true, 0);
    expect(h.update(true, 5).fire).toBe(true);
    h.update(false, 6);
    h.update(true, 7);
    expect(h.update(true, 12).fire).toBe(true);
  });
  it('reset() forgets a running hold', () => {
    const h = new HoldTimer(5);
    h.update(true, 0);
    h.reset();
    h.update(true, 3);
    expect(h.update(true, 7).fire).toBe(false);
    expect(h.update(true, 8).fire).toBe(true);
  });
});
