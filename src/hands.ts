import { FilesetResolver, HandLandmarker, NormalizedLandmark } from "@mediapipe/tasks-vision";

export type TrackerSession = { tracker: HandLandmarker; delegate: "GPU" | "CPU" };
export async function createTracker(preferCpu = false): Promise<TrackerSession> {
  const fileset = await FilesetResolver.forVisionTasks(import.meta.env.BASE_URL + "mediapipe/wasm");
  const modelAssetPath = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
  const create = (delegate: "GPU" | "CPU") => HandLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath, delegate },
    runningMode: "VIDEO",
    numHands: 1,
    minHandDetectionConfidence: 0.5,
    minHandPresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });
  if (preferCpu) return { tracker: await create("CPU"), delegate: "CPU" };
  try { return { tracker: await create("GPU"), delegate: "GPU" }; }
  catch (gpuError) {
    console.warn("GPU hand tracking unavailable; trying CPU.", gpuError);
    return { tracker: await create("CPU"), delegate: "CPU" };
  }
}

const dist = (a: NormalizedLandmark, b: NormalizedLandmark) => Math.hypot(a.x - b.x, a.y - b.y);

/** Cursor = midpoint of thumb tip and index tip. ratio = pinch distance / palm size. x is mirrored. */
export function readHand(lm: NormalizedLandmark[]) {
  const palm = dist(lm[0], lm[9]);
  return {
    x: 1 - (lm[4].x + lm[8].x) / 2,
    y: (lm[4].y + lm[8].y) / 2,
    ratio: palm > 0.0001 ? dist(lm[4], lm[8]) / palm : Infinity,
  };
}
