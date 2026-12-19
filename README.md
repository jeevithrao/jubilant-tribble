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

## Playing interfaces (CP3, v0.4.0)

- **Camera gestures:** pinch to play and move horizontally/vertically for pitch/volume, as before.
- **Swara wheel:** the available raga notes are arranged clockwise from Sa. Hold or drag around the outer ring; the center is silent.
- **Swara keyboard:** equal-width note pads limited to the selected raga (not a Western chromatic piano). Hold/click or drag across notes.
- **Freehand:** use the larger mouse/touch playing area without a camera. Select swara practice, glide or free pitch from the pitch-mode control.

The wheel and keyboard support physical keys **A S D F G H J K** mapped to the current raga's ascending notes; shorter ragas leave unused keys silent. Hold a key to sustain, release to stop or restore the previous held key. The keyboard and wheel are monophonic, and gesture gamaka is only available in camera mode. You can still use keyboard Tab and hold Space/Enter on a focused note.

Switching playing interfaces releases all held notes and clears the pitch trail; leaving camera mode also shuts off the camera. Returning to camera mode requires clicking Enable/retry camera. The audio and drone continue across interface changes. Browser blur, pointer cancellation and raga changes clear discrete notes. Automated tests cover mapping, priority and reset; physical input/browser usability still needs manual verification.

## Two-hand camera controls (CP4, v0.5.0)

The camera supports single-hand (default) and two-hand layouts. Choose the physical playing hand (Left or Right), or Auto to lock the first confidently recognized hand. If your webcam labels appear reversed, use **Swap detected labels**. Auto can select a new hand after both have been absent for roughly 0.6 seconds. Reopen the playing hand before pinching when starting, changing roles or recovering from tracking loss.

- **Expression:** the playing hand pinches and selects pitch. The other hand controls volume vertically; its deliberate pinch enables a bounded ±50-cent horizontal bend in glide/free pitch only. Swara practice remains exact. When the control hand disappears, volume smoothly falls back to the playing hand and pitch bend returns to zero.
- **Settings:** keep the playing hand open (melody released). Move the control hand into the marked Raga, Sa or Pitch mode zone, open and hold, then pinch to cycle once. Reopen before the next change. Controls never intentionally change settings while a melody note is gated on.
- Only the assigned playing hand can start notes; reordered detections, low-confidence labels, approximate spatial swap detection and lost-hand rearming guard against accidental role transfers. Swara keyboard, wheel and freehand work as before.

The multi-hand assignment and gesture thresholds are software-tested with simulated landmarks/hand samples, not real camera footage; actual accuracy, handedness and latency still require hardware calibration.

## Tala and rhythm (CP5, v0.6.0)

- Rhythm is optional (off by default) and works with each playing interface, separately from melody and tanpura. Start audio first or enable rhythm in advance.
- Hindustani: Teentaal (16 beats: 4+4+4+4), Dadra (6: 3+3), Keherwa (8: 4+4). Each shows a beginner theka variant with sam, taali and khali markers.
- Carnatic: Adi Tala (8 beats: 4+2+2), showing the laghu and two drutams with clap, finger counts, and wave. Its percussion is a basic practice pulse, not a prescribed mridangam composition.
- Set tempo between 40–180 BPM (one pulse per beat) and rhythm level from 0–100%. The audio clock drives playback and the current beat/cycle display together. Tempo changes preserve the cycle phase; changing tala or clicking Restart cycle begins a fresh cycle.
- All percussion sounds are synthesized approximations, not recorded tabla or mridangam. Timing and cancellation are covered by simulated audio-clock tests; instrument timbre, browser latency and musical balance still need listening checks.

## Guided learning and practice (CP6, v0.7.0)

Start audio, choose a raga and any playing interface, then open **Learn & practice**. Select a first-three-swaras, ascending, descending, combined, or three-note pattern exercise. Exercises use the app's existing ordered swara sets; these are not authoritative aroha/avaroha or characteristic raga phrase transcriptions.

- Guided mode: stay within the selected pitch tolerance for the required hold duration. Beginner, intermediate and advanced tighten tolerance (35/25/15 cents) and increase the hold (0.35/0.45/0.55 seconds). Guided pitch score is the proportion of observed sounding time in tune; silence and long frame gaps do not earn hold credit.
- Timed mode: the selected tala restarts, with a four-beat count-in, followed by one target per beat. Pitch credit requires at least 40% of the beat in tune; timing credit requires a new entrance into the target tolerance within ±30/22/15% of a beat, respectively, and pitch credit for that beat. The score averages pitch and timing percentages. Rhythm is enabled for the exercise and restored to off afterward if it was originally off.
- The target note is highlighted in the swara wheel or keyboard. Camera/freehand players see the target and cents deviation in the exercise panel. Feedback measures the app's commanded melody, not microphone pitch, actual audio output or external instruments.
- Completed results are retained in browser local storage (latest 30, ten displayed) and can be cleared. No account or network storage is needed. Cancelled exercises are not saved. Changing relevant settings or leaving the window ends an active exercise.
- Timing and scoring are software estimates based on the audio clock and observed frame samples. Real camera latency, accessibility and listening quality still need manual verification.

## Recording studio (CP7, v0.8.0)

Open **Recording studio** after starting audio. Record a melody with any playing interface, then stop to save it. Each clip retains timestamped pitch (including glides/bends), dynamics, rests and the original raga, Sa, voice and register. The recording stops at two minutes or the bounded event limit. Moving away from the window or stopping audio saves an active recording; an empty recording is discarded. Raga, Sa, voice and register are locked while recording.

- Library: up to ten compositions stored locally in your browser, with rename, selection and confirmed deletion. No clips are silently overwritten when full. If browser storage fails, export the in-memory compositions before closing the tab.
- Playback: play, pause, seek or stop. Playback is a separate synthesized melody track through the app's audio output, so you can play along live or use Learn & practice simultaneously. The timeline and notation show nearest swaras; the raw project retains the pitch changes.
- Export: mono 24 kHz, 16-bit PCM WAV, JSON project (timestamped controls and metadata), or CSV nearest-swara timeline. JSON import is not implemented in this release.
- This is melody-event recording and re-synthesis, not a bit-exact copy of the live audio mix. It does not record microphone, video, tanpura, tala or master-volume automation. Live and replay timbres can differ slightly; listening, browser download behavior and real device tracking still require manual testing.
