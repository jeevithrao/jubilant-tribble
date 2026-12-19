import { clamp, DroneTuning, FLUTE_HARMONICS, harmonicWave, hold, melodyFrequency, Register } from "./synthesis";
import { TanpuraEngine } from "./tanpura";
import { RhythmEngine } from "./rhythm";
import { Tala, TALAS } from "../rhythm/talas";
import { Composition } from "../studio/composition";
import { CompositionPlayer } from "../studio/player";
import { normalizeBpm } from "../rhythm/transport";

export type Voice = "flute" | "pure";
export { melodyFrequency } from "./synthesis";
export type { DroneTuning, Register } from "./synthesis";

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private recorder: ((time:number,cents:number|null,volume:number)=>void)|null=null;
  private player: CompositionPlayer|null=null;
  private master: GainNode | null = null;
  private voice: GainNode | null = null;
  private oscillators: OscillatorNode[] = [];
  private voiceMix: GainNode[] = [];
  private fluteFilter: BiquadFilterNode | null = null;
  private tanpura: TanpuraEngine | null = null;
  private rhythm: RhythmEngine | null = null;
  private rhythmOn = false;
  private rhythmConfig = { tala: TALAS[0] as Tala, bpm: 80, volume: .5 };
  private saHz = 130.81;
  private droneOn = false;
  private droneTuning: DroneTuning = "pa";
  private droneLevel = 0.55;
  private droneSpacing = 0.9;
  private selectedVoice: Voice = "flute";
  private register: Register = "middle";
  private lastCents: number | null = null;
  private lastVolume = 0;
  private lastHz: number | null = null;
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

    // The same exact fundamental for both voices; switching timbre crossfades,
    // rather than changing oscillator waveforms mid-note.
    this.voice = ctx.createGain();
    this.voice.gain.value = 0;
    this.voice.connect(this.master);
    const flute = ctx.createOscillator(), pure = ctx.createOscillator();
    flute.setPeriodicWave(harmonicWave(ctx, FLUTE_HARMONICS));
    pure.type = "sine";
    this.fluteFilter = ctx.createBiquadFilter();
    this.fluteFilter.type = "lowpass";
    this.fluteFilter.Q.value = 0.45;
    this.fluteFilter.frequency.value = 2200;
    flute.connect(this.fluteFilter);
    for (const [i, o] of [flute, pure].entries()) {
      o.frequency.value = melodyFrequency(this.saHz, 0, this.register);
      const mix = ctx.createGain();
      mix.gain.value = (this.selectedVoice === "flute" ? i === 0 : i === 1) ? 1 : 0;
      (i === 0 ? this.fluteFilter : o).connect(mix);
      mix.connect(this.voice);
      o.start();
      this.oscillators.push(o); this.voiceMix.push(mix);
    }
    this.tanpura = new TanpuraEngine(ctx, this.master, {
      saHz: this.saHz, tuning: this.droneTuning, level: this.droneLevel, spacing: this.droneSpacing,
    });
    await ctx.resume();
    if (this.ctx === ctx) {
      this.tanpura?.setEnabled(this.droneOn);
      if (this.rhythmOn) this.setRhythm(true);
    }
  }

  setVoice(voice: Voice) {
    this.selectedVoice = voice;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.voiceMix.forEach((g, i) => g.gain.setTargetAtTime(
      (voice === "flute" ? i === 0 : i === 1) ? 1 : 0, t, 0.025));
  }

  setRegister(register: Register) {
    if (this.register === register) return;
    this.register = register;
    if (this.lastCents !== null) this.setPitch(this.lastCents, false);
  }

  setMasterVolume(volume: number) {
    this.masterVolume = clamp(volume);
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.025);
  }

  setSa(hz: number) {
    if (!Number.isFinite(hz) || hz <= 0) return;
    this.saHz = hz;
    this.tanpura?.setSa(hz);
    this.rhythm?.setSa(hz);
    if (this.lastCents !== null) this.setPitch(this.lastCents, false);
  }

  setDrone(on: boolean) { this.droneOn = on; this.tanpura?.setEnabled(on); }
  setDroneTuning(tuning: DroneTuning) { this.droneTuning = tuning; this.tanpura?.setTuning(tuning); }
  setDroneLevel(level: number) { this.droneLevel = clamp(level); this.tanpura?.setLevel(this.droneLevel); }
  setDroneSpacing(seconds: number) { this.droneSpacing = clamp(seconds, 0.65, 1.4); this.tanpura?.setSpacing(this.droneSpacing); }

  configureRhythm(tala: Tala, bpm: number, volume: number) {
    this.rhythmConfig = { tala, bpm: normalizeBpm(bpm), volume: clamp(volume) };
    this.rhythm?.configure(tala, bpm, volume);
  }

  setRhythm(on: boolean) {
    this.rhythmOn = on;
    if (on && this.ctx && this.master && !this.rhythm)
      this.rhythm = new RhythmEngine(this.ctx, this.master, { ...this.rhythmConfig, saHz: this.saHz });
    this.rhythm?.setEnabled(on);
  }

  rhythmPosition() { return this.rhythm?.position() ?? null; }
  restartRhythm() { return this.rhythm?.restart() ?? null; }
  clockTime() { return this.ctx?.state === "running" ? this.ctx.currentTime : null; }

  setMelodyObserver(observer: ((time:number,cents:number|null,volume:number)=>void)|null){this.recorder=observer;}
  playComposition(c:Composition){
    if(!this.ctx||!this.master||this.ctx.state!=="running")return false;
    if(!this.player)this.player=new CompositionPlayer(this.ctx,this.master);
    this.player.load(c);this.player.play();return true;
  }
  pauseComposition(){this.player?.pause();}
  stopComposition(){this.player?.stop();}
  seekComposition(ms:number){this.player?.seek(ms);}
  compositionView(){return this.player?.view()??{id:null,playing:false,position:0,duration:0};}

  private setPitch(cents: number, attack: boolean) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, hz = melodyFrequency(this.saHz, cents, this.register);
    // Compare against the last scheduled pitch, not just the previous camera frame.
    if (!attack && this.lastHz !== null && Math.abs(1200 * Math.log2(hz / this.lastHz)) < 0.05) return;
    this.lastHz = hz;
    this.fluteFilter?.frequency.setTargetAtTime(clamp(hz * (2.5 + 2.5 * this.lastVolume), 450, 6500), t, 0.055);
    for (const o of this.oscillators) {
      if (attack) {
        o.frequency.cancelScheduledValues(t);
        o.frequency.setValueAtTime(hz, t);
      } else o.frequency.setTargetAtTime(hz, t, 0.009);
    }
  }

  play(cents: number | null, volume = 0.5) {
    if (!this.ctx || !this.voice) return;
    const t = this.ctx.currentTime;
    this.recorder?.(t,cents,volume);
    if (cents === null || !Number.isFinite(cents)) {
      if (this.lastCents !== null) {
        hold(this.voice.gain, t);
        this.voice.gain.setTargetAtTime(0, t, 0.055);
      }
      this.lastCents = null; this.lastVolume = 0; this.lastHz = null;
      return;
    }
    const attack = this.lastCents === null;
    const v = clamp(volume);
    const hz = melodyFrequency(this.saHz, cents, this.register);
    const pitchChanged = attack || Math.abs(cents - this.lastCents!) > 0.05;
    const volumeChanged = attack || Math.abs(v - this.lastVolume) >= 0.015;
    this.setPitch(cents, attack);
    if (volumeChanged) {
      if (attack) hold(this.voice.gain, t);
      this.voice.gain.setTargetAtTime(Math.pow(v, 1.2) * 0.23, t, attack ? 0.045 : 0.04);
      this.lastVolume = v;
    }
    // A louder flute opens its harmonic spectrum without detuning pitch.
    if (pitchChanged || volumeChanged) this.fluteFilter?.frequency.setTargetAtTime(
      clamp(hz * (2.5 + 2.5 * v), 450, 6500), t, 0.055);
    this.lastCents = cents;
  }

  stop() {
    this.recorder=null;this.player?.dispose();this.player=null;
    this.droneOn = false;
    this.rhythmOn = false;
    this.rhythm?.dispose(); this.rhythm = null;
    this.tanpura?.dispose(); this.tanpura = null;
    const ctx = this.ctx;
    this.ctx = null;
    this.lastCents = null; this.lastVolume = 0; this.lastHz = null;
    for (const o of this.oscillators) o.stop();
    this.oscillators = []; this.voiceMix = [];
    this.voice = null; this.master = null; this.fluteFilter = null;
    if (ctx && ctx.state !== "closed") void ctx.close().catch(() => {});
  }
}
