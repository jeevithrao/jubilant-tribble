export type PlayingInterface = "gesture" | "wheel" | "keyboard" | "freehand";
export const DISCRETE_KEYS = ["KeyA", "KeyS", "KeyD", "KeyF", "KeyG", "KeyH", "KeyJ", "KeyK"] as const;
export const keyLabel = (index: number) => DISCRETE_KEYS[index]?.slice(3) ?? "";
export function keyIndex(code: string, count: number): number | null {
  const index = DISCRETE_KEYS.findIndex(key => key === code);
  return index >= 0 && index < count ? index : null;
}
export const discreteInterface = (mode: PlayingInterface) => mode === "wheel" || mode === "keyboard";

/** Monophonic last-held priority: releasing one note restores the last held note. */
export class HeldNotes {
  private held = new Map<string, number>();
  hold(token: string, index: number, count: number) {
    if (!Number.isInteger(index) || index < 0 || index >= count) { this.release(token); return; }
    if (this.held.get(token) === index) return;
    this.held.delete(token); this.held.set(token, index);
  }
  release(token: string) { this.held.delete(token); }
  clear() { this.held.clear(); }
  get current(): number | null {
    let active: number | null = null;
    for (const index of this.held.values()) active = index;
    return active;
  }
}

/** Equal radial sectors, Sa at the top, ascending clockwise. Center is silent. */
export function wheelIndex(x: number, y: number, count: number): number | null {
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isInteger(count) || count < 1) return null;
  const dx = x - .5, dy = y - .5, radius = Math.hypot(dx, dy);
  if (radius < .21 || radius > .5) return null;
  const angle = Math.atan2(dx, -dy);
  return ((Math.round(angle * count / (2 * Math.PI)) % count) + count) % count;
}

/** Virtual keyboard keys are equal-width and contain only the raga's swaras. */
export function keyboardIndex(x: number, y: number, count: number): number | null {
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isInteger(count) || count < 1 || x < 0 || x > 1 || y < 0 || y > 1) return null;
  return Math.min(count - 1, Math.floor(x * count));
}
