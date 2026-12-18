import { Tala, TalaId, TALAS, talaBeats } from "./talas";
import { BeatPosition, MIN_BPM, MAX_BPM } from "./transport";

interface Props {
  tala: Tala; locked?: boolean; enabled: boolean; started: boolean; bpm: number; volume: number; position: BeatPosition | null;
  onTala: (tala: TalaId) => void; onEnabled: (enabled: boolean) => void;
  onBpm: (bpm: number) => void; onVolume: (volume: number) => void; onRestart: () => void;
}

export function TalaPanel(p: Props) {
  const total = talaBeats(p.tala).length;
  const startName = p.tala.tradition === "Hindustani" ? "Sam" : "Cycle start";
  let offset = 0;
  return <details className="sound-settings tala-panel" open>
    <summary>Tala &amp; rhythm <span>{p.enabled ? `${p.tala.name} · ${p.bpm} BPM` : "Off"}</span></summary>
    <div className="sound-controls">
      <label className="check rhythm-toggle"><input type="checkbox" disabled={p.locked} checked={p.enabled} onChange={e=>p.onEnabled(e.target.checked)}/> Rhythm</label>
      <label>Tala
        <select disabled={p.locked} value={p.tala.id} onChange={e=>p.onTala(e.target.value as TalaId)}>
          {TALAS.filter(t=>t.tradition===p.tala.tradition).map(t=><option key={t.id} value={t.id}>{t.name} · {talaBeats(t).length} beats</option>)}
        </select>
      </label>
      <label>Tempo {p.bpm} BPM
        <input type="range" min={MIN_BPM} max={MAX_BPM} step="1" disabled={p.locked} value={p.bpm} onChange={e=>p.onBpm(Number(e.target.value))}/>
      </label>
      <label>Rhythm level {p.volume}%
        <input type="range" min="0" max="100" value={p.volume} onChange={e=>p.onVolume(Number(e.target.value))}/>
      </label>
      <button type="button" className="secondary" disabled={p.locked||!p.enabled||!p.started} onClick={p.onRestart}>Restart cycle</button>
    </div>
    <div className="tala-status">
      <span>{p.tala.groups.map(g=>g.beats.length).join(" + ")} · {p.tala.percussion}</span>
      <strong>{p.position ? `Cycle ${p.position.cycle} · Beat ${p.position.index+1}/${total}${p.position.index===0?` · ${startName}`:""}` : !p.enabled ? "Rhythm off" : !p.started ? "Start audio to play" : "Starting cycle…"}</strong>
    </div>
    <div className="tala-cycle" aria-label={`${p.tala.name} cycle, ${total} beats`}>
      {p.tala.groups.map((g,i)=>{
        const begin = offset; offset+=g.beats.length;
        return <div className="tala-group" key={i} style={{flexGrow:g.beats.length}}>
          <div className="tala-group-label">{g.label}</div>
          <div className="tala-beats" style={{gridTemplateColumns:`repeat(${g.beats.length}, minmax(32px,1fr))`}}>
            {g.beats.map((beat,j)=>{
              const index=begin+j, active=p.position?.index===index;
              return <div key={index} className={`tala-beat ${beat.mark} ${active?"current":""}`} aria-current={active?"step":undefined} aria-label={`Beat ${index+1}: ${beat.syllable}${beat.mark==="start"?`, ${startName}`:beat.mark==="wave"?", wave":""}`}>
                <span>{index+1}</span><strong>{beat.syllable}</strong>
              </div>;
            })}
          </div>
        </div>;
      })}
    </div>
    <p className="gesture-help">{p.tala.tradition==="Hindustani" ? "X = sam (first beat), numbered taali = clap, 0 = khali (wave)." : "One-kalai practice count: clap + three finger counts, then clap-wave twice."} Rhythm uses original synthesized sounds.</p>
  </details>;
}
