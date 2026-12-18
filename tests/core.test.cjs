const { test } = require("node:test");
const assert = require("node:assert/strict");
const { RAGAS, SWARA } = require("../.test-build/music/ragas.js");
const { resolve, saFrequency } = require("../.test-build/music/engine.js");
const { clamp01, zone, pinchGate, cameraError } = require("../.test-build/gesture.js");
const { OneEuro } = require("../.test-build/filter.js");
const { Wiggle, murkiSequence } = require("../.test-build/gamaka.js");
const { AudioEngine, melodyFrequency } = require("../.test-build/audio/audio.js");
test("every raga has stable practice notes and octave endpoints", () => {
  for (const raga of RAGAS) {
    const allowed = [...raga.swaras.map(k => SWARA[k].cents), 1200];
    for (let i = 0; i <= 100; i++) assert.ok(allowed.includes(resolve(i / 100, raga).cents));
    assert.equal(resolve(-1, raga).cents, 0);
    assert.equal(resolve(2, raga).cents, 1200);
  }
});
test("swara hysteresis preserves notes near boundaries", () => {
  const raga = RAGAS[0], n = raga.swaras.length;
  assert.equal(resolve(0.54 / n, raga, "swara", 0).index, 0);
  assert.equal(resolve(0.60 / n, raga, "swara", 0).index, 1);
  assert.equal(resolve(0.46 / n, raga, "swara", 1).index, 1);
});
test("glide and free pitch remain available", () => {
  const raga = RAGAS[0];
  assert.equal(resolve(0.5, raga, "free").cents, 600);
  const between = resolve(0.5 / raga.swaras.length, raga, "glide").cents;
  assert.ok(between > 0 && between < SWARA.R.cents);
});
test("Sa and octave ratios are preserved", () => {
  assert.ok(Math.abs(saFrequency(12) / saFrequency(0) - 2) < 1e-9);
  assert.equal(melodyFrequency(130, 0), 260);
  assert.equal(melodyFrequency(130, 1200), 520);
});
test("pinch hysteresis and invalid tracking input", () => {
  assert.equal(pinchGate(0.29, false), true);
  assert.equal(pinchGate(0.4, true), true);
  assert.equal(pinchGate(0.46, true), false);
  assert.equal(pinchGate(Infinity, true), false);
  assert.equal(pinchGate(0.35, false, 0.4), true);
  assert.equal(zone(0.1, 0.2, 0.8), 0);
  assert.equal(zone(0.9, 0.2, 0.8), 1);
  assert.equal(clamp01(NaN), 0);
});
test("camera errors give actionable messages", () => {
  assert.match(cameraError(new DOMException("denied", "NotAllowedError")), /permission denied/i);
  assert.match(cameraError(new DOMException("busy", "NotReadableError")), /other apps/i);
  assert.match(cameraError(new DOMException("missing", "NotFoundError")), /No camera/i);
});
test("filter and ornament reset between sessions", () => {
  const filter = new OneEuro();
  filter.filter(0.1, 1); filter.filter(0.9, 1.1); filter.reset();
  assert.equal(filter.filter(0.3, 2), 0.3);
  const wiggle = new Wiggle();
  wiggle.feed(0.8, 0.2, 1); wiggle.reset();
  assert.equal(wiggle.feed(0.3, 0.3, 2).depth, 0);
  assert.deepEqual(murkiSequence([{cents: 0}, {cents: 204}], 0), [0,204,0,0,0]);
});
test("audio: quiet attack, exact pitch, release, drone cancellation and restart", async () => {
  const contexts = [], timers = new Map(); let nextTimer = 0;
  const param = () => ({
    value: 0, log: [],
    setTargetAtTime(v, t, tau) { this.log.push(["target", v, t, tau]); },
    setValueAtTime(v, t) { this.log.push(["set", v, t]); },
    cancelScheduledValues(t) { this.log.push(["cancel", t]); },
    cancelAndHoldAtTime(t) { this.log.push(["hold", t]); },
    linearRampToValueAtTime(v,t) { this.log.push(["linear",v,t]); },
    exponentialRampToValueAtTime(v,t) { this.log.push(["exp",v,t]); }
  });
  const node = () => ({connect(){}, gain:param(), frequency:param(), threshold:param(), ratio:param(), setPeriodicWave(){}, start(){}, stop(){this.stopped=true;}});
  global.AudioContext = class {
    constructor(){ this.currentTime=1; this.gains=[]; this.oscs=[]; this.state="running"; contexts.push(this); }
    createGain(){ const n=node(); this.gains.push(n); return n; }
    createOscillator(){ const n=node(); this.oscs.push(n); return n; }
    createDynamicsCompressor(){ return node(); }
    createPeriodicWave(){ return {}; }
    async resume(){}
    async close(){ this.state="closed"; }
  };
  global.window = {setInterval(fn){const key=++nextTimer; timers.set(key,fn);return key;}, clearInterval(key){timers.delete(key);}};
  const audio = new AudioEngine();
  await audio.start();
  const c = contexts[0];
  audio.setSa(130); audio.play(0,1);
  assert.ok(c.oscs[0].frequency.log.some(x => x[0]==="set" && x[1]===260));
  assert.equal(c.gains[1].gain.log.at(-1)[1], 0.23);
  audio.play(null); assert.equal(c.gains[1].gain.log.at(-1)[1],0);
  audio.setDrone(true); assert.equal(timers.size,1);
  audio.setDrone(false); assert.equal(timers.size,0);
  for (const g of c.gains.slice(2)) { assert.equal(g.gain.log.at(-2)[0],"hold"); assert.equal(g.gain.log.at(-1)[1],0); }
  audio.stop(); assert.equal(c.state,"closed"); assert.ok(c.oscs.every(o => o.stopped));
  await audio.start(); assert.equal(contexts.length,2); audio.stop();
});
