import { Raga, SWARA } from "./ragas";

export interface Note { label: string; cents: number }
export interface Resolved { index: number; label: string; cents: number; notes: Note[] }

export const nearestIndex = (notes: Note[], cents: number) =>
  notes.reduce((best, n, i) => (Math.abs(n.cents - cents) < Math.abs(notes[best].cents - cents) ? i : best), 0);

/**
 * x in [0,1] spans the raga's swaras plus upper Sa.
 * Raga-safe mode: flat snap zone around each swara, glide between (meend-like).
 * Free mode: pitch is fully continuous across the octave (label shows the nearest swara of the raga).
 */
export function resolve(x: number, raga: Raga, free = false): Resolved {
  const notes: Note[] = [...raga.swaras.map((k) => SWARA[k]), { label: "Sa'", cents: 1200 }];
  const cx = Math.min(Math.max(x, 0), 1);
  if (free) {
    const cents = cx * 1200, index = nearestIndex(notes, cents);
    return { index, label: notes[index].label, cents, notes };
  }
  const n = notes.length, p = cx * (n - 1);
  const i = Math.min(Math.floor(p), n - 2), f = p - i, snap = 0.3;
  const t = f < snap ? 0 : f > 1 - snap ? 1 : (f - snap) / (1 - 2 * snap);
  const s = t * t * (3 - 2 * t);
  const cents = notes[i].cents + (notes[i + 1].cents - notes[i].cents) * s;
  const index = Math.round(p);
  return { index, label: notes[index].label, cents, notes };
}

/** Sa semitone (0 = C) -> Hz at the drone octave (C3 base). */
export const saFrequency = (semitone: number) => 130.81 * Math.pow(2, semitone / 12);
