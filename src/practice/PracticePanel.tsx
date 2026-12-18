import { useState } from "react";
import { Raga } from "../music/ragas";
import { Difficulty, Exercise, EXERCISES, exerciseNotes, LEVELS, PracticeConfig, PracticeMode, PracticeResult, PracticeView } from "./engine";

interface Props {
  raga: Raga; bpm: number; audioReady: boolean; running: boolean; view: PracticeView|null;
  sessionConfig: PracticeConfig|null; history: PracticeResult[]; saved: boolean; message: string;
  onStart: (config: PracticeConfig)=>void; onCancel: ()=>void; onClear: ()=>void;
}
export function PracticePanel(p: Props){
  const [exercise,setExercise]=useState<Exercise>("foundation");
  const [difficulty,setDifficulty]=useState<Difficulty>("beginner");
  const [mode,setMode]=useState<PracticeMode>("guided");
  const [clearing,setClearing]=useState(false);
  const config=p.sessionConfig??{raga:p.raga,exercise,difficulty,mode,bpm:p.bpm};
  const notes=exerciseNotes(config.raga,config.exercise), view=p.view, result=view?.result;
  const current=p.running&&view?notes[view.index]:null;
  const selected=LEVELS[difficulty];
  return <details className="sound-settings practice-panel" open>
    <summary>Learn &amp; practice <span>{p.running?"Exercise in progress":result?"Exercise complete":p.raga.name}</span></summary>
    <div className="sound-controls">
      <label>Exercise
        <select disabled={p.running} value={exercise} onChange={e=>{setExercise(e.target.value as Exercise);if(p.view)p.onCancel();}}>
          {EXERCISES.map(e=><option key={e.id} value={e.id}>{e.label}</option>)}
        </select>
      </label>
      <label>Difficulty
        <select disabled={p.running} value={difficulty} onChange={e=>{setDifficulty(e.target.value as Difficulty);if(p.view)p.onCancel();}}>
          <option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option>
        </select>
      </label>
      <label>Practice mode
        <select disabled={p.running} value={mode} onChange={e=>{setMode(e.target.value as PracticeMode);if(p.view)p.onCancel();}}>
          <option value="guided">Guided · at your pace</option><option value="timed">Timed · with tala</option>
        </select>
      </label>
      {p.running?<button type="button" className="secondary" onClick={p.onCancel}>End exercise</button>:
        <button type="button" disabled={!p.audioReady} onClick={()=>p.onStart({raga:p.raga,bpm:p.bpm,exercise,difficulty,mode})}>{result?"Practice again":"Begin exercise"}</button>}
    </div>
    <p className="gesture-help">{mode==="guided"?`Hold each target for ${selected.hold.toFixed(2)} s within ±${selected.cents} cents.`:
      `Four-beat count-in at ${p.bpm} BPM; play one swara per beat, within ±${selected.cents} cents and ±${Math.round(selected.timing*100)}% of a beat.`} {!p.audioReady&&"Start audio first."}</p>
    <div className="practice-sequence" aria-label="Exercise target notes">
      {notes.map((n,i)=><span key={i} className={`practice-note ${view?.outcomes[i]??"pending"} ${p.running&&view?.index===i?"target":""}`} aria-current={p.running&&view?.index===i?"step":undefined}>{n.label}</span>)}
    </div>
    {current&&view&&<div className="practice-live">
      <div><span className="practice-caption">{view.countIn? "Get ready":`Target ${view.index+1} of ${notes.length}`}</span><strong>{view.countIn?view.countIn:current.label}</strong></div>
      <div className="practice-feedback"><span>{view.feedback}</span>{!view.countIn&&view.deviation!==null&&<span className="practice-caption">{view.deviation>0?"+":""}{view.deviation} cents from target</span>}
        <progress max={1} value={view.progress} aria-label={mode==="guided"?"Steady note progress":"Beat progress"}/></div>
      <div><span className="practice-caption">Matched</span><strong>{view.matched}/{notes.length}</strong></div>
    </div>}
    {p.message&&<p role="status" className="gesture-help">{p.message}</p>}
    {result&&<div className="practice-results" role="status">
      <div><span>Score</span><strong>{result.score}%</strong></div><div><span>Pitch</span><strong>{result.pitch}%</strong></div>
      <div><span>Timing</span><strong>{result.timing===null?"—":result.timing+"%"}</strong></div><div><span>Notes matched</span><strong>{result.matched}/{result.total}</strong></div>
    </div>}
    <p className="gesture-help">Feedback measures notes played by NAADA, not your singing or an external instrument. These are scale-based drills, not complete raga interpretations.</p>
    <details className="practice-history"><summary>Practice history <span>{p.history.length} sessions</span></summary>
      {!p.saved&&<p className="tuning-warning">Local storage is unavailable. Results remain in memory for this visit.</p>}
      {p.history.length===0?<p className="gesture-help">Complete an exercise to save your first result.</p>:<>
        <div className="practice-history-list">{p.history.slice(0,10).map((r,i)=><div key={r.date+i}><span><strong>{r.raga} · {EXERCISES.find(e=>e.id===r.exercise)?.label}</strong><small>{new Date(r.date).toLocaleDateString()} · {r.difficulty} · {r.mode}{r.mode==="timed"?` · ${r.bpm} BPM`:""}</small></span><strong>{r.score}%</strong></div>)}</div>
        {clearing?<div className="sound-controls"><span>Delete all saved practice results?</span><button type="button" onClick={()=>{p.onClear();setClearing(false);}}>Delete</button><button type="button" className="secondary" onClick={()=>setClearing(false)}>Cancel</button></div>:
          <button type="button" className="secondary" onClick={()=>setClearing(true)}>Clear history</button>}
      </>}
    </details>
  </details>;
}
