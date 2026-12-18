# jubilant-tribble — NAADA

NAADA is a browser-based gesture-controlled Indian classical music instrument.

## Run locally

Requirements: Node.js, npm and a modern browser with webcam and Web Audio support.

```sh
npm ci
npm run build
npm run dev
```

Open the local URL printed by Vite (usually http://localhost:5173). Press Start and allow camera access. Pinch to play, release to stop, move horizontally to change pitch, and vertically to change volume. Hold the mouse down on the stage if camera tracking is unavailable.

The hand tracker downloads model and WASM assets from external hosts, so the initial camera setup needs internet access.

## Baseline status

Imported v0.1.0 from the project handover. Webcam and audio behavior still require manual verification; the import does not change the original application code.
