export class AudioEngine {
  private ctx!: AudioContext;
  private master!: GainNode;
  private voice!: GainNode;
  private oscs: OscillatorNode[] = [];
  private strings: { osc: OscillatorNode; gain: GainNode; ratio: number }[] = [];
  private pluckTimer: number | undefined;
  private saHz = 130.81;
  private droneOn = false;

  start() {
    if (this.ctx) { void this.ctx.resume(); return; }
    this.ctx = new AudioContext();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.8;
    this.master.connect(this.ctx.destination);

    // Melody voice: two detuned oscillators -> lowpass -> gate
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass"; filter.frequency.value = 2400;
    this.voice = this.ctx.createGain(); this.voice.gain.value = 0;
    (["sawtooth", "triangle"] as OscillatorType[]).forEach((type, i) => {
      const o = this.ctx.createOscillator();
      o.type = type; o.detune.value = i ? -6 : 4;
      o.connect(filter); o.start(); this.oscs.push(o);
    });
    filter.connect(this.voice); this.voice.connect(this.master);

    // Tanpura strings: Pa(low), Sa, Sa, Sa(low)
    [0.75, 1, 1, 0.5].forEach((ratio) => {
      const osc = this.ctx.createOscillator(); osc.type = "sawtooth";
      const lp = this.ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 1400;
      const gain = this.ctx.createGain(); gain.gain.value = 0;
      osc.connect(lp); lp.connect(gain); gain.connect(this.master); osc.start();
      this.strings.push({ osc, gain, ratio });
    });
    this.applySa();
  }

  private applySa() {
    const t = this.ctx.currentTime;
    this.strings.forEach((s) => s.osc.frequency.setTargetAtTime(this.saHz * s.ratio, t, 0.05));
  }

  setSa(hz: number) { this.saHz = hz; if (this.ctx) this.applySa(); }

  setDrone(on: boolean) {
    this.droneOn = on;
    window.clearInterval(this.pluckTimer);
    if (!this.ctx) return;
    if (!on) { this.strings.forEach((s) => s.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.3)); return; }
    const cycle = () => {
      if (!this.droneOn) return;
      const now = this.ctx.currentTime;
      this.strings.forEach((s, i) => {
        const t = now + i * 0.9;
        s.gain.gain.setValueAtTime(0.0001, t);
        s.gain.gain.linearRampToValueAtTime(0.07, t + 0.03);
        s.gain.gain.exponentialRampToValueAtTime(0.0005, t + 4.5);
      });
    };
    cycle();
    this.pluckTimer = window.setInterval(cycle, 3600);
  }

  /** cents above Sa (melody octave = one octave above drone). volume 0..1, or null to release. */
  play(cents: number | null, volume = 0.5) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (cents === null) { this.voice.gain.setTargetAtTime(0, t, 0.08); return; }
    const hz = this.saHz * 2 * Math.pow(2, cents / 1200);
    this.oscs.forEach((o) => o.frequency.setTargetAtTime(hz, t, 0.02));
    this.voice.gain.setTargetAtTime(0.05 + volume * 0.2, t, 0.03);
  }
}
