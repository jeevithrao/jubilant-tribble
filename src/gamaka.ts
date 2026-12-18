// Gesture -> ornament model. A small, fast back-and-forth hand wobble (the part of the raw motion the
// smoothing filter removes) is read as intent to ornament: its size sets depth, its rate sets Andolan vs Gamak.
// This is an interaction approximation, not a faithful model of traditional gamaka.
export const WIGGLE = { deadband: 0.004, energyFloor: 0.006, energyRange: 0.03 };

export class Wiggle {
  private energy = 0; private last = 0; private sign = 0; private lastCross = 0; private half = 0;
  feed(raw: number, smooth: number, t: number) {
    const dt = this.last ? t - this.last : 1 / 30; this.last = t;
    const hp = raw - smooth;
    this.energy += (Math.abs(hp) - this.energy) * Math.min(1, dt / 0.25);
    const s = hp > WIGGLE.deadband ? 1 : hp < -WIGGLE.deadband ? -1 : 0;
    if (s !== 0 && s !== this.sign) {
      if (this.sign !== 0 && this.lastCross) {
        const h = t - this.lastCross;
        if (h > 0.05 && h < 0.5) this.half = this.half ? this.half * 0.6 + h * 0.4 : h;
      }
      this.lastCross = t; this.sign = s;
    }
    if (t - this.lastCross > 0.6) this.half = 0;
    const depth = Math.min(Math.max((this.energy - WIGGLE.energyFloor) / WIGGLE.energyRange, 0), 1);
    return { depth, hz: this.half ? 1 / (2 * this.half) : 0 };
  }
  reset() { this.energy = 0; this.last = 0; this.sign = 0; this.lastCross = 0; this.half = 0; }
}

/** Murki: a quick neighbour-note flutter around the current swara (cents sequence). */
export const murkiSequence = (notes: { cents: number }[], i: number) => {
  const c = notes[i].cents, up = notes[Math.min(i + 1, notes.length - 1)].cents, dn = notes[Math.max(i - 1, 0)].cents;
  return [c, up, c, dn, c];
};
