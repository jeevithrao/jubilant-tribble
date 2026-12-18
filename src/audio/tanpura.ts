import { clamp, droneRatios, DroneTuning, harmonicWave, hold, TANPURA_BODY, TANPURA_BRIGHT } from "./synthesis";

type StringVoice = {
  body: OscillatorNode;
  shimmer: OscillatorNode;
  bodyGain: GainNode;
  shimmerGain: GainNode;
};

const LOOKAHEAD = 0.12;
const TICK_MS = 40;
const FLOOR = 0.00001;

/** 4-string, audio-clock-scheduled tanpura approximation.
 * A short upper-harmonic envelope models the changing bridge brightness,
 * while a longer, fundamental-rich body keeps the reference pitch clear.
 */
export class TanpuraEngine {
  private bus: GainNode;
  private strings: StringVoice[] = [];
  private timer: number | undefined;
  private enabled = false;
  private nextPluck = 0;
  private index = 0;
  private saHz: number;
  private tuning: DroneTuning;
  private level: number;
  private spacing: number;

  constructor(private ctx: AudioContext, destination: AudioNode, config: {
    saHz: number; tuning: DroneTuning; level: number; spacing: number;
  }) {
    this.saHz = config.saHz;
    this.tuning = config.tuning;
    this.level = clamp(config.level);
    this.spacing = clamp(config.spacing, 0.65, 1.4);
    this.bus = ctx.createGain();
    this.bus.gain.value = this.level;
    this.bus.connect(destination);
    const warm = harmonicWave(ctx, TANPURA_BODY), bright = harmonicWave(ctx, TANPURA_BRIGHT);
    for (const ratio of droneRatios(this.tuning)) {
      const body = ctx.createOscillator(), shimmer = ctx.createOscillator();
      body.setPeriodicWave(warm); shimmer.setPeriodicWave(bright);
      body.frequency.value = shimmer.frequency.value = this.saHz * ratio;
      const bodyGain = ctx.createGain(), shimmerGain = ctx.createGain();
      bodyGain.gain.value = shimmerGain.gain.value = 0;
      body.connect(bodyGain); shimmer.connect(shimmerGain);
      bodyGain.connect(this.bus); shimmerGain.connect(this.bus);
      body.start(); shimmer.start();
      this.strings.push({ body, shimmer, bodyGain, shimmerGain });
    }
  }

  setLevel(level: number) {
    this.level = clamp(level);
    this.bus.gain.setTargetAtTime(this.level, this.ctx.currentTime, 0.035);
  }

  setSpacing(seconds: number) { this.spacing = clamp(seconds, 0.65, 1.4); }

  setSa(hz: number) {
    if (!Number.isFinite(hz) || hz <= 0) return;
    this.saHz = hz;
    this.retune(this.ctx.currentTime, false);
  }

  setTuning(tuning: DroneTuning) {
    if (this.tuning === tuning) return;
    this.tuning = tuning;
    const wasOn = this.enabled;
    if (wasOn) this.setEnabled(false);
    this.retune(this.ctx.currentTime + (wasOn ? 0.10 : 0), true);
    if (wasOn) this.setEnabled(true, 0.16);
  }

  private retune(time: number, immediate: boolean) {
    const ratios = droneRatios(this.tuning);
    this.strings.forEach((s, i) => {
      for (const o of [s.body, s.shimmer]) {
        if (immediate) {
          o.frequency.cancelScheduledValues(time);
          o.frequency.setValueAtTime(this.saHz * ratios[i], time);
        } else { hold(o.frequency, time); o.frequency.setTargetAtTime(this.saHz * ratios[i], time, 0.035); }
      }
    });
  }

  setEnabled(on: boolean, delay = 0.02) {
    if (on === this.enabled) return;
    this.enabled = on;
    if (this.timer !== undefined) window.clearInterval(this.timer);
    this.timer = undefined;
    const now = this.ctx.currentTime;
    for (const s of this.strings) for (const g of [s.bodyGain.gain, s.shimmerGain.gain]) {
      hold(g, now); g.setTargetAtTime(0, now, 0.035);
    }
    if (!on) return;
    this.index = 0;
    this.nextPluck = now + delay;
    this.tick();
    this.timer = window.setInterval(() => this.tick(), TICK_MS);
  }

  private tick() {
    if (!this.enabled || this.ctx.state !== "running") return;
    const now = this.ctx.currentTime;
    // Background throttling must not bunch up missed plucks into one burst.
    if (this.nextPluck < now) this.nextPluck = now + 0.015;
    while (this.nextPluck <= now + LOOKAHEAD) {
      this.pluck(this.strings[this.index], this.nextPluck);
      this.index = (this.index + 1) % this.strings.length;
      this.nextPluck += this.spacing;
    }
  }

  private pluck(s: StringVoice, t: number) {
    const body = s.bodyGain.gain, shimmer = s.shimmerGain.gain;
    // Fade a previous tail smoothly, then pluck the same string again.
    hold(body, t); hold(shimmer, t);
    body.linearRampToValueAtTime(0.073, t + 0.035);
    body.exponentialRampToValueAtTime(0.025, t + 0.65);
    body.exponentialRampToValueAtTime(FLOOR, t + Math.max(3.6, this.spacing * 4.2));
    shimmer.linearRampToValueAtTime(0.018, t + 0.018);
    shimmer.exponentialRampToValueAtTime(0.003, t + 0.20);
    shimmer.exponentialRampToValueAtTime(FLOOR, t + 1.15);
  }

  dispose() {
    this.setEnabled(false);
    for (const s of this.strings) { s.body.stop(); s.shimmer.stop(); }
    this.strings = [];
    this.bus.disconnect();
  }
}
