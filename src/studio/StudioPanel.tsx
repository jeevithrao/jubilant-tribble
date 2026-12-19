import { useEffect, useMemo, useState } from "react";
import { RAGAS } from "../music/ragas";
import { Composition, formatDuration, MAX_COMPOSITIONS, MAX_DURATION_MS, notationCsv, swaraSegments } from "./composition";
import { PlaybackView } from "./player";
import { encodeWav, renderMelody } from "./render";
interface Props{
  ready:boolean; recording:boolean; elapsed:number; library:Composition[]; selected:Composition|null;
  playback:PlaybackView; saved:boolean; message:string;
  onRecord:()=>void;onFinish:()=>void;onSelect:(id:string)=>void;onPlay:()=>void;onPause:()=>void;onStop:()=>void;onSeek:(ms:number)=>void;
  onRename:(title:string)=>void;onDelete:()=>void;
}
function download(data:BlobPart,type:string,name:string){
  const url=URL.createObjectURL(new Blob([data],{type}));
  const link=document.createElement("a");link.href=url;link.download=name;document.body.appendChild(link);link.click();link.remove();
  window.setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function Timeline({composition,position}:{composition:Composition;position:number}){
  const segments=useMemo(()=>swaraSegments(composition),[composition]);
  const visible=segments.length<=600?segments:segments.slice(0,600);
  return <div className="studio-timeline">
    <div className="timeline-axis"><span>0:00</span><span>{formatDuration(composition.duration/2)}</span><span>{formatDuration(composition.duration)}</span></div>
    <div className="timeline-track" aria-label="Swara timeline, nearest notes">
      {visible.map(s=><div key={s.start} title={`${s.label} · ${(s.start/1000).toFixed(2)} s`} className={`timeline-segment ${s.index===null?"rest":""}`}
        style={{left:`${s.start/composition.duration*100}%`,width:`${(s.end-s.start)/composition.duration*100}%`,top:s.index===null?"88%":`${76-s.index*10}%`}} />)}
      <div className="timeline-playhead" style={{left:`${Math.min(100,position/composition.duration*100)}%`}}/>
    </div>
    {segments.length>600&&<p className="gesture-help">First 600 segments displayed; CSV includes every segment.</p>}
    <div className="notation-list" aria-label="Approximate swara notation">{visible.map(s=><span key={s.start} className={position>=s.start&&position<s.end?"current":""} title={`${s.start}–${s.end} ms`}>
      <strong>{s.index===null?"—":s.label}</strong><small>{((s.end-s.start)/1000).toFixed(2)}s</small></span>)}</div>
  </div>;
}
export function StudioPanel(p:Props){
  const selected=p.selected, loaded=selected&&p.playback.id===selected.id;
  const [rename,setRename]=useState<string|null>(null),[confirmDelete,setConfirmDelete]=useState(false);
  const [exportError,setExportError]=useState("");
  useEffect(()=>{setRename(null);setConfirmDelete(false);setExportError("");},[selected?.id,p.recording]);
  const name=(c:Composition)=>c.title.replace(/[^a-zA-Z0-9_-]+/g,"-").replace(/^-|-$/g,"")||"naada-melody";
  function exportFile(kind:"wav"|"json"|"csv"){
    if(!selected)return;
    setExportError("");
    try{
      if(kind==="wav")download(encodeWav(renderMelody(selected)),"audio/wav",name(selected)+".wav");
      else if(kind==="json")download(JSON.stringify(selected,null,2),"application/json",name(selected)+".json");
      else download(notationCsv(selected),"text/csv;charset=utf-8",name(selected)+"-swara.csv");
    }catch{setExportError("Export was unsuccessful. Try another format.");}
  }
  return <details className="sound-settings studio-panel">
    <summary>Recording studio <span>{p.recording?"Recording "+formatDuration(p.elapsed):p.library.length+" saved"}</span></summary>
    <div className="sound-controls">
      {p.recording?<button className="recording-button" type="button" onClick={p.onFinish}>■ Stop &amp; save</button>:
        <button type="button" className="recording-button" disabled={!p.ready||p.playback.playing||p.library.length>=MAX_COMPOSITIONS} onClick={p.onRecord}>● Record melody</button>}
      <span>{p.recording?`${formatDuration(p.elapsed)} / ${formatDuration(MAX_DURATION_MS)}`:"Up to 2 minutes per melody"}</span>
    </div>
    {p.recording&&<progress max={MAX_DURATION_MS} value={p.elapsed} aria-label="Recording duration" className="studio-progress"/>}
    <p className="gesture-help">Records swaras, bends, dynamics and rests; does not record microphone, video, tanpura or percussion. Playback mixes with your live instrument.</p>
    {!p.ready&&<p className="gesture-help">Start audio to record or play.</p>}
    {p.library.length>=MAX_COMPOSITIONS&&<p className="tuning-warning">Library full (10 melodies). Export and delete a melody to make space.</p>}
    {p.message&&<p role="status" className="gesture-help">{p.message}</p>}
    {!p.saved&&<p className="tuning-warning">Local save failed. Keep this tab open and export your melodies.</p>}
    {p.library.length>0&&<div className="studio-library">
      <label>Saved melodies<select disabled={p.recording} value={selected?.id??""} onChange={e=>{setRename(null);setConfirmDelete(false);setExportError("");p.onSelect(e.target.value);}}>
        {p.library.map(c=><option key={c.id} value={c.id}>{c.title} · {formatDuration(c.duration)}</option>)}
      </select></label>
      {selected&&<div className="studio-meta"><span>{RAGAS.find(r=>r.id===selected.ragaId)?.name} · {selected.voice==="flute"?"Soft flute":"Pure tone"} · {new Date(selected.date).toLocaleDateString()}</span>
        <span>{formatDuration(selected.duration)}</span></div>}
      {selected&&<>
        <div className="studio-transport">
          <button disabled={!p.ready||p.recording} type="button" onClick={loaded&&p.playback.playing?p.onPause:p.onPlay}>{loaded&&p.playback.playing?"Pause":"Play"}</button>
          <button disabled={!loaded||p.recording} type="button" className="secondary" onClick={p.onStop}>Stop</button>
          <span>{formatDuration(loaded?p.playback.position:0)}</span>
          <input type="range" aria-label="Playback position" min="0" max={selected.duration} step="10" disabled={!loaded||p.recording} value={loaded?Math.min(selected.duration,p.playback.position):0} onChange={e=>p.onSeek(Number(e.target.value))}/>
          <span>{formatDuration(selected.duration)}</span>
        </div>
        <Timeline composition={selected} position={loaded?p.playback.position:0}/>
        <div className="sound-controls studio-actions">
          <button className="secondary" type="button" onClick={()=>exportFile("wav")}>WAV audio</button>
          <button className="secondary" type="button" onClick={()=>exportFile("json")}>JSON project</button>
          <button className="secondary" type="button" onClick={()=>exportFile("csv")}>Swara CSV</button>
          <button className="secondary" type="button" disabled={p.recording} onClick={()=>{setConfirmDelete(false);setRename(selected.title);}}>Rename</button>
          <button className="secondary" type="button" disabled={p.recording} onClick={()=>{setRename(null);setConfirmDelete(true);}}>Delete</button>
        </div>
        {rename!==null&&<form className="sound-controls" onSubmit={e=>{e.preventDefault();if(rename.trim()){p.onRename(rename.trim());setRename(null);}}}>
          <label>Composition name<input maxLength={60} required value={rename} onChange={e=>setRename(e.target.value)}/></label>
          <button type="submit">Save name</button><button className="secondary" type="button" onClick={()=>setRename(null)}>Cancel</button>
        </form>}
        {confirmDelete&&<div className="sound-controls"><span>Delete this saved melody?</span><button type="button" onClick={()=>{p.onDelete();setConfirmDelete(false);}}>Delete</button><button type="button" className="secondary" onClick={()=>setConfirmDelete(false)}>Cancel</button></div>}
      </>}
      {exportError&&<p role="alert" className="tuning-warning">{exportError}</p>}
    </div>}
  </details>;
}
