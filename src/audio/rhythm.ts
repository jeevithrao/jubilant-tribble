import { Tala, TalaBeat, talaBeats } from "../rhythm/talas";
import { BeatPosition, normalizeBpm, TalaTransport } from "../rhythm/transport";
import { clamp, hold } from "./synthesis";

interface Hit { osc: OscillatorNode; env: GainNode; time: number }

/** Short original synthesized drum strokes; no sample downloads. */
export class RhythmEngine {
  private bus: GainNode;
  private transport = new TalaTransport();
  private timer: number | undefined;
  private hits = new Set<Hit>();
  private enabled = false;
  private bpm: number;
  private tala: Tala;
  private beats: TalaBeat[];
  private saHz: number;

  constructor(private ctx: AudioContext, destination: AudioNode, config: {
    tala: Tala; bpm: number; volume: number; saHz: number;
  }) {
    this.tala = config.tala; this.beats = talaBeats(config.tala);
    this.bpm = normalizeBpm(config.bpm); this.saHz = config.saHz;
    this.bus = ctx.createGain();
    this.bus.gain.value = clamp(config.volume);
    this.bus.connect(destination);
  }

  configure(tala: Tala, bpm: number, volume: number) {
    const now = this.ctx.currentTime, nextBpm = normalizeBpm(bpm);
    const changedTala = tala.id !== this.tala.id, changedTempo = nextBpm !== this.bpm;
    this.tala = tala; this.beats = talaBeats(tala); this.bpm = nextBpm;
    this.bus.gain.setTargetAtTime(clamp(volume), now, .025);
    if (!this.enabled) return;
    if (changedTala) this.restart();
    else if (changedTempo) {
      this.cancelHits(now, true);
      this.transport.setTempo(now, nextBpm);
      this.tick();
    }
  }

  setSa(hz: number) { if (Number.isFinite(hz) && hz > 0) this.saHz = hz; }
  position(): BeatPosition | null { return this.enabled ? this.transport.position(this.ctx.currentTime) : null; }

  setEnabled(on: boolean) {
    if (this.enabled === on) return;
    this.enabled = on;
    if (this.timer !== undefined) window.clearInterval(this.timer);
    this.timer = undefined;
    if (!on) {
      this.transport.stop(); this.cancelHits(this.ctx.currentTime, false);
      return;
    }
    this.restart();
    this.timer = window.setInterval(() => this.tick(), 30);
  }

  restart() {
    if (!this.enabled) return null;
    this.cancelHits(this.ctx.currentTime, false);
    const anchor = this.transport.start(this.ctx.currentTime, this.bpm, this.beats.length);
    this.tick();
    return anchor;
  }

  private tick() {
    if (!this.enabled || this.ctx.state !== "running") return;
    for (const event of this.transport.collect(this.ctx.currentTime)) this.stroke(this.beats[event.index], event.time);
  }

  private stroke(beat: TalaBeat, time: number) {
    const accent = beat.mark === "start" ? 1.15 : beat.mark === "clap" ? 1.0 : beat.mark === "wave" ? .68 : .85;
    const base = clamp(this.saHz * 2, 170, 480);
    const s = beat.stroke;
    // The khali is a lighter rendition without the bass component.
    if ((s === "both" || s === "bothTap" || s === "bass") && beat.mark !== "wave")
      this.hit(time, 115, 66, .21, .19 * accent, "sine");
    if (s === "both" || s === "ring") {
      this.hit(time, base, base * .99, .14, .105 * accent, "triangle");
      this.hit(time, base * 2.68, base * 2.45, .045, .026 * accent, "sine");
    } else if (s !== "bass") {
      this.hit(time, base * (s === "soft" ? 1.4 : 1.9), base * 1.25, s === "muted" ? .045 : .075, .065 * accent, "sine");
    } else if (beat.mark === "wave") this.hit(time, base, base * .95, .08, .05 * accent, "sine");
  }

  private hit(time: number, from: number, to: number, duration: number, peak: number, type: OscillatorType) {
    const osc = this.ctx.createOscillator(), env = this.ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(from,time);
    osc.frequency.exponentialRampToValueAtTime(to,time+Math.min(.045,duration/2));
    env.gain.value = 0;
    env.gain.setValueAtTime(.00001,time);
    env.gain.linearRampToValueAtTime(peak,time+.004);
    env.gain.exponentialRampToValueAtTime(.00001,time+duration);
    osc.connect(env); env.connect(this.bus);
    const hit: Hit = {osc, env, time};
    this.hits.add(hit);
    osc.onended = () => { this.hits.delete(hit); osc.disconnect(); env.disconnect(); };
    osc.start(time); osc.stop(time+duration+.01);
  }

  private cancelHits(now: number, onlyFuture: boolean) {
    for (const hit of [...this.hits]) {
      if (onlyFuture && hit.time <= now) continue;
      if (hit.time > now) {
        hit.env.gain.cancelScheduledValues(now);
        hit.env.gain.setValueAtTime(0, now);
      } else {
        hold(hit.env.gain, now);
        hit.env.gain.setTargetAtTime(0, now, .006);
      }
      try { hit.osc.stop(now + .025); } catch {}
      this.hits.delete(hit);
    }
  }

  dispose() {
    this.setEnabled(false); this.cancelHits(this.ctx.currentTime,false);
    this.bus.disconnect();
  }
}
