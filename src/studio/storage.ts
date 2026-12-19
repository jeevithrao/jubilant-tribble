import { Composition, MAX_COMPOSITIONS, MAX_DURATION_MS, MAX_EVENTS, MelodyPoint } from "./composition";
import { RAGAS } from "../music/ragas";
const KEY="naada.studio.v1";
const finite=(n:unknown,min:number,max:number)=>typeof n==="number"&&Number.isFinite(n)&&n>=min&&n<=max;
function validPoint(p:unknown,previous:number,duration:number):p is MelodyPoint{
  return Array.isArray(p)&&p.length===3&&Number.isInteger(p[0])&&p[0]>previous&&p[0]<duration&&
    (p[1]===null?p[2]===0:finite(p[1],0,1200)&&finite(p[2],.01,1));
}
export function parseCompositions(raw:string|null):Composition[]{
  try{
    const list:unknown=JSON.parse(raw||"[]");
    if(!Array.isArray(list))return [];
    const valid:Composition[]=[], ids=new Set<string>();
    for(const c of list){
      if(valid.length>=MAX_COMPOSITIONS)break;
      if(!c||c.version!==1||typeof c.id!=="string"||!c.id||c.id.length>100||ids.has(c.id)||typeof c.title!=="string"||!c.title.trim()||c.title.length>60||
      typeof c.date!=="string"||!Number.isFinite(Date.parse(c.date))||!RAGAS.some(r=>r.id===c.ragaId)||!finite(c.saHz,100,300)||
      !["low","middle","high"].includes(c.register)||!["flute","pure"].includes(c.voice)||!Number.isInteger(c.duration)||!finite(c.duration,1,MAX_DURATION_MS)||
      !Array.isArray(c.points)||!c.points.length||c.points.length>MAX_EVENTS||c.points[0]?.[0]!==0)continue;
      if(!c.points.every((p:unknown,i:number)=>validPoint(p,i?c.points[i-1][0]:-1,c.duration))||!c.points.some((p:MelodyPoint)=>p[1]!==null))continue;
      ids.add(c.id);valid.push(c);
    }
    return valid;
  }catch{return [];}
}
export function loadCompositions(){try{return parseCompositions(localStorage.getItem(KEY));}catch{return [];}}
export function saveCompositions(list:Composition[]){try{localStorage.setItem(KEY,JSON.stringify(list));return true;}catch{return false;}}
