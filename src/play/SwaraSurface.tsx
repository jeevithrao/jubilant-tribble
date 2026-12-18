import { CSSProperties, useRef } from "react";
import { Note } from "../music/engine";
import { keyboardIndex, keyLabel, wheelIndex } from "./input";

interface Props {
  kind: "wheel" | "keyboard";
  notes: Note[];
  active: number | null;
  target?: number | null;
  enabled: boolean;
  onHold: (token: string, index: number) => void;
  onRelease: (token: string) => void;
}

export function SwaraSurface({ kind, notes, active, target, enabled, onHold, onRelease }: Props) {
  const pointer = useRef<number | null>(null);
  const pointerToken = (id: number) => "surface:" + id;
  const map = (e: React.PointerEvent<HTMLDivElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    if (!b.width || !b.height) return null;
    const x = (e.clientX - b.left) / b.width, y = (e.clientY - b.top) / b.height;
    return kind === "wheel" ? wheelIndex(x, y, notes.length) : keyboardIndex(x, y, notes.length);
  };
  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!enabled || pointer.current !== e.pointerId) return;
    const index = map(e), token = pointerToken(e.pointerId);
    if (index === null) onRelease(token); else onHold(token, index);
  };
  const down = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!enabled || pointer.current !== null || e.button !== 0) return;
    e.preventDefault();
    pointer.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    move(e);
  };
  const up = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointer.current !== e.pointerId) return;
    pointer.current = null; onRelease(pointerToken(e.pointerId));
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
  };
  const noteButton = (note: Note, i: number) => {
    const token = "focus:" + i;
    const angle = i * 2 * Math.PI / notes.length;
    const placement = kind === "wheel" ? {
      left: `${50 + 35 * Math.sin(angle)}%`, top: `${50 - 35 * Math.cos(angle)}%`,
    } : undefined;
    return <button type="button" key={note.cents} disabled={!enabled}
      className={`swara-key ${active === i ? "active" : ""} ${target===i?"practice-target":""}`}
      style={placement as CSSProperties} aria-label={`${note.label}, ${note.cents} cents, key ${keyLabel(i)}`}
      aria-pressed={active === i} aria-current={target===i?"step":undefined}
      onKeyDown={e => {
        if ((e.key === " " || e.key === "Enter") && enabled) {
          e.preventDefault();
          if (!e.repeat) onHold(token, i);
        }
      }}
      onKeyUp={e => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); onRelease(token); } }}
      onBlur={() => onRelease(token)}>
      <span className="swara-name">{note.label}</span>
      <span className="swara-shortcut">{keyLabel(i)}</span>
      {kind === "keyboard" && <span className="swara-cents">{note.cents}¢</span>}
    </button>;
  };
  return <div className={`note-surface ${kind}`} aria-label={kind === "wheel" ? "Swara wheel" : "Swara keyboard"}>
    <div className={kind === "wheel" ? "wheel-board" : "keyboard-board"}
      style={{ "--note-count": notes.length } as CSSProperties}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up}>
      {kind === "wheel" && <div className="wheel-center" aria-hidden="true">
        <strong>{active === null ? "–" : notes[active]?.label}</strong>
        <small>{active === null ? "Hold a swara" : `${notes[active]?.cents} cents`}</small>
      </div>}
      {notes.map(noteButton)}
    </div>
    <p className="surface-hint">{enabled ? "Hold or drag across swaras. Or play using the letter keys shown." : "Start audio to play."}</p>
  </div>;
}
