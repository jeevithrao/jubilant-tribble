// One Euro filter: heavy smoothing when the hand is slow (kills jitter), light smoothing when fast (keeps it responsive).
class LowPass { y = 0; ready = false;
  filter(v: number, a: number) { this.y = this.ready ? a * v + (1 - a) * this.y : v; this.ready = true; return this.y; } }

export class OneEuro {
  private xf = new LowPass(); private dxf = new LowPass(); private last = 0;
  constructor(private minCutoff = 1.0, private beta = 8, private dCutoff = 1.0) {}
  private alpha(cut: number, dt: number) { return 1 / (1 + 1 / (2 * Math.PI * cut) / dt); }
  filter(v: number, t: number) {
    const dt = this.last ? Math.max(t - this.last, 1e-3) : 1 / 30; this.last = t;
    const dx = this.xf.ready ? (v - this.xf.y) / dt : 0;
    const edx = this.dxf.filter(dx, this.alpha(this.dCutoff, dt));
    return this.xf.filter(v, this.alpha(this.minCutoff + this.beta * Math.abs(edx), dt));
  }
  reset() { this.xf = new LowPass(); this.dxf = new LowPass(); this.last = 0; }
}
