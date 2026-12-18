# jubilant-tribble — NAADA

NAADA is a browser-based gesture-controlled Indian classical music instrument.

## Run locally

Use a modern Chrome or Edge browser and Node.js 22+.

```sh
npm ci
npm test
npm run build
npm run dev
```

Open the exact localhost URL printed by Vite (usually http://localhost:5173). Click **Start camera & audio** and allow camera access. The mirrored preview appears before the tracker finishes loading. The MediaPipe WASM runtime is copied from the installed npm package automatically; the model still downloads from Google and needs internet on initial load.

- **Swara practice** (default): hold a stable raga note, with a small hysteresis zone to reduce jumps.
- **Raga glide**: glide between swaras; optionally enable approximate gamaka.
- **Free pitch**: continuous octave for expressive experiments.
- **Soft flute** (default) and **Pure tone**: gentle additive synthesized voices with crossfading and a volume-responsive flute filter; not authentic recorded instruments.
- **Melody register**: low, middle or high; the displayed melody Sa frequency adjusts to the selected octave.
- **Tanpura & tuning**: Pa, shuddha Ma, shuddha Ni, komal Ni or Sa-only patterns; independent level, pluck interval and a scale-membership warning. The four-string model uses separate body and brighter bridge-like envelopes and audio-clock scheduling.
- Pinch to play, release to stop. Move horizontally for pitch and vertically for volume.
- If the webcam is unavailable, **Play without camera** and hold the mouse/touch on the stage.
- Use **Stop** to release the webcam and close audio. Camera can also be disabled/retried independently.

## Camera troubleshooting

1. Open localhost (or HTTPS), not a file URL or insecure network IP.
2. Allow camera access in the browser site settings and Windows privacy settings.
3. Close other programs using the webcam.
4. If preview is visible but tracker loading fails, confirm internet access and try the retry button. GPU initialization/runtime failures fall back to CPU.
5. Open DevTools Console for diagnostic errors.

## Verification

The CP1 stability release adds camera lifecycle/error handling, matched WASM assets, pinch calibration, stable swaras, smoother synthesis, drone cancellation and automated core tests. The audio is synthesized and must still be evaluated by listening. Real camera tracking and hardware latency require local user testing.

CP2 (v0.3.0) adds the advanced synthesized tanpura, controllable drone pattern and speed, octave selection, better melody timbre switching, and regression tests for tuning, scheduler cancellation/resume, and missed plucks. The tuning warning checks the current simplified swara set only; it is not authoritative raga accompaniment guidance. Real listening on your speakers or headphones is still necessary to judge authenticity and balance.
