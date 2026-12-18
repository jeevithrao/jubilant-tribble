export const clamp01 = (v: number) => Math.min(Math.max(Number.isFinite(v) ? v : 0, 0), 1);
export const zone = (v: number, a: number, b: number) => clamp01((v - a) / (b - a));

/** Hysteresis avoids repeated note attacks near the pinch threshold. */
export function pinchGate(ratio: number, wasOn: boolean, closeThreshold = 0.3): boolean {
  if (!Number.isFinite(ratio) || ratio < 0) return false;
  return wasOn ? ratio <= closeThreshold + 0.15 : ratio < closeThreshold;
}

export function cameraError(error: unknown): string {
  const name = error instanceof Error ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "Camera permission denied. Allow camera access in the browser site settings and retry.";
  if (name === "NotFoundError") return "No camera found. Connect or enable a webcam and retry.";
  if (name === "NotReadableError" || name === "AbortError") return "Camera could not start. Close other apps using it and retry.";
  if (name === "OverconstrainedError") return "Camera settings are unsupported. Try another camera.";
  return "Camera could not start. Check your browser and camera permissions, then retry.";
}
