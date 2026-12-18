import { clamp } from "../audio/synthesis";

export const MIN_BPM = 40, MAX_BPM = 180;
export const normalizeBpm = (value: number) => Math.round(clamp(value, MIN_BPM, MAX_BPM));
export type BeatPosition = { index: number; cycle: number; ordinal: number };
export type ScheduledBeat = BeatPosition & { time: number };

/** Audio-clock timeline. Scheduled future beats are separate from the beat
 * currently sounding; tempo changes preserve the current cycle and phase.
 */
export class TalaTransport {
  private anchor = 0;
  private interval = 1;
  private nextOrdinal = 0;
  private length = 1;
  private running = false;

  start(now: number, bpm: number, length: number) {
    this.anchor = now + .06;
    this.interval = 60 / normalizeBpm(bpm);
    this.length = Math.max(1, Math.floor(length));
    this.nextOrdinal = 0;
    this.running = true;
    return this.anchor;
  }
  stop() { this.running = false; }
  private describe(ordinal: number): BeatPosition {
    return { index: ordinal % this.length, cycle: Math.floor(ordinal / this.length) + 1, ordinal };
  }
  position(now: number): BeatPosition | null {
    if (!this.running || now < this.anchor) return null;
    return this.describe(Math.floor((now - this.anchor) / this.interval + 1e-8));
  }
  setTempo(now: number, bpm: number) {
    const interval = 60 / normalizeBpm(bpm);
    if (!this.running) { this.interval = interval; return; }
    if (Math.abs(interval - this.interval) < 1e-10) return;
    if (now < this.anchor) { this.interval = interval; this.nextOrdinal = 0; return; }
    const fractional = (now - this.anchor) / this.interval;
    this.anchor = now - fractional * interval;
    this.interval = interval;
    this.nextOrdinal = Math.floor(fractional + 1e-8) + 1;
  }
  collect(now: number, horizon = .12): ScheduledBeat[] {
    if (!this.running) return [];
    // Skip missed events instead of firing a burst after a suspended tab.
    const firstFuture = Math.max(0, Math.ceil((now - this.anchor) / this.interval - 1e-8));
    this.nextOrdinal = Math.max(this.nextOrdinal, firstFuture);
    const events: ScheduledBeat[] = [];
    while (this.anchor + this.nextOrdinal * this.interval <= now + horizon) {
      const ordinal = this.nextOrdinal++;
      events.push({ ...this.describe(ordinal), time: this.anchor + ordinal * this.interval });
    }
    return events;
  }
}
