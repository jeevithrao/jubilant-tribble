// Level-1 raga data: ordered swaras only. Cents are just-intonation approximations
// relative to Sa (not equal-tempered), kept in one table so shruti profiles can replace it later.
export type SwaraKey = "S" | "r" | "R" | "g" | "G" | "m" | "M" | "P" | "d" | "D" | "n" | "N";
export type Tradition = "Hindustani" | "Carnatic";

export const SWARA: Record<SwaraKey, { label: string; cents: number }> = {
  S: { label: "Sa", cents: 0 },
  r: { label: "re", cents: 112 },   // komal Re
  R: { label: "Re", cents: 204 },
  g: { label: "ga", cents: 316 },   // komal Ga
  G: { label: "Ga", cents: 386 },
  m: { label: "Ma", cents: 498 },
  M: { label: "Ma#", cents: 590 },  // tivra Ma
  P: { label: "Pa", cents: 702 },
  d: { label: "dha", cents: 814 },
  D: { label: "Dha", cents: 884 },
  n: { label: "ni", cents: 996 },
  N: { label: "Ni", cents: 1088 },
};

export interface Raga {
  id: string;
  name: string;
  tradition: Tradition;
  swaras: SwaraKey[]; // ascending, one octave, without the upper Sa
}

export const RAGAS: Raga[] = [
  { id: "yaman", name: "Yaman", tradition: "Hindustani", swaras: ["S", "R", "G", "M", "P", "D", "N"] },
  { id: "bhairav", name: "Bhairav", tradition: "Hindustani", swaras: ["S", "r", "G", "m", "P", "d", "N"] },
  { id: "bhupali", name: "Bhupali", tradition: "Hindustani", swaras: ["S", "R", "G", "P", "D"] },
  { id: "kafi", name: "Kafi", tradition: "Hindustani", swaras: ["S", "R", "g", "m", "P", "D", "n"] },
  { id: "kalyani", name: "Kalyani", tradition: "Carnatic", swaras: ["S", "R", "G", "M", "P", "D", "N"] },
  { id: "shankarabharanam", name: "Shankarabharanam", tradition: "Carnatic", swaras: ["S", "R", "G", "m", "P", "D", "N"] },
  { id: "mayamalavagowla", name: "Mayamalavagowla", tradition: "Carnatic", swaras: ["S", "r", "G", "m", "P", "d", "N"] },
];

export const SA_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
