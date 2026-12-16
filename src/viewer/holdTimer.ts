// Fires once when a button has been held down for a given time (the XR "hold a trigger to go back to the start").
// Pure: feed it the button state and the time every frame.

export interface HoldState {
  /** Seconds the current hold has lasted; 0 when not held, or after it fired until the button is let go. */
  held: number;
  /** True on exactly the frame the hold reaches `seconds`. */
  fire: boolean;
}

export class HoldTimer {
  private since: number | null = null;
  private fired = false;
  constructor(readonly seconds: number) {}

  update(down: boolean, now: number): HoldState {
    if (!down) {
      this.since = null;
      this.fired = false;
      return { held: 0, fire: false };
    }
    if (this.fired) return { held: 0, fire: false }; // one reset per hold: let go first
    this.since ??= now;
    const held = now - this.since;
    if (held >= this.seconds) {
      this.fired = true;
      this.since = null;
      return { held, fire: true };
    }
    return { held, fire: false };
  }

  reset(): void {
    this.since = null;
    this.fired = false;
  }
}
