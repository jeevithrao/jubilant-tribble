// Small, original additive timbres. These are approximations, not recordings.
export const clamp = (v: number, min = 0, max = 1) => Math.max(min, Math.min(max, Number.isFinite(v) ? v : min));

export const FLUTE_HARMONICS = [0, 1, 0.18, 0.085, 0.035, 0.012] as const;
export const TANPURA_BODY = [0, 1, 0.38, 0.23, 0.13, 0.09, 0.05, 0.025] as const;
export const TANPURA_BRIGHT = [0, 0, 0.25, 0.35, 0.42, 0.34, 0.27, 0.19, 0.13, 0.09, 0.06] as const;

export function harmonicWave(ctx: AudioContext, harmonics: readonly number[]) {
  return ctx.createPeriodicWave(new Float32Array(harmonics.length), new Float32Array(harmonics));
}

export type Register = "low" | "middle" | "high";
const REGISTER: Record<Register, number> = { low: 1, middle: 2, high: 4 };
export const melodyFrequency = (saHz: number, cents: number, register: Register = "middle") =>
  saHz * REGISTER[register] * 2 ** (cents / 1200);

export type DroneTuning = "pa" | "ma" | "ni" | "komalNi" | "sa";
// Lower-octave accompaniment followed by two tonic strings and lower Sa.
// Ratios match the app's existing cents table instead of Western semitones.
const FIRST_CENTS: Record<DroneTuning, number> = { pa: 702, ma: 498, ni: 1088, komalNi: 996, sa: 0 };
export function droneRatios(tuning: DroneTuning): readonly number[] {
  const first = tuning === "sa" ? 1 : 2 ** ((FIRST_CENTS[tuning] - 1200) / 1200);
  return [first, 1, 1, 0.5];
}

export const DRONE_PATTERNS: { id: DroneTuning; name: string; sequence: string }[] = [
  { id: "pa", name: "Pa drone", sequence: "Pa · Sa · Sa · lower Sa" },
  { id: "ma", name: "Ma drone", sequence: "Ma · Sa · Sa · lower Sa" },
  { id: "ni", name: "Ni drone", sequence: "Ni · Sa · Sa · lower Sa" },
  { id: "komalNi", name: "Komal Ni drone", sequence: "ni · Sa · Sa · lower Sa" },
  { id: "sa", name: "Sa only", sequence: "Sa · Sa · Sa · lower Sa" },
];

export function hold(param: AudioParam, time: number) {
  // All current Chromium releases support this; older implementations can
  // at least cancel the queued envelope and fade toward the next value.
  if (typeof param.cancelAndHoldAtTime === "function") param.cancelAndHoldAtTime(time);
  else { const value = param.value; param.cancelScheduledValues(time); param.setValueAtTime(value, time); }
}
