export type Voice = "flute" | "pure";

export const melodyFrequency = (saHz: number, cents: number) => saHz * 2 * 2 ** (cents / 1200);
const clamp = (v: number) => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private voice: GainNode | null = null;
  private oscillator: OscillatorNode | null = null;
  private fluteWave: PeriodicWave | null = null;
  private strings: { osc: OscillatorNode; gain: GainNode; ratio: number }[] = [];
  private pluckTimer: number | undefined;
  private saHz = 130.81;
  private droneOn = false;
  private selectedVoice: Voice = "flute";
  private lastCents: number | null = null;
  private lastVolume = 0;
  private masterVolume = 0.65;

  async start() {
    if (this.ctx) { await this.ctx.resume(); return; }
    const ctx = this.ctx = new AudioContext();
    this.master = ctx.createGain();
    this.master.gain.value = this.masterVolume;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -12;
    limiter.ratio.value = 4;
    this.master.connect(limiter); limiter.connect(ctx.destination);

    // Fundamental-dominant tone, quiet harmonics and no beating detune.
    const real = new Float32Array(5);
    const imag = new Float32Array([0, 1, 0.12, 0.065, 0.018]);
    this.fluteWave = ctx.createPeriodicWave(real, imag);
    this.oscillator = ctx.createOscillator();
    this.voice = ctx.createGain(); this.voice.gain.value = 0;
    this.setVoice(this.selectedVoice);
    this.oscillator.frequency.value = melodyFrequency(this.saHz, 0);
    this.oscillator.connect(this.voice); this.voice.connect(this.master);
    this.oscillator.start();

    const droneWave = ctx.createPeriodicWave(new Float32Array(7), new Float32Array([0, 1, 0.30, 0.16, 0.08, 0.035, 0.015]));
    [0.75, 1, 1, 0.5].forEach((ratio) => {
      const osc = ctx.createOscillator();
      osc.setPeriodicWave(droneWave); osc.frequency.value = this.saHz * ratio;
      const gain = ctx.createGain(); gain.gain.value = 0;
      osc.connect(gain); gain.connect(this.master!); osc.start();
      this.strings.push({ osc, gain, ratio });
    });
    await ctx.resume();
  }

  setVoice(voice: Voice) {
    this.selectedVoice = voice;
    if (!this.oscillator) return;
    if (voice === "pure") this.oscillator.type = "sine";
    else if (this.fluteWave) this.oscillator.setPeriodicWave(this.fluteWave);
  }

  setMasterVolume(volume: number) {
    this.masterVolume = clamp(volume);
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.025);
  }

  setSa(hz: number) {
    if (!Number.isFinite(hz) || hz <= 0) return;
    this.saHz = hz;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.strings.forEach(s => s.osc.frequency.setTargetAtTime(hz * s.ratio, t, 0.04));
    if (this.lastCents !== null) this.oscillator?.frequency.setTargetAtTime(melodyFrequency(hz, this.lastCents), t, 0.012);
  }

  setDrone(on: boolean) {
    if (on === this.droneOn && (on ? this.pluckTimer !== undefined : true)) return;
    this.droneOn = on;
    window.clearInterval(this.pluckTimer);
    this.pluckTimer = undefined;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    for (const s of this.strings) {
      s.gain.gain.cancelAndHoldAtTime(now);
      s.gain.gain.setTargetAtTime(0, now, 0.07);
    }
    if (!on) return;
    let i = 0;
    const pluck = () => {
      if (!this.ctx || !this.droneOn) return;
      const t = this.ctx.currentTime;
      const s = this.strings[i++ % this.strings.length];
      const g = s.gain.gain;
      g.cancelAndHoldAtTime(t);
      g.linearRampToValueAtTime(0.042, t + 0.045);
      g.exponentialRampToValueAtTime(0.0001, t + 3.2);
    };
    pluck();
    this.pluckTimer = window.setInterval(pluck, 900);
  }

  play(cents: number | null, volume = 0.5) {
    if (!this.ctx || !this.voice || !this.oscillator) return;
    const t = this.ctx.currentTime;
    if (cents === null || !Number.isFinite(cents)) {
      if (this.lastCents !== null) this.voice.gain.setTargetAtTime(0, t, 0.045);
      this.lastCents = null; this.lastVolume = 0;
      return;
    }
    const attack = this.lastCents === null;
    const v = clamp(volume);
    if (attack || Math.abs(cents - this.lastCents!) > 0.05) {
      if (attack) {
        this.oscillator.frequency.cancelScheduledValues(t);
        this.oscillator.frequency.setValueAtTime(melodyFrequency(this.saHz, cents), t);
      } else this.oscillator.frequency.setTargetAtTime(melodyFrequency(this.saHz, cents), t, 0.009);
    }
    if (attack || Math.abs(v - this.lastVolume) >= 0.015) {
      this.voice.gain.setTargetAtTime(v * 0.23, t, attack ? 0.025 : 0.04);
      this.lastVolume = v;
    }
    this.lastCents = cents;
  }

  stop() {
    this.setDrone(false);
    const ctx = this.ctx;
    this.ctx = null;
    this.lastCents = null; this.lastVolume = 0;
    this.oscillator?.stop();
    this.strings.forEach(s => s.osc.stop());
    this.oscillator = null; this.voice = null; this.master = null; this.fluteWave = null; this.strings = [];
    if (ctx && ctx.state !== "closed") void ctx.close().catch(() => {});
  }
}
