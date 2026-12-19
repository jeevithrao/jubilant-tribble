import { useEffect, useMemo, useRef, useState } from "react";
import { HandLandmarker } from "@mediapipe/tasks-vision";
import { RAGAS, SA_NAMES, Tradition } from "./music/ragas";
import { resolve, saFrequency, nearestIndex, PitchMode, ragaNotes } from "./music/engine";
import { AudioEngine, Voice, Register, DroneTuning, melodyFrequency } from "./audio/audio";
import { DRONE_PATTERNS } from "./audio/synthesis";
import { createTracker, readHands } from "./hands";
import { OneEuro } from "./filter";
import { Wiggle, murkiSequence } from "./gamaka";
import { clamp01, zone, cameraError } from "./gesture";
import { discreteInterface, HeldNotes, keyIndex, PlayingInterface } from "./play/input";
import { SwaraSurface } from "./play/SwaraSurface";
import { StudioPanel } from "./studio/StudioPanel";
import { Composition, MelodyRecorder, MAX_COMPOSITIONS, MAX_DURATION_MS } from "./studio/composition";
import { loadCompositions, saveCompositions } from "./studio/storage";
import { PlaybackView } from "./studio/player";
import { PracticePanel } from "./practice/PracticePanel";
import { PracticeConfig, PracticeSession, PracticeView } from "./practice/engine";
import { addResult, loadHistory, saveHistory } from "./practice/history";
import { TalaPanel } from "./rhythm/TalaPanel";
import { TalaId, talaFor } from "./rhythm/talas";
import { BeatPosition } from "./rhythm/transport";
import { ArmedPinch, ControlRole, expressionTarget, HandPreference, HandRoles, HandSample, SettingsGesture, SettingTarget, settingsTarget, SETTING_LABELS } from "./play/twoHands";

const W = 960, H = 540;
// Active zone (fraction of camera view): keep your hand inside this box to reach the full range.
const ZX0 = 0.2, ZX1 = 0.8, ZY0 = 0.15, ZY1 = 0.85;
const FREE_ZONE = { x0: .055, x1: .945, y0: .08, y1: .84 };
const GESTURE_ZONE = { x0: ZX0, x1: ZX1, y0: ZY0, y1: ZY1 };
const DIRECT_VOLUME = .72;
const INTERFACES: { id: PlayingInterface; label: string }[] = [
  { id: "gesture", label: "Camera gestures" }, { id: "wheel", label: "Swara wheel" },
  { id: "keyboard", label: "Swara keyboard" }, { id: "freehand", label: "Freehand" },
];
const TRAIL_SECS = 5, TR_TOP = 60, TR_BOT = H - 110, MURKI_STEP = 0.07;

export default function App() {
  const [started, setStarted] = useState(false);
  const [audioReady, setAudioReady] = useState(false);
  const [compositions,setCompositions]=useState(loadCompositions);
  const [selectedCompositionId,setSelectedCompositionId]=useState<string|null>(null);
  const [recording,setRecording]=useState(false);
  const [recordElapsed,setRecordElapsed]=useState(0);
  const [studioSaved,setStudioSaved]=useState(true);
  const [studioMessage,setStudioMessage]=useState("");
  const [playback,setPlayback]=useState<PlaybackView>({id:null,playing:false,position:0,duration:0});
  const [practiceView, setPracticeView] = useState<PracticeView|null>(null);
  const [practiceConfig, setPracticeConfig] = useState<PracticeConfig|null>(null);
  const [practiceRunning, setPracticeRunning] = useState(false);
  const [practiceMessage, setPracticeMessage] = useState("");
  const [practiceHistory, setPracticeHistory] = useState(loadHistory);
  const [practiceSaved, setPracticeSaved] = useState(true);
  const [playingInterface, setPlayingInterface] = useState<PlayingInterface>("gesture");
  const [status, setStatus] = useState("Press Start to enable audio and camera.");
  const [tradition, setTradition] = useState<Tradition>("Hindustani");
  const [ragaId, setRagaId] = useState("yaman");
  const [sa, setSa] = useState(2); // D
  const [drone, setDrone] = useState(true);
  const [mode, setMode] = useState<PitchMode>("swara");
  const [voice, setVoice] = useState<Voice>("flute");
  const [volume, setVolume] = useState(65);
  const [register, setRegister] = useState<Register>("middle");
  const [droneTuning, setDroneTuning] = useState<DroneTuning>("pa");
  const [droneLevel, setDroneLevel] = useState(55);
  const [droneSpacing, setDroneSpacing] = useState(0.9);
  const [rhythm, setRhythm] = useState(false);
  const [talaId, setTalaId] = useState<TalaId>("teentaal");
  const [bpm, setBpm] = useState(80);
  const [rhythmLevel, setRhythmLevel] = useState(50);
  const [beatPosition, setBeatPosition] = useState<BeatPosition | null>(null);
  const [pinch, setPinch] = useState(30);
  const [dual, setDual] = useState(false);
  const [handPreference, setHandPreference] = useState<HandPreference>("auto");
  const [swapHands, setSwapHands] = useState(false);
  const [controlRole, setControlRole] = useState<ControlRole>("expression");
  const [handInfo, setHandInfo] = useState("");
  const [selectedSetting, setSelectedSetting] = useState<SettingTarget | null>(null);
  const [gamaka, setGamaka] = useState(false);
  const [cameraState, setCameraState] = useState<"off" | "requesting" | "loading" | "ready" | "error">("off");
  const [tracking, setTracking] = useState(false);
  const [trail, setTrail] = useState(true);
  const [readout, setReadout] = useState({ label: "-", dev: 0, on: false });

  const ragaList = useMemo(() => RAGAS.filter((r) => r.tradition === tradition), [tradition]);
  const raga = ragaList.find((r) => r.id === ragaId) ?? ragaList[0];
  const notes = useMemo(() => ragaNotes(raga), [raga]);
  const tala = talaFor(talaId, tradition);
  const isDiscrete = discreteInterface(playingInterface);
  const activeIndex = readout.on ? notes.findIndex(n => n.label === readout.label) : -1;
  const droneSwara = { pa: "P", ma: "m", ni: "N", komalNi: "n", sa: "S" } as const;
  const droneMatches = raga.swaras.includes(droneSwara[droneTuning]);
  const dronePattern = DRONE_PATTERNS.find(p => p.id === droneTuning)!;

  const audio = useRef(new AudioEngine());
  const compositionRef=useRef(compositions);
  const recorderRef=useRef<MelodyRecorder|null>(null);
  const lastRecordClock=useRef(0), lastStudioUpdate=useRef(0);
  const playbackRef=useRef(playback);
  const selectedComposition=compositions.find(c=>c.id===selectedCompositionId)??compositions[0]??null;
  const practiceSession = useRef<PracticeSession|null>(null);
  const practiceRestoreRhythm = useRef(false);
  const practiceLastUpdate = useRef(0);
  const practiceHistoryRef = useRef(practiceHistory);
  const beatRef = useRef<BeatPosition | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const running = useRef(false), runId = useRef(0), cameraId = useRef(0);
  const raf = useRef<number | undefined>();
  const streamRef = useRef<MediaStream | null>(null);
  const trackerRef = useRef<HandLandmarker | null>(null);
  const delegateRef = useRef<"GPU" | "CPU" | null>(null);
  const activePointer = useRef<number | null>(null);
  const lastVideoTime = useRef(-1), lastHandTime = useRef(0);
  const trackingRef = useRef(false);
  const handRoles = useRef(new HandRoles());
  const melodyPinch = useRef(new ArmedPinch()), controlPinch = useRef(new ArmedPinch());
  const settingGesture = useRef(new SettingsGesture());
  const controlSample = useRef<HandSample | null>(null);
  const controlBend = useRef(false);
  const controlX = useRef(new OneEuro()), controlY = useRef(new OneEuro());
  const expression = useRef({ volume: .5, bend: 0, gate: false });
  const infoRef = useRef(""), settingRef = useRef<SettingTarget | null>(null);
  const input = useRef({ x: 0.5, y: 0.5, gate: false, source: "none" as "none" | "hand" | "pointer" });
  const fx = useRef(new OneEuro()), fy = useRef(new OneEuro()), gateRef = useRef(false);
  const wiggle = useRef(new Wiggle()), orn = useRef({ depth: 0, hz: 0 }), phase = useRef(0);
  const prevY = useRef({ v: 0, t: 0 }), flick = useRef(false);
  const murki = useRef({ start: 0, seq: [] as number[] });
  const history = useRef<{ t: number; c: number | null }[]>([]);
  const ragaRef = useRef(raga); ragaRef.current = raga;
  const playingRef = useRef<PlayingInterface>(playingInterface);
  const heldNotes = useRef(new HeldNotes());
  const opts = useRef({ mode, gamaka, trail, pinch, dual, handPreference, swapHands, controlRole });
  opts.current = { mode, gamaka, trail, pinch, dual, handPreference, swapHands, controlRole };
  const previousSwara = useRef<{ raga: string; mode: PitchMode; index: number } | null>(null);
  const lastMurki = useRef(0);

  useEffect(() => { if (!ragaList.some((r) => r.id === ragaId)) setRagaId(ragaList[0].id); }, [ragaList, ragaId]);
  useEffect(() => { audio.current.setSa(saFrequency(sa)); }, [sa, started]);
  useEffect(() => { audio.current.setDrone(drone && started); }, [drone, started]);
  useEffect(() => { audio.current.setVoice(voice); }, [voice]);
  useEffect(() => { audio.current.setMasterVolume(volume / 100); }, [volume]);
  useEffect(() => { audio.current.setRegister(register); }, [register]);
  useEffect(() => { audio.current.setDroneTuning(droneTuning); }, [droneTuning]);
  useEffect(() => { audio.current.setDroneLevel(droneLevel / 100); }, [droneLevel]);
  useEffect(() => { audio.current.setDroneSpacing(droneSpacing); }, [droneSpacing]);
  useEffect(() => { if (talaId !== tala.id) setTalaId(tala.id); }, [talaId, tala]);
  useEffect(() => { audio.current.configureRhythm(tala, bpm, rhythmLevel / 100); }, [tala, bpm, rhythmLevel]);
  useEffect(() => {
    audio.current.setRhythm(rhythm && started);
    if (!rhythm || !started) { beatRef.current = null; setBeatPosition(null); }
  }, [rhythm, started]);
  useEffect(() => {
    murki.current.seq = []; phase.current = 0; previousSwara.current = null;
    if (discreteInterface(playingRef.current)) { heldNotes.current.clear(); audio.current.play(null); }
  }, [raga.id, mode, gamaka]);

  useEffect(() => {
    resetInput(); markTracking(false);
  }, [dual, handPreference, swapHands, controlRole]);

  function updateCompositions(next:Composition[]){
    compositionRef.current=next;setCompositions(next);setStudioSaved(saveCompositions(next));
  }
  function refreshPlayback(){
    const next=audio.current.compositionView(), old=playbackRef.current;
    if(next.id!==old.id||next.playing!==old.playing||next.position!==old.position||next.duration!==old.duration){
      playbackRef.current=next;setPlayback(next);
    }
  }
  function beginRecording(){
    const clock=audio.current.clockTime();
    if(clock===null||recorderRef.current||compositionRef.current.length>=MAX_COMPOSITIONS||audio.current.compositionView().playing)return;
    const recorder=new MelodyRecorder({ragaId:raga.id,saHz:saFrequency(sa),register,voice},clock);
    recorderRef.current=recorder;lastRecordClock.current=clock;setRecordElapsed(0);setRecording(true);setStudioMessage("");
    audio.current.setMelodyObserver((t,c,v)=>{recorder.capture(t,c,v);lastRecordClock.current=t;});
  }
  function finishRecording(reason=""){
    const recorder=recorderRef.current;if(!recorder)return;
    recorderRef.current=null;audio.current.setMelodyObserver(null);setRecording(false);
    const clock=audio.current.clockTime()??lastRecordClock.current;
    const id=typeof crypto.randomUUID==="function"?crypto.randomUUID():`melody-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const title=`Melody ${new Date().toLocaleString(undefined,{month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"})}`;
    const clip=recorder.finish(clock,id,title);
    if(!clip){setStudioMessage("No sounding notes recorded.");return;}
    audio.current.stopComposition();refreshPlayback();
    updateCompositions([clip,...compositionRef.current]);setSelectedCompositionId(clip.id);
    setStudioMessage(reason?reason+" Melody saved.":"Melody saved.");
  }
  function selectComposition(id:string){
    audio.current.stopComposition();refreshPlayback();setSelectedCompositionId(id);setStudioMessage("");
  }
  function playSelectedComposition(){
    if(!selectedComposition||recorderRef.current)return;
    try{if(!audio.current.playComposition(selectedComposition)){setStudioMessage("Start audio to play.");return;}refreshPlayback();setStudioMessage("");}
    catch{setStudioMessage("This melody could not be played. Try exporting WAV.");}
  }
  function renameSelected(title:string){
    if(!selectedComposition||recorderRef.current||!title.trim())return;
    updateCompositions(compositionRef.current.map(c=>c.id===selectedComposition.id?{...c,title:title.trim().slice(0,60)}:c));
  }
  function deleteSelected(){
    if(!selectedComposition||recorderRef.current)return;
    audio.current.stopComposition();refreshPlayback();
    const next=compositionRef.current.filter(c=>c.id!==selectedComposition.id);
    updateCompositions(next);setSelectedCompositionId(next[0]?.id??null);setStudioMessage("Melody deleted.");
  }
  function studioTick(){
    const clock=audio.current.clockTime();if(clock===null)return;
    const recorder=recorderRef.current;
    if(recorder&&(recorder.elapsed(clock)>=MAX_DURATION_MS||recorder.full)){finishRecording("Recording limit reached.");return;}
    if(clock-lastStudioUpdate.current>=.1||clock<lastStudioUpdate.current){
      lastStudioUpdate.current=clock;
      if(recorder)setRecordElapsed(recorder.elapsed(clock));
      refreshPlayback();
    }
  }

  function updatePracticeHistory(next: typeof practiceHistory) {
    practiceHistoryRef.current=next; setPracticeHistory(next); setPracticeSaved(saveHistory(next));
  }
  function restorePracticeRhythm() {
    if (practiceRestoreRhythm.current) {
      practiceRestoreRhythm.current=false; audio.current.setRhythm(false); setRhythm(false);
    }
  }
  function cancelPractice(message = "") {
    const active=practiceSession.current!==null;
    practiceSession.current=null; restorePracticeRhythm();
    setPracticeRunning(false); setPracticeView(null); setPracticeConfig(null);
    setPracticeMessage(active?message||"Exercise ended. Unfinished results are not saved.":"");
  }
  function beginPractice(config: PracticeConfig) {
    const clock=audio.current.clockTime();
    if (clock===null || !running.current) {setPracticeMessage("Start audio before beginning an exercise.");return;}
    cancelPractice(); resetInput();
    let anchor: number|undefined;
    if(config.mode==="timed"){
      practiceRestoreRhythm.current=!rhythm;
      audio.current.configureRhythm(tala,bpm,rhythmLevel/100);
      audio.current.setRhythm(true);setRhythm(true);
      anchor=audio.current.restartRhythm()??undefined;
      if(anchor===undefined){restorePracticeRhythm();setPracticeMessage("Rhythm could not start.");return;}
    }
    const session=new PracticeSession(config,clock,anchor);
    practiceSession.current=session;practiceLastUpdate.current=clock;
    setPracticeConfig(config);setPracticeView(session.view());setPracticeRunning(true);setPracticeMessage("");
  }
  function feedPractice(cents: number|null) {
    const session=practiceSession.current;if(!session)return;
    const now=audio.current.clockTime();if(now===null)return;
    const view=session.feed(now,cents);
    if(view.result){
      practiceSession.current=null;restorePracticeRhythm();setPracticeRunning(false);setPracticeView(view);
      updatePracticeHistory(addResult(practiceHistoryRef.current,view.result));return;
    }
    if(now-practiceLastUpdate.current>=.075){practiceLastUpdate.current=now;setPracticeView(view);}
  }
  useEffect(()=>{
    if(practiceSession.current)cancelPractice("Settings changed. Start a new exercise.");
    else {setPracticeView(null);setPracticeConfig(null);}
  },[raga.id,sa,register,mode,gamaka,playingInterface,bpm,tala.id,dual,handPreference,swapHands,controlRole]);

  function reportHands(message: string, target: SettingTarget | null = null) {
    if (infoRef.current !== message) { infoRef.current = message; setHandInfo(message); }
    if (settingRef.current !== target) { settingRef.current = target; setSelectedSetting(target); }
  }

  function resetControl() {
    controlPinch.current.reset(); settingGesture.current.reset();
    controlX.current.reset(); controlY.current.reset();
    controlSample.current = null; controlBend.current = false;
  }

  function resetInput(preserveRoles = false) {
    heldNotes.current.clear();
    if (!preserveRoles) handRoles.current.reset();
    melodyPinch.current.reset();
    resetControl();
    expression.current = { volume: .5, bend: 0, gate: false };
    reportHands("");
    input.current = { ...input.current, gate: false, source: "none" };
    activePointer.current = null;
    fx.current.reset(); fy.current.reset(); wiggle.current.reset();
    prevY.current = { v: 0, t: 0 }; gateRef.current = false;
    orn.current = { depth: 0, hz: 0 }; flick.current = false; phase.current = 0;
    murki.current = { start: 0, seq: [] }; previousSwara.current = null;
    audio.current.play(null);
  }

  function cycleSetting(target: SettingTarget) {
    if(recorderRef.current&&target!=="mode"){setStatus("Finish recording before changing raga or Sa.");return;}
    if (target === "raga") {
      const list = RAGAS.filter(item => item.tradition === ragaRef.current.tradition);
      setRagaId(id => list[(list.findIndex(item => item.id === id) + 1) % list.length].id);
    } else if (target === "sa") setSa(i => (i + 1) % SA_NAMES.length);
    else setMode(current => {
      const modes: PitchMode[] = ["swara", "glide", "free"];
      return modes[(modes.indexOf(current) + 1) % modes.length];
    });
    setStatus(`Control hand: changed ${SETTING_LABELS[target]}. Open your fingers before the next change.`);
  }

  function updateDirectAudio() {
    if (!running.current || !discreteInterface(playingRef.current)) return;
    const n = heldNotes.current.current;
    const currentNotes = ragaNotes(ragaRef.current);
    audio.current.play(n === null ? null : currentNotes[n]?.cents ?? null, DIRECT_VOLUME);
  }

  function holdDirect(token: string, index: number) {
    if (!running.current || !discreteInterface(playingRef.current) || document.hidden || !document.hasFocus()) return;
    heldNotes.current.hold(token, index, ragaRef.current.swaras.length + 1);
    updateDirectAudio();
  }

  function releaseDirect(token: string) {
    heldNotes.current.release(token);
    updateDirectAudio();
  }

  function switchInterface(next: PlayingInterface) {
    if (next === playingRef.current) return;
    resetInput();
    history.current = [];
    if (playingRef.current === "gesture") {
      releaseCamera(); markTracking(false); setCameraState("off");
    }
    playingRef.current = next;
    setPlayingInterface(next);
    setReadout({ label: "-", dev: 0, on: false });
    if (!running.current) setStatus("Start audio when you are ready to play.");
    else if (next === "gesture") setStatus("Enable the camera to play with gestures, or use the stage with your mouse.");
    else if (next === "freehand") setStatus("Freehand ready. Hold and move across the stage to control pitch and volume.");
    else setStatus("Hold a swara or use the displayed letter keys. Release to stop the note.");
  }

  function markTracking(on: boolean) {
    if (trackingRef.current !== on) { trackingRef.current = on; setTracking(on); }
  }

  function releaseCamera() {
    cameraId.current++;
    const tracker = trackerRef.current;
    trackerRef.current = null; delegateRef.current = null;
    if (tracker) { try { tracker.close(); } catch (error) { console.warn(error); } }
    streamRef.current?.getTracks().forEach(t => t.stop());
    streamRef.current = null;
    if (video.current) { video.current.pause(); video.current.srcObject = null; }
    lastVideoTime.current = -1; lastHandTime.current = 0;
    resetInput();
  }

  function dispose() {
    running.current = false; runId.current++;
    recorderRef.current=null;audio.current.setMelodyObserver(null);
    practiceSession.current=null;practiceRestoreRhythm.current=false;
    if (raf.current !== undefined) cancelAnimationFrame(raf.current);
    raf.current = undefined;
    releaseCamera();
    audio.current.stop();
    beatRef.current = null;
    history.current = []; lastMurki.current = 0;
    canvas.current?.getContext("2d")?.clearRect(0, 0, W, H);
  }

  useEffect(() => {
    const release = () => { if (document.hidden || !document.hasFocus()) { finishRecording("Recording ended when the window lost focus.");audio.current.pauseComposition();refreshPlayback();resetInput(); if(practiceSession.current)cancelPractice("Practice interrupted when the window lost focus. Start again."); } };
    const down = (event: KeyboardEvent) => {
      if (!running.current || !discreteInterface(playingRef.current) || event.ctrlKey || event.altKey || event.metaKey) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || target.closest("input, select, textarea, [contenteditable=true]"))) return;
      const index = keyIndex(event.code, ragaRef.current.swaras.length + 1);
      if (index === null) return;
      event.preventDefault();
      if (!event.repeat) holdDirect("key:" + event.code, index);
    };
    const up = (event: KeyboardEvent) => releaseDirect("key:" + event.code);
    document.addEventListener("visibilitychange", release);
    window.addEventListener("blur", release);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      document.removeEventListener("visibilitychange", release);
      window.removeEventListener("blur", release);
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      dispose();
    };
  }, []);

  function stopCamera() {
    releaseCamera(); markTracking(false); setCameraState("off");
    setStatus("Camera off. Hold the mouse or touch the stage to play.");
  }

  async function startCamera() {
    releaseCamera(); markTracking(false);
    const id = cameraId.current;
    const valid = () => running.current && cameraId.current === id;
    setCameraState("requesting"); setStatus("Waiting for camera permission…");
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setCameraState("error");
      setStatus("Camera requires HTTPS or localhost. Open the local Vite URL in Chrome or Edge.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false, video: { facingMode: "user", width: { ideal: W }, height: { ideal: H } }
      });
      if (!valid()) { stream.getTracks().forEach(t => t.stop()); return; }
      streamRef.current = stream;
      const v = video.current!;
      v.srcObject = stream;
      await v.play();
      if (!valid()) return;
      stream.getVideoTracks().forEach(t => t.addEventListener("ended", () => {
        if (!valid()) return;
        releaseCamera(); markTracking(false); setCameraState("error");
        setStatus("Camera disconnected. Reconnect it and retry, or use the stage with your mouse.");
      }, { once: true }));
    } catch (error) {
      if (!valid()) return;
      console.warn("Camera startup failed.", error);
      releaseCamera(); setCameraState("error"); setStatus(cameraError(error));
      return;
    }
    await activateTracker(id);
  }

  async function activateTracker(id: number, preferCpu = false) {
    const valid = () => running.current && cameraId.current === id;
    if (!valid()) return;
    setCameraState("loading");
    setStatus(preferCpu ? "GPU tracking failed. Switching to CPU…" : "Camera on. Loading hand tracker (the first model download needs internet)…");
    let timeout: number | undefined;
    let expired = false;
    const pending = createTracker(preferCpu).then(result => {
      if (expired || !valid()) { result.tracker.close(); throw new Error("Tracker startup cancelled"); }
      return result;
    });
    try {
      const result = await Promise.race([pending, new Promise<never>((_, reject) => {
        timeout = window.setTimeout(() => { expired = true; reject(new Error("Hand tracker load timed out")); }, 30000);
      })]);
      if (!valid()) { result.tracker.close(); return; }
      trackerRef.current = result.tracker; delegateRef.current = result.delegate;
      setCameraState("ready");
      setStatus(`Hand tracking ready (${result.delegate}). Open fingers to arm, then pinch to play. Release to stop.`);
    } catch (error) {
      if (!valid()) return;
      console.error("Hand tracker initialization failed.", error);
      setCameraState("error");
      setStatus("Camera is on, but the hand tracker could not load. Check internet/model access and retry, or play with the mouse.");
    } finally { window.clearTimeout(timeout); }
  }

  async function start(withCamera: boolean) {
    if (running.current) return;
    running.current = true;
    const id = ++runId.current;
    setStarted(true);
    setStatus("Starting audio…");
    try {
      await audio.current.start();
      if (!running.current || id !== runId.current) return;
      audio.current.setSa(saFrequency(sa));
      audio.current.setDrone(drone);
      setAudioReady(true);
      loop();
      if (withCamera && playingRef.current === "gesture") void startCamera();
      else if (discreteInterface(playingRef.current)) setStatus("Ready. Hold a swara or use the displayed letter keys.");
      else setStatus("Ready. Hold the mouse or touch the stage to play.");
    } catch (error) {
      if (!running.current || id !== runId.current) return;
      console.error("Audio startup failed.", error);
      dispose(); setStarted(false);setAudioReady(false);
      setStatus("Audio could not start. Click Start to retry and check your browser's sound permissions.");
    }
  }

  function stop() {
    finishRecording();cancelPractice();setAudioReady(false);
    dispose(); refreshPlayback(); markTracking(false); setStarted(false); setCameraState("off");
    setReadout({ label: "-", dev: 0, on: false });
    setBeatPosition(null);
    setStatus("Stopped. Start when you are ready to play.");
  }

  function loop() {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable");
    let lastKey = "", lastT = performance.now() / 1000;
    const frame = () => {
      if (!running.current) return;
      const v = video.current!, now = performance.now() / 1000, dt = Math.min(now - lastT, 0.1);
      lastT = now;
      ctx.clearRect(0, 0, W, H);

      flick.current = false;
      const tracker = trackerRef.current;
      if (playingRef.current === "gesture" && tracker && v.readyState >= 2 && v.currentTime !== lastVideoTime.current) {
        lastVideoTime.current = v.currentTime;
        try {
          const res = tracker.detectForVideo(v, performance.now());
          if (activePointer.current === null && !document.hidden && document.hasFocus()) {
            const o = opts.current;
            const roles = handRoles.current.select(readHands(res, o.swapHands), o.handPreference, o.dual, now);
            const primary = roles.primary, control = roles.control;
            if (primary) {
              lastHandTime.current = now; markTracking(true);
              gateRef.current = melodyPinch.current.feed(primary.ratio, o.pinch / 100);
              const sx = zone(fx.current.filter(primary.x, now), ZX0, ZX1), sy = zone(fy.current.filter(primary.y, now), ZY0, ZY1);
              orn.current = wiggle.current.feed(zone(primary.x, ZX0, ZX1), sx, now);
              const vy = prevY.current.t ? (sy - prevY.current.v) / Math.max(now - prevY.current.t, 1e-3) : 0;
              prevY.current = { v: sy, t: now };
              flick.current = vy < -1.6;
              input.current = { x: sx, y: sy, gate: gateRef.current, source: "hand" };
              if (o.dual && control) {
                const h = { ...control, palmX: controlX.current.filter(control.palmX, now), palmY: controlY.current.filter(control.palmY, now) };
                controlSample.current = h;
                if (o.controlRole === "expression") {
                  controlBend.current = controlPinch.current.feed(control.ratio, o.pinch / 100);
                  settingGesture.current.reset();
                  reportHands(`Playing: ${primary.side ?? "hand"} · Control: ${control.side ?? "hand"}`);
                } else {
                  controlBend.current = false;
                  const target = settingsTarget(h.palmX);
                  const action = settingGesture.current.feed(target, control.ratio,
                    !gateRef.current && primary.ratio > o.pinch / 100 + .15, now, o.pinch / 100);
                  if (action) cycleSetting(action);
                  reportHands(`Playing: ${primary.side ?? "hand"} · Control: ${control.side ?? "hand"}`, target);
                }
              } else {
                resetControl();
                reportHands(`Playing: ${primary.side ?? "hand"}${o.dual ? " · Control hand not detected; single-hand fallback" : ""}`);
              }
            } else {
              if (input.current.source === "hand") resetInput(true);
              else { melodyPinch.current.reset(); resetControl(); }
              markTracking(false);
              reportHands(roles.locked ? `Show your ${roles.locked.toLowerCase()} playing hand` : "Show your playing hand");
            }
          } else if (input.current.source === "hand") {
            resetInput(true); markTracking(false);
          } else markTracking(false);
        } catch (error) {
          console.error("Hand tracker runtime failed.", error);
          const wasGpu = delegateRef.current === "GPU";
          trackerRef.current = null; delegateRef.current = null;
          try { tracker.close(); } catch {}
          resetInput(); markTracking(false);
          if (wasGpu) void activateTracker(cameraId.current, true);
          else {
            setCameraState("error");
            setStatus("Hand tracking stopped unexpectedly. Retry camera or use the mouse.");
          }
        }
      }
      if (input.current.source === "hand" && now - lastHandTime.current > 0.25) {
        resetInput(true); markTracking(false);
        reportHands("Hand tracking paused; reopen your playing hand to resume.");
      }
      if (input.current.source !== "hand") orn.current = { depth: 0, hz: 0 };

      const o = opts.current, discrete = discreteInterface(playingRef.current);
      const directIndex = heldNotes.current.current;
      const pitchMode = discrete ? "swara" : o.mode;
      const { x, y, gate } = discrete
        ? { x: (directIndex ?? 0) / ragaRef.current.swaras.length, y: 1 - DIRECT_VOLUME, gate: directIndex !== null }
        : input.current;
      const prev = previousSwara.current;
      const held = !discrete && gate && prev?.raga === ragaRef.current.id && prev.mode === pitchMode ? prev.index : undefined;
      const r = resolve(x, ragaRef.current, pitchMode, held);
      previousSwara.current = gate ? { raga: ragaRef.current.id, mode: pitchMode, index: r.index } : null;
      let cents = r.cents;

      // Murki (flick) takes over pitch briefly; otherwise andolan/gamak from wobble.
      if (!o.gamaka || !gate || pitchMode === "swara") { murki.current.seq = []; phase.current = 0; }
      if (o.gamaka && pitchMode !== "swara" && gate && flick.current && !murki.current.seq.length && now - lastMurki.current > 0.7) {
        lastMurki.current = now;
        murki.current = { start: now, seq: murkiSequence(r.notes, r.index) };
      }
      const m = murki.current;
      if (m.seq.length) {
        const step = Math.floor((now - m.start) / MURKI_STEP);
        if (step < m.seq.length) cents = m.seq[step]; else m.seq = [];
      } else if (o.gamaka && pitchMode !== "swara" && gate && orn.current.depth > 0 && orn.current.hz > 0) {
        const f = Math.min(Math.max(orn.current.hz || 3, 2), 9); // slow = andolan, fast = gamak
        phase.current += 2 * Math.PI * f * dt;
        cents += (f < 5.5 ? 24 : 48) * orn.current.depth * Math.sin(phase.current);
      }

      // Secondary-hand expression is independent of the primary pitch cursor.
      // The bend is opt-in and never changes exact swara-practice notes.
      const second = !discrete && input.current.source === "hand" && o.dual && o.controlRole === "expression" ? controlSample.current : null;
      const target = expressionTarget(y, second, controlBend.current, pitchMode);
      const e = expression.current;
      const alpha = 1 - Math.exp(-dt / .075);
      if (!gate || !e.gate || input.current.source !== "hand") {
        e.volume = target.volume; e.bend = gate ? target.bend : 0;
      } else {
        e.volume += (target.volume - e.volume) * alpha;
        e.bend += (target.bend - e.bend) * alpha;
      }
      e.gate = gate;
      if (pitchMode === "swara") e.bend = 0;
      cents = Math.max(0, Math.min(1200, cents + e.bend));

      // Pitch trail remains available even during discrete playback.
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

      if (!discrete) {
      const z = playingRef.current === "freehand" ? FREE_ZONE : GESTURE_ZONE;
      if (playingRef.current === "freehand") {
        ctx.strokeStyle = "rgba(63,167,160,0.22)"; ctx.lineWidth = 1;
        r.notes.forEach((n, i) => {
          const nx = (z.x0 + (z.x1-z.x0) * (pitchMode === "free" ? n.cents / 1200 : i / (r.notes.length - 1))) * W;
          ctx.beginPath(); ctx.moveTo(nx,z.y0*H);ctx.lineTo(nx,z.y1*H);ctx.stroke();
        });
      }
      ctx.setLineDash([8, 8]); ctx.strokeStyle = "rgba(63,167,160,0.8)"; ctx.lineWidth = 2;
      ctx.strokeRect(z.x0 * W, z.y0 * H, (z.x1 - z.x0) * W, (z.y1 - z.y0) * H); ctx.setLineDash([]);

      // swara strip
      const padX = z.x0 * W, span = (z.x1 - z.x0) * W;
      r.notes.forEach((n, i) => {
        const nx = padX + (pitchMode === "free" ? n.cents / 1200 : i / (r.notes.length - 1)) * span, on = gate && i === r.index;
        ctx.fillStyle = on ? "#f2a900" : "rgba(239,230,210,0.75)";
        ctx.font = `${on ? 34 : 26}px "Tiro Devanagari Hindi", serif`; ctx.textAlign = "center";
        ctx.fillText(n.label, nx, H - 40); ctx.fillRect(nx - 1, H - 30, 2, 12);
      });
      ctx.beginPath(); ctx.arc(padX + x * span, (z.y0 + y * (z.y1 - z.y0)) * H, gate ? 18 : 10, 0, Math.PI * 2);
      ctx.fillStyle = "#f2a900"; ctx.strokeStyle = "#f2a900"; ctx.lineWidth = 3;
      if (gate) ctx.fill(); else ctx.stroke();
      if (playingRef.current === "gesture" && o.dual && o.controlRole === "settings") {
        ctx.strokeStyle = "rgba(63,167,160,0.5)"; ctx.lineWidth = 1; ctx.setLineDash([5,5]);
        for (const fraction of [1/3,2/3]) { ctx.beginPath(); ctx.moveTo(fraction*W, 0); ctx.lineTo(fraction*W,H); ctx.stroke(); }
        ctx.setLineDash([]);
        ctx.font = "18px system-ui"; ctx.textAlign = "center"; ctx.fillStyle = "#efe6d2";
        for (const [i,text] of ["Raga","Sa","Pitch mode"].entries()) ctx.fillText(text,(i+.5)*W/3,25);
      }
      if (playingRef.current === "gesture" && o.dual && controlSample.current) {
        const h = controlSample.current;
        const cx = clamp01(h.palmX) * W, cy = clamp01(h.palmY) * H;
        ctx.beginPath(); ctx.arc(cx, cy, 16, 0, Math.PI * 2);
        ctx.strokeStyle = "#3fa7a0"; ctx.lineWidth = 3; ctx.stroke();
        ctx.fillStyle = "#3fa7a0"; ctx.font = "18px system-ui"; ctx.textAlign = "center";
        ctx.fillText(o.controlRole === "settings" ? "Control" : "Expression", cx, Math.max(20, cy - 24));
      }
      }

      audio.current.play(gate ? cents : null, e.volume);
      feedPractice(gate && e.volume>.04 ? cents : null);
      studioTick();
      const beat = audio.current.rhythmPosition();
      if (beat?.ordinal !== beatRef.current?.ordinal || beat?.index !== beatRef.current?.index || beat?.cycle !== beatRef.current?.cycle) {
        beatRef.current = beat; setBeatPosition(beat);
      }

      // cents readout: deviation from the nearest swara of the raga
      const ni = nearestIndex(r.notes, cents), dev = Math.round(cents - r.notes[ni].cents);
      const key = `${playingRef.current}:${ragaRef.current.id}:${gate ? `${r.notes[ni].label}|${dev}` : "off"}`;
      if (key !== lastKey) { lastKey = key; setReadout({ label: gate ? r.notes[ni].label : "-", dev, on: gate }); }
      raf.current = requestAnimationFrame(frame);
    };
    frame();
  }

  const pointer = (e: React.PointerEvent<HTMLCanvasElement>, down?: boolean) => {
    if (!running.current || discreteInterface(playingRef.current)) return;
    if (down === true) {
      if (activePointer.current !== null) return;
      resetInput();
      activePointer.current = e.pointerId;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    if (activePointer.current !== e.pointerId) return;
    const b = e.currentTarget.getBoundingClientRect();
    const z = playingRef.current === "freehand" ? FREE_ZONE : GESTURE_ZONE;
    input.current = { x: zone((e.clientX - b.left) / b.width, z.x0, z.x1),
      y: zone((e.clientY - b.top) / b.height, z.y0, z.y1), gate: down !== false, source: "pointer" };
    if (down === false) {
      activePointer.current = null;
      resetInput();
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  return (
    <main>
      <header>
        <h1>Naada</h1>
        <p>{raga.tradition} · Raga {raga.name} · Sa = {SA_NAMES[sa]}</p>
      </header>

      <nav className="interface-picker" aria-label="Playing interface">
        {INTERFACES.map(item => <button key={item.id} className={playingInterface === item.id ? "selected" : "secondary"} type="button" aria-pressed={playingInterface === item.id} onClick={() => switchInterface(item.id)}>{item.label}</button>)}
      </nav>
      <div className="controls">
        <label>Tradition
          <select disabled={recording} value={tradition} onChange={(e) => setTradition(e.target.value as Tradition)}>
            <option>Hindustani</option><option>Carnatic</option>
          </select>
        </label>
        <label>Raga
          <select disabled={recording} value={ragaId} onChange={(e) => setRagaId(e.target.value)}>
            {ragaList.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </label>
        <label>Sa
          <select disabled={recording} value={sa} onChange={(e) => setSa(Number(e.target.value))}>
            {SA_NAMES.map((n, i) => <option key={n} value={i}>{n}</option>)}
          </select>
        </label>
        <label>Pitch mode
          <select disabled={isDiscrete} value={isDiscrete ? "swara" : mode} onChange={(e) => setMode(e.target.value as PitchMode)}>
            <option value="swara">Swara practice</option><option value="glide">Raga glide (meend)</option><option value="free">Free pitch</option>
          </select>
        </label>
        <label>Voice
          <select disabled={recording} value={voice} onChange={e => setVoice(e.target.value as Voice)}>
            <option value="flute">Soft flute</option><option value="pure">Pure tone</option>
          </select>
        </label>
        <label>Melody register
          <select disabled={recording} value={register} onChange={e => setRegister(e.target.value as Register)}>
            <option value="low">Low (mandra)</option><option value="middle">Middle (madhya)</option><option value="high">High (taar)</option>
          </select>
        </label>
        <label>Volume {volume}%
          <input type="range" min="0" max="100" value={volume} onChange={e => setVolume(Number(e.target.value))} />
        </label>
        {playingInterface === "gesture" && <label>Pinch sensitivity
          <input type="range" min="20" max="40" value={pinch} onChange={e => setPinch(Number(e.target.value))} aria-label="Pinch sensitivity" />
        </label>}
        <label className="check"><input type="checkbox" checked={drone} onChange={(e) => setDrone(e.target.checked)} /> Drone</label>
        <label className="check"><input type="checkbox" checked={gamaka} disabled={playingInterface !== "gesture" || mode === "swara"} onChange={(e) => setGamaka(e.target.checked)} /> Gesture gamaka</label>
        <label className="check"><input type="checkbox" checked={trail} onChange={(e) => setTrail(e.target.checked)} /> Pitch trail</label>
        {!started ? <>
          {playingInterface === "gesture" && <button onClick={() => void start(true)}>Start camera &amp; audio</button>}
          <button className={playingInterface === "gesture" ? "secondary" : ""} onClick={() => void start(false)}>{playingInterface === "gesture" ? "Play without camera" : "Start audio"}</button>
        </> : <>
          <button onClick={stop}>Stop</button>
          {playingInterface === "gesture" && (cameraState === "off" || cameraState === "error")
            ? <button className="secondary" onClick={() => void startCamera()}>Enable / retry camera</button>
            : null}
          {playingInterface === "gesture" && cameraState !== "off" && <button className="secondary" onClick={stopCamera}>Turn camera off</button>}
        </>}
      </div>

      {playingInterface === "gesture" && <details className="sound-settings gesture-settings" open>
        <summary>Hand controls <span>{dual ? "Two-hand" : "Single-hand"}</span></summary>
        <div className="sound-controls">
          <label>Hand layout
            <select value={dual ? "dual" : "single"} onChange={e => setDual(e.target.value === "dual")}>
              <option value="single">Single hand</option><option value="dual">Two hands</option>
            </select>
          </label>
          <label>Playing hand
            <select value={handPreference} onChange={e => setHandPreference(e.target.value as HandPreference)}>
              <option value="auto">Auto (lock first hand)</option><option value="Right">Right</option><option value="Left">Left</option>
            </select>
          </label>
          {dual && <label>Control hand function
            <select value={controlRole} onChange={e => setControlRole(e.target.value as ControlRole)}>
              <option value="expression">Volume &amp; pitch bend</option><option value="settings">Raga, Sa &amp; pitch mode</option>
            </select>
          </label>}
          <label className="check"><input type="checkbox" checked={swapHands} onChange={e => setSwapHands(e.target.checked)}/> Swap detected labels</label>
        </div>
        {dual && <p className="gesture-help">{controlRole === "expression"
          ? "Move the control hand up/down for volume. Pinch it and move left/right to bend pitch in glide or free mode."
          : "Release the melody. Move the open control hand over a setting, then pinch once to cycle it."}</p>}
        {dual && controlRole === "settings" && <div className="gesture-zones" aria-label="Control-hand settings zones">
          {(["raga","sa","mode"] as SettingTarget[]).map(target => <div key={target} className={selectedSetting === target ? "highlighted" : ""}>
            <span>{SETTING_LABELS[target]}</span><strong>{target === "raga" ? raga.name : target === "sa" ? SA_NAMES[sa] : mode}</strong>
          </div>)}
        </div>}
        {cameraState === "ready" && <p className="gesture-help" role="status">{handInfo || "Show your playing hand; open fingers to arm."}</p>}
      </details>}

      <details className="sound-settings" open>
        <summary>Tanpura &amp; tuning <span>{drone ? dronePattern.name : "Off"}</span></summary>
        <div className="sound-controls">
          <label>Drone pattern
            <select value={droneTuning} onChange={e => setDroneTuning(e.target.value as DroneTuning)}>
              {DRONE_PATTERNS.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label>Drone level {droneLevel}%
            <input type="range" min="0" max="100" value={droneLevel} onChange={e => setDroneLevel(Number(e.target.value))} />
          </label>
          <label>Pluck interval {droneSpacing.toFixed(2)} s
            <input type="range" min="0.65" max="1.4" step="0.05" value={droneSpacing} onChange={e => setDroneSpacing(Number(e.target.value))} />
          </label>
          <div className="sound-reference"><span>Melody Sa</span><strong>{melodyFrequency(saFrequency(sa), 0, register).toFixed(1)} Hz</strong><span>{dronePattern.sequence}</span></div>
        </div>
        {!droneMatches && <p className="tuning-warning">This drone swara is not in {raga.name}'s current scale. Try Pa or Sa only for practice.</p>}
      </details>

      <TalaPanel tala={tala} enabled={rhythm} started={started} bpm={bpm} volume={rhythmLevel}
        position={beatPosition} locked={practiceRunning&&practiceConfig?.mode==="timed"} onEnabled={setRhythm} onTala={setTalaId} onBpm={setBpm} onVolume={setRhythmLevel}
        onRestart={() => { audio.current.restartRhythm(); beatRef.current = null; setBeatPosition(null); }} />

      <PracticePanel raga={raga} bpm={bpm} audioReady={audioReady} running={practiceRunning} view={practiceView}
        sessionConfig={practiceConfig} history={practiceHistory} saved={practiceSaved} message={practiceMessage}
        onStart={beginPractice} onCancel={()=>cancelPractice()} onClear={()=>updatePracticeHistory([])} />

      <StudioPanel ready={audioReady} recording={recording} elapsed={recordElapsed} library={compositions} selected={selectedComposition}
        playback={playback} saved={studioSaved} message={studioMessage} onRecord={beginRecording} onFinish={()=>finishRecording()}
        onSelect={selectComposition} onPlay={playSelectedComposition} onPause={()=>{audio.current.pauseComposition();refreshPlayback();}}
        onStop={()=>{audio.current.stopComposition();refreshPlayback();}} onSeek={ms=>{audio.current.seekComposition(ms);refreshPlayback();}}
        onRename={renameSelected} onDelete={deleteSelected}/>

      {isDiscrete && <SwaraSurface key={`${playingInterface}:${raga.id}`} kind={playingInterface === "wheel" ? "wheel" : "keyboard"}
        notes={notes} active={activeIndex < 0 ? null : activeIndex}
        target={practiceRunning&&practiceView&&practiceSession.current ? notes.findIndex(n=>n.cents===practiceSession.current?.notes[practiceView.index]?.cents) : null}
        enabled={started} onHold={holdDirect} onRelease={releaseDirect} />}
      <div className={`stage ${playingInterface === "freehand" ? "freehand-stage" : ""} ${isDiscrete ? "discrete-trail" : ""}`} hidden={isDiscrete && !trail}>
        <video ref={video} hidden={playingInterface !== "gesture"} playsInline muted autoPlay aria-label="Live mirrored camera preview" />
        <canvas ref={canvas} width={W} height={H}
          onPointerDown={(e) => pointer(e, true)} onPointerMove={(e) => pointer(e)}
          onPointerUp={(e) => pointer(e, false)} onPointerCancel={(e) => pointer(e, false)} onLostPointerCapture={(e) => pointer(e, false)} />
        <div className="readout">
          <span className="swara">{readout.label}</span>
          {readout.on && <span> {readout.dev > 0 ? "+" : ""}{readout.dev} cents</span>}
          <div className="meter" aria-hidden><i style={{ left: `${50 + Math.max(-50, Math.min(50, readout.dev))}%` }} /></div>
        </div>
      </div>
      <p role="status" className="status">{status}</p>
      {cameraState === "ready" && !tracking && <p className="status">Open your playing hand inside the camera frame.</p>}
      {!isDiscrete && <p className="status">Practice: move horizontally between swaras, higher for louder notes. Swara practice keeps notes steady; use glide or free pitch for expressive movement.</p>}
    </main>
  );
}
