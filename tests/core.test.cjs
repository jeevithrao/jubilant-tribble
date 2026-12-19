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

const { droneRatios, DRONE_PATTERNS, FLUTE_HARMONICS, TANPURA_BRIGHT } = require("../.test-build/audio/synthesis.js");
const { TanpuraEngine } = require("../.test-build/audio/tanpura.js");

test("drone patterns use the matching just-intonation approximation and correct octave", () => {
  const cents = {pa:702,ma:498,ni:1088,komalNi:996,sa:1200};
  assert.equal(DRONE_PATTERNS.length, 5);
  for (const {id} of DRONE_PATTERNS) {
    const ratios = droneRatios(id);
    assert.deepEqual(ratios.slice(1), [1,1,0.5]);
    assert.ok(Math.abs(1200*Math.log2(ratios[0]) - (cents[id]-1200)) < 1e-9);
  }
});

test("melody registers preserve tuning and fundamental-dominant flute spectrum", () => {
  assert.equal(melodyFrequency(130, 0, "low"), 130);
  assert.equal(melodyFrequency(130, 0, "middle"), 260);
  assert.equal(melodyFrequency(130, 0, "high"), 520);
  assert.equal(melodyFrequency(130, 1200, "high"), 1040);
  assert.ok(FLUTE_HARMONICS.slice(2).every(x => x < FLUTE_HARMONICS[1]));
  assert.equal(TANPURA_BRIGHT[1], 0);
});

function installAudioMock() {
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
  const node = () => ({connect(){}, disconnect(){this.disconnected=true;}, gain:param(), frequency:param(), Q:param(),
    threshold:param(), ratio:param(), setPeriodicWave(){}, start(t){this.startedAt=t;}, stop(t){this.stopped=true;this.stoppedAt=t;}});
  global.AudioContext = class {
    constructor(){ this.currentTime=1; this.gains=[]; this.oscs=[]; this.filters=[]; this.sources=[]; this.state="running"; contexts.push(this); }
    createGain(){ const n=node(); this.gains.push(n); return n; }
    createOscillator(){ const n=node(); this.oscs.push(n); return n; }
    createBiquadFilter(){ const n=node(); this.filters.push(n); return n; }
    createDynamicsCompressor(){ return node(); }
    createBuffer(channels,length,rate){const data=new Float32Array(length);return {duration:length/rate,getChannelData(){return data;}};}
    createBufferSource(){const n=node();n.start=(when,offset)=>{n.startedAt=when;n.offset=offset;};this.sources.push(n);return n;}
    createPeriodicWave(){ return {}; }
    async resume(){ this.state="running"; }
    async close(){ this.state="closed"; }
  };
  global.window = {setInterval(fn){const key=++nextTimer; timers.set(key,fn);return key;}, clearInterval(key){timers.delete(key);}};
  return {contexts,timers,tick(){for(const f of timers.values())f();}};
}
const last = p => p.log.at(-1);
const plucks = ctx => ctx.gains.slice(1).filter((_,i)=>i%2===0).flatMap(g=>g.gain.log.filter(x=>x[0]==="linear"));

test("audio: quiet attack, exact pitch, crossfaded voice, release, and restart", async () => {
  const {contexts,timers} = installAudioMock();
  const audio = new AudioEngine();
  audio.setDroneLevel(0.4);
  await audio.start();
  const c = contexts[0];
  audio.setSa(130); audio.play(0,1);
  for(const o of c.oscs.slice(0,2)) assert.ok(o.frequency.log.some(x => x[0]==="set" && x[1]===260));
  assert.equal(last(c.gains[1].gain)[1], 0.23);
  audio.setVoice("pure");
  assert.equal(last(c.gains[2].gain)[1],0);
  assert.equal(last(c.gains[3].gain)[1],1);
  audio.setRegister("low");
  for(const o of c.oscs.slice(0,2)) assert.equal(last(o.frequency)[1],130);
  audio.setSa(140);
  for(const o of c.oscs.slice(0,2)) assert.equal(last(o.frequency)[1],140);
  audio.play(null); assert.equal(last(c.gains[1].gain)[1],0);
  audio.setDrone(true); assert.equal(timers.size,1);
  audio.setDrone(false); assert.equal(timers.size,0);
  for(const g of c.gains.slice(5)) assert.equal(last(g.gain)[1],0);
  audio.stop(); assert.equal(c.state,"closed"); assert.ok(c.oscs.every(o => o.stopped));
  await audio.start(); assert.equal(contexts.length,2);
  assert.equal(contexts[1].gains[4].gain.value,0.4);
  audio.stop();
});

test("small accumulated pitch motion eventually updates the audio frequency", async () => {
  const {contexts} = installAudioMock(), audio = new AudioEngine();
  await audio.start();
  audio.play(0); const o=contexts[0].oscs[0], initial=o.frequency.log.length;
  audio.play(.02); audio.play(.04);
  assert.equal(o.frequency.log.length, initial);
  audio.play(.06);
  assert.ok(o.frequency.log.length>initial);
  audio.stop();
});

test("tanpura scheduler cycles the strings and skips missed plucks", () => {
  const mock=installAudioMock(), ctx=new AudioContext();
  const t=new TanpuraEngine(ctx, {}, {saHz:130,tuning:"pa",level:.55,spacing:.9});
  t.setEnabled(true);
  assert.equal(mock.timers.size,1); assert.equal(plucks(ctx).length,1);
  for(const time of [1.84,2.74,3.64]) { ctx.currentTime=time; mock.tick(); }
  assert.equal(plucks(ctx).length,4);
  for(let i=0;i<4;i++) assert.equal(ctx.gains[1+i*2].gain.log.filter(x=>x[0]==="linear").length,1);
  ctx.currentTime=25; mock.tick();
  assert.equal(plucks(ctx).length,5);
  assert.equal(plucks(ctx).filter(event=>event[2]>=25).length,1);
  t.setEnabled(false); assert.equal(mock.timers.size,0);
  for(const gain of ctx.gains.slice(1)) assert.equal(last(gain.gain)[1],0);
  const count=plucks(ctx).length; ctx.currentTime=30; mock.tick(); assert.equal(plucks(ctx).length,count);
  t.dispose(); assert.ok(ctx.oscs.every(o=>o.stopped));
});
test("tanpura retunes and changes level without a second scheduler", () => {
  const mock=installAudioMock(), ctx=new AudioContext();
  const drone=new TanpuraEngine(ctx, {}, {saHz:130,tuning:"pa",level:.5,spacing:.9});
  drone.setEnabled(true); drone.setEnabled(true);
  assert.equal(mock.timers.size,1);
  drone.setTuning("ma"); assert.equal(mock.timers.size,1);
  assert.ok(Math.abs(last(ctx.oscs[0].frequency)[1]-130*droneRatios("ma")[0])<1e-9);
  drone.setSa(140);
  assert.ok(Math.abs(last(ctx.oscs[0].frequency)[1]-140*droneRatios("ma")[0])<1e-9);
  assert.equal(last(ctx.oscs[2].frequency)[1],140);
  drone.setLevel(0); assert.equal(last(ctx.gains[0].gain)[1],0);
  drone.setSpacing(0.65);
  ctx.currentTime=1.12; mock.tick();
  const count=plucks(ctx).length;
  ctx.currentTime=1.75; mock.tick();
  assert.equal(plucks(ctx).length,count+1);
  drone.dispose(); assert.equal(mock.timers.size,0);
});

const { HeldNotes, keyIndex, keyLabel, wheelIndex, keyboardIndex, discreteInterface } = require("../.test-build/play/input.js");
const { ragaNotes } = require("../.test-build/music/engine.js");

test("every raga exposes its exact swaras and one upper Sa to all interfaces", () => {
  for (const raga of RAGAS) {
    const notes = ragaNotes(raga);
    assert.equal(notes.length, raga.swaras.length + 1);
    assert.deepEqual(notes.slice(0,-1), raga.swaras.map(k=>SWARA[k]));
    assert.deepEqual(notes.at(-1), {label:"Sa'",cents:1200});
    for(let i=0;i<notes.length;i++) assert.equal(resolve(i/(notes.length-1),raga,"swara").cents, notes[i].cents);
  }
});

test("physical key mapping adapts to raga note count", () => {
  assert.equal(keyIndex("KeyA",8),0);
  assert.equal(keyIndex("KeyK",8),7);
  assert.equal(keyIndex("KeyH",6),5);
  assert.equal(keyIndex("KeyJ",6),null);
  assert.equal(keyIndex("Space",8),null);
  assert.equal(keyLabel(7),"K");
  assert.equal(discreteInterface("freehand"),false);
  assert.equal(discreteInterface("wheel"),true);
  assert.equal(discreteInterface("keyboard"),true);
});

test("wheel selects each clockwise swara and releases in the center or outside", () => {
  for(const count of [6,8]) {
    for(let i=0;i<count;i++) {
      const angle=2*Math.PI*i/count;
      assert.equal(wheelIndex(.5+.35*Math.sin(angle),.5-.35*Math.cos(angle),count),i);
    }
    assert.equal(wheelIndex(.5,.5,count),null);
    assert.equal(wheelIndex(0,0,count),null);
    assert.equal(wheelIndex(NaN,.1,count),null);
    assert.equal(wheelIndex(.5,.1,0),null);
  }
});

test("virtual keyboard selects the correct key and releases outside the board", () => {
  for(const count of [6,8]) {
    for(let i=0;i<count;i++) assert.equal(keyboardIndex((i+.5)/count,.5,count),i);
    assert.equal(keyboardIndex(1,.5,count),count-1);
    assert.equal(keyboardIndex(-.01,.5,count),null);
    assert.equal(keyboardIndex(.5,1.01,count),null);
  }
});

test("held notes prioritize the newest press and restore older held notes on release", () => {
  const notes=new HeldNotes();
  notes.hold("KeyA",0,8); assert.equal(notes.current,0);
  notes.hold("KeyS",1,8); assert.equal(notes.current,1);
  notes.hold("KeyA",0,8); assert.equal(notes.current,1); // repeated keydown does not steal focus
  notes.hold("pointer",4,8); assert.equal(notes.current,4);
  notes.hold("pointer",2,8); assert.equal(notes.current,2);
  notes.release("pointer"); assert.equal(notes.current,1);
  notes.release("KeyS"); assert.equal(notes.current,0);
  notes.release("KeyA"); assert.equal(notes.current,null);
});

test("invalid note input and source reset cannot retain a stale sounding note", () => {
  const notes=new HeldNotes();
  notes.hold("pointer",7,8); assert.equal(notes.current,7);
  notes.hold("pointer",7,6); assert.equal(notes.current,null);
  notes.hold("key",1,6); notes.hold("pointer",2,6);
  notes.clear(); assert.equal(notes.current,null);
  notes.release("key"); assert.equal(notes.current,null);
  notes.hold("bad",NaN,6); assert.equal(notes.current,null);
});

const { HandRoles, ArmedPinch, physicalSide, expressionTarget, settingsTarget, SettingsGesture } = require("../.test-build/play/twoHands.js");
const hand = (side, x, y=.5, ratio=.6, confidence=.95) => ({side,x,y,palmX:x,palmY:y,ratio,confidence});
test("hand labels are confidence-gated and manually swappable", () => {
  assert.equal(physicalSide("Left",.9,false),"Left");
  assert.equal(physicalSide("Left",.9,true),"Right");
  assert.equal(physicalSide("Right",.6,false),null);
  assert.equal(physicalSide(undefined,1,false),null);
});
test("explicit hand roles survive reordered detections and missing playing hand", () => {
  const roles=new HandRoles(), right=hand("Right",.75), left=hand("Left",.25);
  let result=roles.select([left,right],"Right",true,1);
  assert.equal(result.primary,right); assert.equal(result.control,left);
  result=roles.select([right,left],"Right",true,1.1);
  assert.equal(result.primary,right); assert.equal(result.control,left);
  result=roles.select([left],"Right",true,1.2);
  assert.equal(result.primary,null); assert.equal(result.control,left);
  result=roles.select([right],"Right",true,1.3);
  assert.equal(result.primary,right); assert.equal(result.control,null);
});
test("auto assignment locks playing side until all hands are absent", () => {
  const roles=new HandRoles(), right=hand("Right",.75,.5,.6,.99), left=hand("Left",.25);
  assert.equal(roles.select([left,right],"auto",true,1).primary,right);
  assert.equal(roles.select([left],"auto",true,1.3).primary,null);
  assert.equal(roles.select([],"auto",true,1.4).locked,"Right");
  assert.equal(roles.select([],"auto",true,2).locked,null);
  assert.equal(roles.select([left],"auto",true,2.1).primary,left);
});
test("hand label swaps and ambiguous duplicates fail closed instead of taking control hand", () => {
  const roles=new HandRoles(), right=hand("Right",.75), left=hand("Left",.25);
  roles.select([right,left],"Right",true,1);
  const swapped=roles.select([hand("Left",.75),hand("Right",.25)],"Right",true,1.1);
  assert.equal(swapped.primary,null); assert.equal(swapped.control,null);
  assert.equal(roles.select([right,left],"Right",true,1.2).primary,right);
  const fresh=new HandRoles();
  assert.equal(fresh.select([hand("Right",.3),hand("Right",.7)],"Right",true,1).primary,null);
});
test("single-hand mode works without a secondary hand and rearm requires reopening", () => {
  const roles=new HandRoles();
  const left=hand("Left",.3);
  assert.equal(roles.select([left],"Left",false,1).primary,left);
  assert.equal(roles.select([left],"Left",false,1).control,null);
  const pinch=new ArmedPinch();
  assert.equal(pinch.feed(.2,.3),false);
  assert.equal(pinch.feed(.6,.3),false);
  assert.equal(pinch.feed(.2,.3),true);
  assert.equal(pinch.feed(.4,.3),true);
  pinch.reset();
  assert.equal(pinch.feed(.2,.3),false);
  pinch.feed(.6,.3);
  assert.equal(pinch.feed(.2,.3),true);
  assert.equal(pinch.feed(Infinity,.3),false);
});
test("secondary-hand dynamics keep exact swaras and fallback to primary volume", () => {
  assert.equal(expressionTarget(.25,null,true,"free").volume,.75);
  assert.equal(expressionTarget(.25,null,true,"free").bend,0);
  const h=hand("Left",.8,.15);
  assert.equal(expressionTarget(.75,h,true,"glide").volume,1);
  assert.ok(Math.abs(expressionTarget(.75,h,true,"glide").bend-50)<1e-9);
  assert.equal(expressionTarget(.75,h,true,"swara").bend,0);
  assert.equal(expressionTarget(.75,h,false,"free").bend,0);
});
test("settings zones and deliberate pinch fire only once, never while playing", () => {
  assert.equal(settingsTarget(.1),"raga");
  assert.equal(settingsTarget(.5),"sa");
  assert.equal(settingsTarget(.9),"mode");
  const g=new SettingsGesture();
  const feed=(ratio,t,allowed=true,target="sa")=>g.feed(target,ratio,allowed,t,.3);
  assert.equal(feed(.2,1),null); // already pinched, not armed
  assert.equal(feed(.6,1.1),null);
  assert.equal(feed(.6,1.3),null);
  assert.equal(feed(.2,1.4),null);
  assert.equal(feed(.2,1.51),"sa");
  assert.equal(feed(.2,2.1),null); // holding cannot repeat
  assert.equal(feed(.6,2.2),null);
  assert.equal(feed(.6,2.4),null);
  assert.equal(feed(.2,2.5,false),null);
  assert.equal(feed(.2,2.7,true),null); // reopen required
  assert.equal(feed(.6,2.8),null);
  assert.equal(feed(.6,3),null);
  assert.equal(feed(.2,3.1,true,"raga"),null); // moved zones while pinched
  assert.equal(feed(.2,3.3,true,"raga"),null);
});

const { TALAS, talaFor, talaBeats } = require("../.test-build/rhythm/talas.js");
const { TalaTransport, normalizeBpm } = require("../.test-build/rhythm/transport.js");
const { RhythmEngine } = require("../.test-build/audio/rhythm.js");

test("all tala cycles have correct grouping, bols, and tradition-specific markers", () => {
  const expected = [[4,4,4,4],[3,3],[4,4],[4,2,2]];
  assert.equal(TALAS.length,4);
  TALAS.forEach((tala,i)=>{
    assert.deepEqual(tala.groups.map(g=>g.beats.length),expected[i]);
    const beats=talaBeats(tala);
    assert.equal(beats.filter(b=>b.mark==="start").length,1);
    assert.equal(beats[0].mark,"start");
    assert.ok(beats.every(b=>b.syllable && b.stroke));
  });
  assert.equal(talaBeats(TALAS[0])[8].mark,"wave");
  assert.equal(talaBeats(TALAS[0])[12].mark,"clap");
  assert.equal(talaBeats(TALAS[1])[3].mark,"wave");
  assert.equal(talaBeats(TALAS[2])[4].mark,"wave");
  assert.deepEqual(talaBeats(TALAS[3]).map(b=>b.mark),["start","count","count","count","clap","wave","clap","wave"]);
  assert.equal(talaFor("adi","Hindustani").id,"teentaal");
  assert.equal(talaFor("dadra","Carnatic").id,"adi");
  assert.equal(talaFor("dadra","Hindustani").id,"dadra");
});

test("transport schedules ahead without showing the next beat early or duplicating it", () => {
  const t=new TalaTransport();
  t.start(0,60,8);
  assert.equal(t.position(0),null);
  assert.deepEqual(t.collect(0),[{index:0,cycle:1,ordinal:0,time:.06}]);
  assert.deepEqual(t.collect(.01),[]);
  assert.deepEqual(t.position(.06),{index:0,cycle:1,ordinal:0});
  assert.equal(t.collect(.95)[0].index,1);
  assert.equal(t.position(1.04).index,0);
  assert.equal(t.position(1.06).index,1);
  const afterGap=t.collect(7.98);
  assert.equal(afterGap.length,1);
  assert.equal(afterGap[0].index,0);
  assert.equal(afterGap[0].cycle,2);
  assert.equal(t.position(8.07).cycle,2);
  t.stop();
  assert.equal(t.position(10),null);
  assert.deepEqual(t.collect(10),[]);
});

test("tempo preserves phase and cycle while restart resets the timeline", () => {
  const t=new TalaTransport();
  t.start(0,60,6); t.collect(0);
  t.setTempo(.56,120);
  assert.equal(t.position(.8).ordinal,0);
  const event=t.collect(.70)[0];
  assert.ok(Math.abs(event.time-.81)<1e-9);
  assert.equal(event.ordinal,1);
  assert.equal(t.position(.82).ordinal,1);
  t.start(10,180,16);
  assert.equal(t.position(10),null);
  assert.equal(t.collect(10)[0].ordinal,0);
  assert.equal(normalizeBpm(0),40);
  assert.equal(normalizeBpm(1000),180);
  assert.equal(normalizeBpm(NaN),40);
});

test("rhythm uses audio clock, cancels future strokes on tempo changes and stops cleanly", () => {
  const mock=installAudioMock(), ctx=new AudioContext();
  const rhythm=new RhythmEngine(ctx,{}, {tala:TALAS[0],bpm:60,volume:.5,saHz:130});
  rhythm.setEnabled(true);
  assert.equal(mock.timers.size,1);
  assert.equal(rhythm.position(),null);
  assert.ok(ctx.oscs.length>0);
  assert.ok(ctx.oscs.every(o=>Math.abs(o.startedAt-1.06)<1e-9));
  ctx.currentTime=1.07;
  assert.equal(rhythm.position().index,0);
  ctx.currentTime=1.98; mock.tick();
  const future=ctx.oscs.filter(o=>o.startedAt>ctx.currentTime);
  assert.ok(future.length>0);
  ctx.currentTime=1.99; rhythm.configure(TALAS[0],120,.2);
  assert.ok(future.every(o=>Math.abs(o.stoppedAt-2.015)<1e-9));
  assert.equal(mock.timers.size,1);
  assert.equal(last(ctx.gains[0].gain)[1],.2);
  rhythm.configure(TALAS[3],120,.2);
  assert.equal(rhythm.position(),null);
  ctx.currentTime=2.06;
  assert.equal(rhythm.position().index,0);
  rhythm.setEnabled(false);
  assert.equal(mock.timers.size,0);
  assert.equal(rhythm.position(),null);
  rhythm.dispose();
  assert.equal(ctx.gains[0].disconnected,true);
});

test("melody, drone and rhythm can run independently with no leftover timers", async () => {
  const mock=installAudioMock(), audio=new AudioEngine();
  audio.configureRhythm(TALAS[1],80,.25);
  audio.setRhythm(true);
  await audio.start();
  assert.equal(mock.timers.size,1);
  audio.setDrone(true);
  assert.equal(mock.timers.size,2);
  audio.play(0,.5);
  audio.setRhythm(false);
  assert.equal(mock.timers.size,1);
  assert.equal(audio.rhythmPosition(),null);
  audio.setRhythm(true);
  assert.equal(mock.timers.size,2);
  audio.stop();
  assert.equal(mock.timers.size,0);
  assert.equal(mock.contexts[0].state,"closed");
  await audio.start();
  assert.equal(mock.timers.size,0);
  audio.stop();
});

const { PracticeSession, exerciseNotes, EXERCISES } = require("../.test-build/practice/engine.js");
const { parseHistory, addResult, loadHistory, saveHistory } = require("../.test-build/practice/history.js");
const cfg = (mode="guided", difficulty="beginner") => ({raga:RAGAS[0],exercise:"foundation",difficulty,mode,bpm:60});
function feedRange(s,from,to,pitch) {
  let v;
  for(let t=from;t<to-1e-8;t+=.02) v=s.feed(t,pitch);
  return s.feed(to,pitch);
}
test("practice exercises use only selected raga notes and preserve octave endpoints",()=>{
  for(const r of RAGAS){
    const allowed=[...r.swaras.map(k=>SWARA[k].cents),1200];
    for(const e of EXERCISES){
      const sequence=exerciseNotes(r,e.id);
      assert.ok(sequence.length>=5);
      assert.ok(sequence.every(n=>allowed.includes(n.cents)));
    }
    assert.deepEqual(exerciseNotes(r,"ascending").map(n=>n.cents),allowed);
    assert.deepEqual(exerciseNotes(r,"descending").map(n=>n.cents),[...allowed].reverse());
    assert.equal(exerciseNotes(r,"both").filter(n=>n.cents===1200).length,1);
  }
});
test("guided practice requires a sustained in-tune note and does not reward missing frames",()=>{
  const s=new PracticeSession(cfg(),0);
  feedRange(s,0,.2,0);
  assert.equal(s.view().index,0);
  s.feed(2,0); assert.equal(s.view().progress,0);
  feedRange(s,2.02,2.2,0);assert.equal(s.view().index,0);
  feedRange(s,2.22,2.6,300);assert.equal(s.view().progress,0);
  feedRange(s,2.62,3.02,0);assert.equal(s.view().index,1);
  for(let i=1;i<s.notes.length;i++) feedRange(s,3.02+(i-1)*.44+.02,3.02+i*.44,s.notes[i].cents);
  const r=s.view().result;
  assert.equal(r.matched,5); assert.equal(r.timing,null); assert.ok(r.pitch<100 && r.pitch>0);
  assert.equal(s.feed(20,null).result,r);
});
test("difficulty tightens pitch target and hold requirement",()=>{
  const easy=new PracticeSession(cfg(),0), hard=new PracticeSession(cfg("guided","advanced"),0);
  feedRange(easy,0,.42,25);feedRange(hard,0,.42,25);
  assert.equal(easy.view().index,1);
  assert.equal(hard.view().index,0);
  feedRange(hard,.44,.9,0);assert.equal(hard.view().index,0);
  feedRange(hard,.92,1.05,0);assert.equal(hard.view().index,1);
});
test("timed practice follows exact rhythm anchor, has four count-in beats and scores on-time held notes",()=>{
  const s=new PracticeSession(cfg("timed"),0,.06);
  assert.equal(s.view().countIn,4);
  feedRange(s,0,4.04,null);
  for(let i=0;i<s.notes.length;i++){
    const t=4.06+i;
    feedRange(s,t,t+.96,s.notes[i].cents);
  }
  const r=s.feed(9.08,null).result;
  assert.equal(r.matched,5);assert.equal(r.pitch,100);assert.equal(r.timing,100);assert.equal(r.score,100);
});
test("timed practice marks missed notes, late entrances and pre-held notes independently",()=>{
  const s=new PracticeSession(cfg("timed"),0,0);
  feedRange(s,0,4.98,0); // first note pre-held: pitch credit only
  feedRange(s,5,5.98,null); // second note missed
  feedRange(s,6,6.38,null);
  feedRange(s,6.4,6.98,s.notes[2].cents); // late but enough duration
  feedRange(s,7,7.98,s.notes[3].cents); // on time
  feedRange(s,8,8.98,s.notes[4].cents); // on time
  const r=s.feed(9.01,null).result;
  assert.equal(r.matched,4);assert.equal(r.pitch,80);assert.equal(r.timing,40);assert.equal(r.score,60);
});
test("timed practice cannot gain pitch credit across suspended frames",()=>{
  const s=new PracticeSession(cfg("timed"),0,0);
  s.feed(4,0);s.feed(10,0);
  assert.equal(s.view().result.pitch,0);assert.equal(s.view().result.timing,0);
});
test("practice history ignores corrupt records, caps retained results and handles unavailable storage",()=>{
  const result={date:new Date().toISOString(),raga:"Yaman",exercise:"foundation",difficulty:"beginner",mode:"guided",bpm:60,total:5,matched:5,pitch:90,timing:null,score:90};
  assert.deepEqual(parseHistory("broken"),[]);
  assert.deepEqual(parseHistory(JSON.stringify([null,{}, {...result,score:101}, result])),[result]);
  let history=[];for(let i=0;i<35;i++) history=addResult(history,result);
  assert.equal(history.length,30);
  const data=new Map();
  global.localStorage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
  assert.equal(saveHistory(history),true);assert.deepEqual(loadHistory(),history);
  global.localStorage={getItem(){throw Error("blocked")},setItem(){throw Error("blocked")}};
  assert.equal(saveHistory(history),false);assert.deepEqual(loadHistory(),[]);
  delete global.localStorage;
});

const { MelodyRecorder, swaraSegments, notationCsv, MAX_DURATION_MS, MAX_EVENTS }=require("../.test-build/studio/composition.js");
const { renderMelody, encodeWav, SAMPLE_RATE }=require("../.test-build/studio/render.js");
const { parseCompositions, loadCompositions, saveCompositions }=require("../.test-build/studio/storage.js");
const studioConfig={ragaId:"yaman",saHz:130.81,register:"middle",voice:"flute"};
function sampleClip(){
  const r=new MelodyRecorder(studioConfig,10);
  r.capture(10.1,0,.72);r.capture(10.2,0,.72);r.capture(10.4,204,.8);r.capture(10.7,null,.9);
  return r.finish(11,"clip1","Example","2026-12-19T00:00:00.000Z");
}
test("recording preserves note timing, dynamics, rests and discards duplicate control samples",()=>{
  const c=sampleClip();
  assert.equal(c.duration,1000);
  assert.deepEqual(c.points,[[0,null,0],[100,0,.72],[400,204,.8],[700,null,0]]);
  assert.deepEqual(swaraSegments(c).map(s=>[s.start,s.end,s.label]),[[0,100,"Rest"],[100,400,"Sa"],[400,700,"Re"],[700,1000,"Rest"]]);
  assert.match(notationCsv(c),/400,700,Re/);
  assert.equal(new MelodyRecorder(studioConfig,0).finish(1,"empty","Empty"),null);
});
test("recorder handles exact timestamp replacements, pitch bends, muted notes and recording cap",()=>{
  const r=new MelodyRecorder(studioConfig,0);
  r.capture(0,0,.5);r.capture(0,12,.8);r.capture(.1,193.7,.334);r.capture(.2,204,0);
  r.capture(.15,400,.8); // stale clock sample ignored
  r.capture(150,1200,1);
  const c=r.finish(200,"id","Example");
  assert.equal(c.duration,MAX_DURATION_MS);
  assert.deepEqual(c.points,[[0,12,.8],[100,194,.33],[200,null,0]]);
  const dense=new MelodyRecorder(studioConfig,0);
  for(let i=0;i<MAX_EVENTS+100;i++)dense.capture(i/1000,i%2===0?0:100,.8);
  assert.equal(dense.full,true);
  assert.ok(dense.finish(30,"dense","Dense").points.length<=MAX_EVENTS);
});
test("renderer uses consistent finite audio and fades end; WAV header matches PCM bytes",()=>{
  const c=sampleClip(), audio=renderMelody(c);
  assert.equal(audio.length,SAMPLE_RATE);
  assert.ok(audio.slice(0,2000).every(x=>x===0));
  assert.ok(audio.slice(4000,7000).some(x=>Math.abs(x)>.02));
  assert.ok(audio.every(x=>Number.isFinite(x)&&Math.abs(x)<.5));
  assert.equal(Math.abs(audio[audio.length-1]),0);
  const wav=encodeWav(audio), v=new DataView(wav);
  assert.equal(Buffer.from(wav).subarray(0,4).toString(),"RIFF");
  assert.equal(Buffer.from(wav).subarray(8,12).toString(),"WAVE");
  assert.equal(v.getUint32(24,true),SAMPLE_RATE);
  assert.equal(v.getUint32(40,true),audio.length*2);
  assert.equal(wav.byteLength,44+audio.length*2);
});
test("composition library validates bounded recordings, unique IDs and malformed data",()=>{
  const c=sampleClip();
  assert.deepEqual(parseCompositions(JSON.stringify([null,{...c,points:[[0,3000,.4]]},c,c,{...c,id:"bad",duration:999999}, {...c,id:"bad2",points:[[5,0,.5]]}])),[c]);
  assert.equal(parseCompositions("corrupt").length,0);
  assert.equal(parseCompositions(JSON.stringify(Array.from({length:12},(_,i)=>({...c,id:String(i)})))).length,10);
  const data=new Map();global.localStorage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
  assert.equal(saveCompositions([c]),true);assert.deepEqual(loadCompositions(),[c]);
  global.localStorage={getItem(){throw Error("blocked")},setItem(){throw Error("quota")}};
  assert.equal(saveCompositions([c]),false);assert.deepEqual(loadCompositions(),[]);
  delete global.localStorage;
});
test("studio replay is independent of live melody; pause, seek, resume and stop preserve audio-clock position",async()=>{
  const {contexts,timers}=installAudioMock(),audio=new AudioEngine();
  assert.equal(audio.playComposition(sampleClip()),false);
  await audio.start();const ctx=contexts[0];
  const events=[];audio.setMelodyObserver((...args)=>events.push(args));
  assert.equal(audio.playComposition(sampleClip()),true);
  assert.equal(ctx.sources.length,1);assert.equal(audio.compositionView().playing,true);
  ctx.currentTime=1.3;audio.play(204,.5);
  assert.deepEqual(events,[[1.3,204,.5]]);
  assert.ok(Math.abs(audio.compositionView().position-300)<1e-6);
  audio.pauseComposition();assert.equal(ctx.sources[0].stopped,true);
  ctx.currentTime=1.6;assert.ok(Math.abs(audio.compositionView().position-300)<1e-6);
  audio.seekComposition(500);audio.playComposition(sampleClip());
  assert.equal(ctx.sources[1].offset,.5);assert.equal(audio.compositionView().playing,true);
  ctx.currentTime=1.8;audio.seekComposition(700);
  assert.equal(ctx.sources[1].stopped,true);assert.equal(ctx.sources[2].offset,.7);
  const source=ctx.sources[2];source.onended();
  assert.equal(audio.compositionView().playing,false);assert.equal(audio.compositionView().position,1000);
  audio.playComposition(sampleClip());assert.equal(ctx.sources[3].offset,0);
  audio.stopComposition();assert.equal(audio.compositionView().position,0);
  audio.playComposition(sampleClip());audio.stop();
  assert.equal(ctx.sources[4].stopped,true);assert.equal(audio.compositionView().id,null);assert.equal(timers.size,0);
});
