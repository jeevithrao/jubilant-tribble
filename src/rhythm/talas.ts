import type { Tradition } from "../music/ragas";

export type TalaId = "teentaal" | "dadra" | "keherwa" | "adi";
export type Stroke = "both" | "bothTap" | "ring" | "bass" | "muted" | "tap" | "soft";
export type BeatMark = "start" | "clap" | "wave" | "count" | "beat";
export type TalaBeat = { syllable: string; stroke: Stroke; mark: BeatMark };
export type TalaGroup = { label: string; beats: TalaBeat[] };
export type Tala = { id: TalaId; name: string; tradition: Tradition; groups: TalaGroup[]; percussion: string };

const strokes: Record<string, Stroke> = {
  Dha: "bothTap", Dhin: "both", Ge: "bass", Na: "ring", Ti: "muted",
  Tin: "ring", Ta: "tap", Ka: "muted",
};
function group(label: string, mark: BeatMark, syllables: string[]): TalaGroup {
  return { label, beats: syllables.map((syllable,i) => ({
    syllable, stroke: strokes[syllable], mark: i === 0 ? mark : "beat",
  })) };
}
// Traditional beginner theka variants; not a transcription of a recorded performance.
// Adi is a basic hand-count/pulse exercise, not a prescribed mridangam pattern.
export const TALAS: Tala[] = [
  { id: "teentaal", name: "Teentaal", tradition: "Hindustani", percussion: "Tabla-inspired practice theka", groups: [
    group("Sam · X", "start", ["Dha","Dhin","Dhin","Dha"]),
    group("Taali · 2", "clap", ["Dha","Dhin","Dhin","Dha"]),
    group("Khali · 0", "wave", ["Dha","Tin","Tin","Ta"]),
    group("Taali · 3", "clap", ["Ta","Dhin","Dhin","Dha"]),
  ] },
  { id: "dadra", name: "Dadra", tradition: "Hindustani", percussion: "Tabla-inspired practice theka", groups: [
    group("Sam · X", "start", ["Dha","Dhin","Na"]),
    group("Khali · 0", "wave", ["Dha","Tin","Na"]),
  ] },
  { id: "keherwa", name: "Keherwa", tradition: "Hindustani", percussion: "Tabla-inspired practice theka", groups: [
    group("Sam · X", "start", ["Dha","Ge","Na","Ti"]),
    group("Khali · 0", "wave", ["Na","Ka","Dhin","Na"]),
  ] },
  { id: "adi", name: "Adi Tala", tradition: "Carnatic", percussion: "Basic hand-count with synthesized percussion", groups: [
    { label: "Laghu · 4", beats: [
      { syllable:"Clap", stroke:"both", mark:"start" },
      { syllable:"Little", stroke:"soft", mark:"count" },
      { syllable:"Ring", stroke:"soft", mark:"count" },
      { syllable:"Middle", stroke:"soft", mark:"count" },
    ] },
    { label: "Drutam · 2", beats: [
      { syllable:"Clap", stroke:"both", mark:"clap" }, { syllable:"Wave", stroke:"soft", mark:"wave" },
    ] },
    { label: "Drutam · 2", beats: [
      { syllable:"Clap", stroke:"both", mark:"clap" }, { syllable:"Wave", stroke:"soft", mark:"wave" },
    ] },
  ] },
];
export const talaBeats = (tala: Tala): TalaBeat[] => tala.groups.flatMap(group => group.beats);
export function talaFor(id: TalaId, tradition: Tradition): Tala {
  return TALAS.find(t=>t.id===id&&t.tradition===tradition) ?? TALAS.find(t=>t.tradition===tradition)!;
}
