import { RAGAS } from "../music/ragas";
import { nearestIndex, ragaNotes } from "../music/engine";
import { clamp, Register } from "../audio/synthesis";
import type { Voice } from "../audio/audio";

export const MAX_DURATION_MS=120_000, MAX_EVENTS=16_000, MAX_COMPOSITIONS=10;
export type MelodyPoint=[ms:number,cents:number|null,volume:number];
export interface RecordingConfig { ragaId:string; saHz:number; register:Register; voice:Voice }
export interface Composition extends RecordingConfig {
  version:1; id:string; title:string; date:string; duration:number; points:MelodyPoint[];
}
export interface SwaraSegment {start:number; end:number; label:string; index:number|null}
export class MelodyRecorder {
  private points:MelodyPoint[]=[[0,null,0]];
  constructor(readonly config:RecordingConfig,private readonly start:number){}
  elapsed(now:number){return Math.round(clamp((now-this.start)*1000,0,MAX_DURATION_MS));}
  get full(){return this.points.length>=MAX_EVENTS;}
  capture(now:number,cents:number|null,volume:number){
    if(!Number.isFinite(now)||now<this.start||this.full)return;
    const time=this.elapsed(now), last=this.points[this.points.length-1];
    const v=Math.round(clamp(volume)*100)/100;
    const pitch=cents===null||!Number.isFinite(cents)||v===0?null:Math.round(clamp(cents,0,1200));
    const gain=pitch===null?0:v;
    if(time<last[0] || (last[1]===pitch && last[2]===gain))return;
    const next:MelodyPoint=[time,pitch,gain];
    if(time===last[0])this.points[this.points.length-1]=next;
    else this.points.push(next);
  }
  finish(now:number,id:string,title:string,date=new Date().toISOString()):Composition|null {
    // Preserve rests and the last sounding interval, but don't save empty performances.
    const duration=Math.max(this.points[this.points.length-1][0],this.elapsed(now));
    if(duration<1||!this.points.some((p,i)=>p[1]!==null && (this.points[i+1]?.[0]??duration)>p[0]))return null;
    const points=this.points.filter(p=>p[0]<duration).map(p=>[...p] as MelodyPoint);
    return {...this.config,version:1,id,title:title.trim().slice(0,60)||"Untitled",date,duration,points};
  }
}
export function swaraSegments(c:Composition):SwaraSegment[]{
  const raga=RAGAS.find(r=>r.id===c.ragaId);
  if(!raga)return [];
  const notes=ragaNotes(raga), segments:SwaraSegment[]=[];
  c.points.forEach(([start,pitch],i)=>{
    const end=c.points[i+1]?.[0]??c.duration;
    if(end<=start)return;
    const index=pitch===null?null:nearestIndex(notes,pitch), label=index===null?"Rest":notes[index].label;
    const last=segments[segments.length-1];
    if(last&&last.index===index)last.end=end;
    else segments.push({start,end,index,label});
  });
  return segments;
}
export function formatDuration(ms:number){const seconds=Math.floor(Math.max(0,ms)/1000);return Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0");}
export function notationCsv(c:Composition){
  return "start_ms,end_ms,nearest_swara\n"+swaraSegments(c).map(n=>[n.start,n.end,n.label].join(",")).join("\n")+"\n";
}
