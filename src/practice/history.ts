import { PracticeResult, EXERCISES, LEVELS } from "./engine";
const KEY="naada.practice.v1", LIMIT=30;
const isScore=(x: unknown): x is number => typeof x==="number"&&Number.isFinite(x)&&x>=0&&x<=100;
export function parseHistory(raw: string|null): PracticeResult[] {
  try {
    const data=JSON.parse(raw||"[]");
    if(!Array.isArray(data)) return [];
    return data.filter((r):r is PracticeResult=>r&&typeof r.date==="string"&&Number.isFinite(Date.parse(r.date))&&
      typeof r.raga==="string"&&EXERCISES.some(e=>e.id===r.exercise)&&Object.prototype.hasOwnProperty.call(LEVELS,r.difficulty)&&
      (r.mode==="guided"||r.mode==="timed")&&isScore(r.score)&&isScore(r.pitch)&&
      (r.mode==="guided"?r.timing===null:isScore(r.timing))&&Number.isInteger(r.total)&&r.total>0&&
      Number.isInteger(r.matched)&&r.matched>=0&&r.matched<=r.total&&Number.isFinite(r.bpm)&&r.bpm>=40&&r.bpm<=180).slice(0,LIMIT);
  } catch { return []; }
}
export function loadHistory(): PracticeResult[] {
  try {return parseHistory(localStorage.getItem(KEY));}catch{return [];}
}
export function addResult(history: PracticeResult[], result: PracticeResult): PracticeResult[] {
  return [result,...history].slice(0,LIMIT);
}
export function saveHistory(history: PracticeResult[]): boolean {
  try {localStorage.setItem(KEY,JSON.stringify(history.slice(0,LIMIT)));return true;}catch{return false;}
}
