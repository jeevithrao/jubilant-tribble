import { Note, ragaNotes } from "../music/engine";
import { Raga } from "../music/ragas";
import { normalizeBpm } from "../rhythm/transport";

export type Exercise = "foundation" | "ascending" | "descending" | "both" | "pattern";
export type Difficulty = "beginner" | "intermediate" | "advanced";
export type PracticeMode = "guided" | "timed";
export const EXERCISES: {id: Exercise; label: string}[] = [
  {id:"foundation",label:"First three swaras"}, {id:"ascending",label:"Ascending scale"},
  {id:"descending",label:"Descending scale"}, {id:"both",label:"Ascending & descending"},
  {id:"pattern",label:"Three-note patterns"}
];
export const LEVELS = {
  beginner: { cents:35, hold:.35, timing:.30 },
  intermediate: { cents:25, hold:.45, timing:.22 },
  advanced: { cents:15, hold:.55, timing:.15 },
};
export function exerciseNotes(raga: Raga, exercise: Exercise): Note[] {
  const notes = ragaNotes(raga), reverse = [...notes].reverse();
  if (exercise === "foundation") return [notes[0],notes[1],notes[2],notes[1],notes[0]];
  if (exercise === "ascending") return notes;
  if (exercise === "descending") return reverse;
  if (exercise === "both") return [...notes,...reverse.slice(1)];
  return notes.slice(0,-2).flatMap((_,i)=>notes.slice(i,i+3));
}
export interface PracticeConfig { raga: Raga; exercise: Exercise; difficulty: Difficulty; mode: PracticeMode; bpm: number }
export interface PracticeResult {
  date: string; raga: string; exercise: Exercise; difficulty: Difficulty; mode: PracticeMode;
  bpm: number; total: number; matched: number; pitch: number; timing: number | null; score: number;
}
export interface PracticeView {
  index: number; countIn: number; progress: number; deviation: number | null; matched: number;
  feedback: string; outcomes: ("pending"|"hit"|"miss")[]; result: PracticeResult | null;
}
const percent = (v: number) => Math.round(Math.max(0,Math.min(1,v))*100);
const inTune = (value: number|null, target: Note, tolerance: number) => value!==null && Math.abs(value-target.cents)<=tolerance;

/** Scores the app's commanded melody, not microphone pitch. Only observed, short
 * consecutive frame intervals earn hold credit; background gaps earn none. */
export class PracticeSession {
  readonly notes: Note[];
  readonly config: PracticeConfig;
  private level;
  private interval: number;
  private first: number;
  private index = 0;
  private lastTime: number;
  private lastPitch: number|null = null;
  private hold = 0;
  private sounding = 0;
  private correct = 0;
  private durations: number[];
  private onset: (number|null)[];
  private outcomes: PracticeView["outcomes"];
  private finished: PracticeResult|null = null;
  constructor(config: PracticeConfig, now: number, rhythmAnchor?: number) {
    this.config = {...config,bpm:normalizeBpm(config.bpm)};
    this.notes = exerciseNotes(config.raga,config.exercise);
    this.level = LEVELS[config.difficulty];
    this.interval = 60/this.config.bpm;
    this.first = config.mode==="timed" ? (rhythmAnchor ?? now)+4*this.interval : now;
    this.lastTime=now;
    this.durations=this.notes.map(()=>0); this.onset=this.notes.map(()=>null);
    this.outcomes=this.notes.map(()=>"pending");
  }
  feed(now: number, pitch: number|null): PracticeView {
    if(this.finished) return this.view(now,pitch);
    if (!Number.isFinite(now) || now<this.lastTime) return this.view(this.lastTime,this.lastPitch);
    if(pitch!==null && !Number.isFinite(pitch)) pitch=null;
    const dt=now-this.lastTime, observed=dt<=.12?dt:0;
    if(this.config.mode==="guided"){
      const note=this.notes[this.index];
      const good=inTune(pitch,note,this.level.cents), previousGood=inTune(this.lastPitch,note,this.level.cents);
      if(pitch!==null && this.lastPitch!==null) this.sounding+=observed;
      if(good && previousGood && dt<=.12) {this.hold+=observed;this.correct+=observed;}
      else this.hold=0;
      if(this.hold>=this.level.hold){
        this.outcomes[this.index++]="hit";this.hold=0;
        if(this.index>=this.notes.length) this.finish();
      }
    } else {
      // Credit only the overlapping portion of an observed interval in its target slot.
      const previous=this.lastTime;
      if(observed>0) {
        const begin=Math.max(0,Math.floor((previous-this.first)/this.interval));
        const end=Math.min(this.notes.length-1,Math.floor((now-this.first)/this.interval));
        for(let i=begin;i<=end;i++){
          const start=this.first+i*this.interval;
          if(inTune(pitch,this.notes[i],this.level.cents)&&inTune(this.lastPitch,this.notes[i],this.level.cents))
            this.durations[i]+=Math.max(0,Math.min(now,start+this.interval)-Math.max(previous,start));
        }
      }
      // A newly entered target pitch, rather than an already-held note, is a timing event.
      const i=Math.round((now-this.first)/this.interval);
      if(i>=0&&i<this.notes.length && dt<=.12 && inTune(pitch,this.notes[i],this.level.cents) && !inTune(this.lastPitch,this.notes[i],this.level.cents)){
        const error=Math.abs(now-(this.first+i*this.interval))/this.interval;
        if(error<=this.level.timing && (this.onset[i]===null || error<this.onset[i]!)) this.onset[i]=error;
      }
      const next=Math.max(0,Math.min(this.notes.length,Math.floor((now-this.first)/this.interval)));
      while(this.index<next){
        this.outcomes[this.index]=this.durations[this.index]>=this.interval*.40?"hit":"miss";this.index++;
      }
      if(this.index===this.notes.length) this.finish();
    }
    this.lastTime=now;this.lastPitch=pitch;
    return this.view(now,pitch);
  }
  private finish(){
    const matched=this.outcomes.filter(x=>x==="hit").length;
    const pitch=this.config.mode==="guided"?percent(this.correct/Math.max(this.sounding,.001)):percent(matched/this.notes.length);
    const timing=this.config.mode==="timed"?percent(this.onset.reduce<number>((sum,x,i)=>sum+(x!==null&&this.outcomes[i]==="hit"?1:0),0)/this.notes.length):null;
    this.finished={date:new Date().toISOString(),raga:this.config.raga.name,exercise:this.config.exercise,
      difficulty:this.config.difficulty,mode:this.config.mode,bpm:this.config.bpm,total:this.notes.length,matched,pitch,timing,
      score:timing===null?pitch:Math.round((pitch+timing)/2)};
  }
  view(now=this.lastTime,pitch=this.lastPitch): PracticeView {
    const countIn=this.config.mode==="timed"?Math.min(4,Math.max(0,Math.ceil((this.first-now)/this.interval))):0;
    const note=this.notes[this.index];
    const deviation=pitch!==null&&note?Math.round(pitch-note.cents):null;
    const progress=this.finished?1:countIn?0:this.config.mode==="guided"?Math.min(1,this.hold/this.level.hold):
      Math.max(0,Math.min(1,(now-this.first-this.index*this.interval)/this.interval));
    const feedback=this.finished?"Exercise complete":countIn?"Listen to the count-in":deviation===null?"Play the highlighted swara":
      Math.abs(deviation)<=this.level.cents?"In tune — hold":deviation>0?"Pitch high — move lower":"Pitch low — move higher";
    return {index:this.index,countIn,progress,deviation,matched:this.outcomes.filter(x=>x==="hit").length,feedback,
      outcomes:[...this.outcomes],result:this.finished};
  }
}
