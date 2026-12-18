import { clamp01, pinchGate, zone } from "../gesture";
import type { PitchMode } from "../music/engine";

export type HandSide = "Left" | "Right";
export type HandPreference = "auto" | HandSide;
export type ControlRole = "expression" | "settings";
export type HandSample = { x: number; y: number; ratio: number; palmX: number; palmY: number; side: HandSide | null; confidence: number };
export type SettingTarget = "raga" | "sa" | "mode";
export const SETTINGS: readonly SettingTarget[] = ["raga", "sa", "mode"];
export const SETTING_LABELS: Record<SettingTarget, string> = { raga: "Raga", sa: "Sa", mode: "Pitch mode" };

export function physicalSide(name: string | undefined, score: number, swap: boolean): HandSide | null {
  if (score < .7 || !Number.isFinite(score) || (name !== "Left" && name !== "Right")) return null;
  return swap ? name === "Left" ? "Right" : "Left" : name;
}

const distance = (a: HandSample, b: HandSample) => Math.hypot(a.palmX-b.palmX, a.palmY-b.palmY);
function bySide(hands: HandSample[], side: HandSide, previous: HandSample | null): HandSample | null {
  const matches = hands.filter(h => h.side === side);
  if (matches.length === 1) return matches[0];
  if (matches.length < 2 || !previous) return null;
  matches.sort((a,b) => distance(a, previous)-distance(b,previous));
  return distance(matches[0],previous) < .23 && distance(matches[1],previous)-distance(matches[0],previous) > .08 ? matches[0] : null;
}

/** Auto locks the first reliable physical side until all hands disappear.
 * Never transfer the melody to the remaining control hand when the player is lost.
 */
export class HandRoles {
  private locked: HandSide | null = null;
  private lastSeen: number | null = null;
  private previousPrimary: HandSample | null = null;
  private previousControl: HandSample | null = null;
  reset() { this.locked = null; this.lastSeen = null; this.previousPrimary = null; this.previousControl = null; }
  select(hands: HandSample[], preference: HandPreference, dual: boolean, now: number) {
    if (!hands.length) {
      if (this.lastSeen !== null && now - this.lastSeen > .6) this.reset();
      return { primary: null, control: null, locked: preference === "auto" ? this.locked : preference };
    }
    this.lastSeen = now;
    if (preference === "auto" && !this.locked) {
      const sorted = [...hands].filter(h => h.side !== null).sort((a,b) => b.confidence-a.confidence || Number(b.side === "Right") - Number(a.side === "Right"));
      if (sorted.length) this.locked = sorted[0].side;
    }
    const side = preference === "auto" ? this.locked : preference;
    let primary = side ? bySide(hands, side, this.previousPrimary) : !dual && hands.length === 1 ? hands[0] : null;
    const other = side === "Right" ? "Left" : "Right";
    let control = dual && side ? bySide(hands.filter(h=>h!==primary), other, this.previousControl) : null;
    // If labels appear to swap while the hands are separated, pause instead
    // of giving an already-pinched control hand ownership of the melody.
    if (dual && this.previousPrimary && this.previousControl) {
      const p = this.previousPrimary, c = this.previousControl;
      if (primary && distance(primary,c) < .15 && distance(primary,p) > distance(primary,c) + .12) primary = null;
      if (control && distance(control,p) < .15 && distance(control,c) > distance(control,p) + .12) control = null;
    }
    if (primary) this.previousPrimary = primary;
    if (control) this.previousControl = control;
    return { primary, control, locked: side };
  }
}

/** A lost hand must reopen before another note is allowed to start. */
export class ArmedPinch {
  private armed = false;
  private gate = false;
  reset() { this.armed = false; this.gate = false; }
  feed(ratio: number, threshold: number) {
    if (!Number.isFinite(ratio) || ratio < 0) { this.reset(); return false; }
    if (ratio > threshold + .15) this.armed = true;
    this.gate = this.armed && pinchGate(ratio, this.gate, threshold);
    return this.gate;
  }
}

export function expressionTarget(primaryY: number, secondary: HandSample | null, bending: boolean, mode: PitchMode) {
  const volume = 1 - (secondary ? zone(secondary.palmY, .15, .85) : clamp01(primaryY));
  const bend = secondary && bending && mode !== "swara" ? (zone(secondary.palmX,.2,.8) * 2 - 1) * 50 : 0;
  return { volume, bend };
}

export function settingsTarget(x: number): SettingTarget {
  return SETTINGS[Math.min(2, Math.floor(clamp01(x) * 3))];
}

/** Settings gesture: open palm over a stable zone, then deliberately pinch.
 * One action per pinch; no action with melody gate open or hand absent.
 */
export class SettingsGesture {
  private target: SettingTarget | null = null;
  private openedAt: number | null = null;
  private pinchedAt: number | null = null;
  private armed = false;
  private latched = false;
  private lastAction = -Infinity;
  reset() { this.target = null; this.openedAt = null; this.pinchedAt = null; this.armed = false; this.latched = false; }
  feed(target: SettingTarget | null, ratio: number, allowed: boolean, now: number, threshold: number): SettingTarget | null {
    if (!target || !allowed || !Number.isFinite(ratio) || ratio < 0) { this.reset(); return null; }
    if (target !== this.target) { this.reset(); this.target = target; }
    if (ratio > threshold + .15) {
      this.pinchedAt = null;
      if (this.openedAt === null) this.openedAt = now;
      if (now - this.openedAt >= .15) { this.armed = true; this.latched = false; }
      return null;
    }
    this.openedAt = null;
    if (ratio >= threshold) { this.pinchedAt = null; return null; }
    if (!this.armed || this.latched) return null;
    if (this.pinchedAt === null) this.pinchedAt = now;
    if (now - this.pinchedAt < .09 || now - this.lastAction < .5) return null;
    this.latched = true; this.armed = false; this.lastAction = now;
    return this.target;
  }
}
