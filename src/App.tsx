import { useEffect, useMemo, useRef, useState } from "react";
import { HandLandmarker } from "@mediapipe/tasks-vision";
import { RAGAS, SA_NAMES, Tradition } from "./music/ragas";
import { resolve, saFrequency, nearestIndex } from "./music/engine";
import { AudioEngine } from "./audio/audio";
import { createTracker, readHand } from "./hands";
import { OneEuro } from "./filter";
import { Wiggle, murkiSequence } from "./gamaka";

const W = 960, H = 540;
// Active zone (fraction of camera view): keep your hand inside this box to reach the full range.
const ZX0 = 0.2, ZX1 = 0.8, ZY0 = 0.15, ZY1 = 0.85;
const zone = (v: number, a: number, b: number) => Math.min(Math.max((v - a) / (b - a), 0), 1);
const TRAIL_SECS = 5, TR_TOP = 60, TR_BOT = H - 110, MURKI_STEP = 0.07;

export default function App() {
  const [started, setStarted] = useState(false);
  const [status, setStatus] = useState("Press Start to enable audio and camera.");
  const [tradition, setTradition] = useState<Tradition>("Hindustani");
  const [ragaId, setRagaId] = useState("yaman");
  const [sa, setSa] = useState(2); // D
  const [drone, setDrone] = useState(true);
  const [free, setFree] = useState(false);
  const [gamaka, setGamaka] = useState(true);
  const [trail, setTrail] = useState(true);
  const [readout, setReadout] = useState({ label: "-", dev: 0, on: false });

  const ragaList = useMemo(() => RAGAS.filter((r) => r.tradition === tradition), [tradition]);
  const raga = RAGAS.find((r) => r.id === ragaId) ?? ragaList[0];

  const audio = useRef(new AudioEngine());
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const input = useRef({ x: 0.5, y: 0.5, gate: false, source: "none" as "none" | "hand" | "pointer" });
  const fx = useRef(new OneEuro()), fy = useRef(new OneEuro()), gateRef = useRef(false);
  const wiggle = useRef(new Wiggle()), orn = useRef({ depth: 0, hz: 0 }), phase = useRef(0);
  const prevY = useRef({ v: 0, t: 0 }), flick = useRef(false);
  const murki = useRef({ start: 0, seq: [] as number[] });
  const history = useRef<{ t: number; c: number | null }[]>([]);
  const ragaRef = useRef(raga); ragaRef.current = raga;
  const opts = useRef({ free, gamaka, trail }); opts.current = { free, gamaka, trail };

  useEffect(() => { if (!ragaList.some((r) => r.id === ragaId)) setRagaId(ragaList[0].id); }, [ragaList, ragaId]);
  useEffect(() => { audio.current.setSa(saFrequency(sa)); }, [sa, started]);
  useEffect(() => { audio.current.setDrone(drone && started); }, [drone, started]);

  async function start() {
    audio.current.start();
    setStarted(true);
    setStatus("Loading hand tracker...");
    let tracker: HandLandmarker | null = null;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: W, height: H } });
      video.current!.srcObject = stream;
      await video.current!.play();
      tracker = await createTracker();
      setStatus("Pinch to sound. Wobble your hand slightly for andolan / gamak; flick it upward for a murki.");
    } catch {
      setStatus("Camera or tracker unavailable. You can still play by holding the mouse down on the stage.");
    }
    loop(tracker);
  }

  function loop(tracker: HandLandmarker | null) {
    const ctx = canvas.current!.getContext("2d")!;
    let lastKey = "", lastT = performance.now() / 1000;
    const frame = () => {
      const v = video.current!, now = performance.now() / 1000, dt = Math.min(now - lastT, 0.1);
      lastT = now;
      ctx.save(); ctx.clearRect(0, 0, W, H);
      if (v.readyState >= 2) { ctx.translate(W, 0); ctx.scale(-1, 1); ctx.globalAlpha = 0.45; ctx.drawImage(v, 0, 0, W, H); }
      ctx.restore();

      flick.current = false;
      if (tracker && v.readyState >= 2) {
        const res = tracker.detectForVideo(v, performance.now());
        if (res.landmarks.length) {
          const h = readHand(res.landmarks[0]);
          if (h.ratio < 0.3) gateRef.current = true; else if (h.ratio > 0.45) gateRef.current = false;
          const sx = zone(fx.current.filter(h.x, now), ZX0, ZX1), sy = zone(fy.current.filter(h.y, now), ZY0, ZY1);
          orn.current = wiggle.current.feed(zone(h.x, ZX0, ZX1), sx, now);
          const vy = prevY.current.t ? (sy - prevY.current.v) / Math.max(now - prevY.current.t, 1e-3) : 0;
          prevY.current = { v: sy, t: now };
          flick.current = vy < -1.6; // quick upward flick
          input.current = { x: sx, y: sy, gate: gateRef.current, source: "hand" };
        } else if (input.current.source === "hand") {
          fx.current.reset(); fy.current.reset(); wiggle.current.reset(); prevY.current.t = 0; gateRef.current = false;
          orn.current = { depth: 0, hz: 0 };
          input.current = { ...input.current, gate: false, source: "none" };
        }
      }
      if (input.current.source !== "hand") orn.current = { depth: 0, hz: 0 };

      const o = opts.current, { x, y, gate } = input.current;
      const r = resolve(x, ragaRef.current, o.free);
      let cents = r.cents;

      // Murki (flick) takes over pitch briefly; otherwise andolan/gamak from wobble.
      if (o.gamaka && gate && flick.current && !murki.current.seq.length)
        murki.current = { start: now, seq: murkiSequence(r.notes, r.index) };
      const m = murki.current;
      if (m.seq.length) {
        const step = Math.floor((now - m.start) / MURKI_STEP);
        if (step < m.seq.length) cents = m.seq[step]; else m.seq = [];
      } else if (o.gamaka && gate && orn.current.depth > 0) {
        const f = Math.min(Math.max(orn.current.hz || 3, 2), 9); // slow = andolan, fast = gamak
        phase.current += 2 * Math.PI * f * dt;
        cents += (f < 5.5 ? 35 : 80) * orn.current.depth * Math.sin(phase.current);
      }

      // pitch trail
      const hist = history.current;
      if (gate) hist.push({ t: now, c: cents });
      else if (hist.length && hist[hist.length - 1].c !== null) hist.push({ t: now, c: null });
      while (hist.length && now - hist[0].t > TRAIL_SECS) hist.shift();
      const ty = (c: number) => TR_BOT - (c / 1200) * (TR_BOT - TR_TOP);
      if (o.trail) {
        ctx.lineWidth = 1; ctx.strokeStyle = "rgba(239,230,210,0.18)";
        r.notes.forEach((n) => { ctx.beginPath(); ctx.moveTo(0, ty(n.cents)); ctx.lineTo(W, ty(n.cents)); ctx.stroke(); });
        ctx.strokeStyle = "#f2a900"; ctx.lineWidth = 3; ctx.beginPath();
        let pen = false;
        hist.forEach((p) => {
          if (p.c === null) { pen = false; return; }
          const px = W - ((now - p.t) / TRAIL_SECS) * W;
          if (pen) ctx.lineTo(px, ty(p.c)); else { ctx.moveTo(px, ty(p.c)); pen = true; }
        });
        ctx.stroke();
      }

      ctx.setLineDash([8, 8]); ctx.strokeStyle = "rgba(63,167,160,0.8)"; ctx.lineWidth = 2;
      ctx.strokeRect(ZX0 * W, ZY0 * H, (ZX1 - ZX0) * W, (ZY1 - ZY0) * H); ctx.setLineDash([]);

      // swara strip
      const padX = 60, span = W - padX * 2;
      r.notes.forEach((n, i) => {
        const nx = padX + (i / (r.notes.length - 1)) * span, on = gate && i === r.index;
        ctx.fillStyle = on ? "#f2a900" : "rgba(239,230,210,0.75)";
        ctx.font = `${on ? 34 : 26}px "Tiro Devanagari Hindi", serif`; ctx.textAlign = "center";
        ctx.fillText(n.label, nx, H - 40); ctx.fillRect(nx - 1, H - 30, 2, 12);
      });
      ctx.beginPath(); ctx.arc(padX + x * span, y * (H - 90), gate ? 18 : 10, 0, Math.PI * 2);
      ctx.fillStyle = "#f2a900"; ctx.strokeStyle = "#f2a900"; ctx.lineWidth = 3;
      if (gate) ctx.fill(); else ctx.stroke();

      audio.current.play(gate ? cents : null, 1 - y);

      // cents readout: deviation from the nearest swara of the raga
      const ni = nearestIndex(r.notes, cents), dev = Math.round(cents - r.notes[ni].cents);
      const key = gate ? `${r.notes[ni].label}|${dev}` : "off";
      if (key !== lastKey) { lastKey = key; setReadout({ label: gate ? r.notes[ni].label : "-", dev, on: gate }); }
      requestAnimationFrame(frame);
    };
    frame();
  }

  const pointer = (e: React.PointerEvent<HTMLCanvasElement>, down?: boolean) => {
    if (input.current.source === "hand") return;
    const b = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - b.left) / b.width * W - 60) / (W - 120);
    input.current = { x: Math.min(Math.max(px, 0), 1), y: (e.clientY - b.top) / b.height,
      gate: down ?? input.current.gate, source: "pointer" };
  };

  return (
    <main>
      <header>
        <h1>Naada</h1>
        <p>{raga.tradition} · Raga {raga.name} · Sa = {SA_NAMES[sa]}</p>
      </header>

      <div className="controls">
        <label>Tradition
          <select value={tradition} onChange={(e) => setTradition(e.target.value as Tradition)}>
            <option>Hindustani</option><option>Carnatic</option>
          </select>
        </label>
        <label>Raga
          <select value={ragaId} onChange={(e) => setRagaId(e.target.value)}>
            {ragaList.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </label>
        <label>Sa
          <select value={sa} onChange={(e) => setSa(Number(e.target.value))}>
            {SA_NAMES.map((n, i) => <option key={n} value={i}>{n}</option>)}
          </select>
        </label>
        <label>Pitch mode
          <select value={free ? "free" : "raga"} onChange={(e) => setFree(e.target.value === "free")}>
            <option value="raga">Raga-safe</option><option value="free">Free</option>
          </select>
        </label>
        <label className="check"><input type="checkbox" checked={drone} onChange={(e) => setDrone(e.target.checked)} /> Drone</label>
        <label className="check"><input type="checkbox" checked={gamaka} onChange={(e) => setGamaka(e.target.checked)} /> Gamaka</label>
        <label className="check"><input type="checkbox" checked={trail} onChange={(e) => setTrail(e.target.checked)} /> Pitch trail</label>
        {!started && <button onClick={start}>Start</button>}
      </div>

      <div className="stage">
        <video ref={video} playsInline muted hidden />
        <canvas ref={canvas} width={W} height={H}
          onPointerDown={(e) => pointer(e, true)} onPointerMove={(e) => pointer(e)}
          onPointerUp={(e) => pointer(e, false)} onPointerLeave={(e) => pointer(e, false)} />
        <div className="readout">
          <span className="swara">{readout.label}</span>
          {readout.on && <span> {readout.dev > 0 ? "+" : ""}{readout.dev} cents</span>}
          <div className="meter" aria-hidden><i style={{ left: `${50 + Math.max(-50, Math.min(50, readout.dev))}%` }} /></div>
        </div>
      </div>
      <p className="status">{status}</p>
    </main>
  );
}
