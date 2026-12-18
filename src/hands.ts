import { FilesetResolver, HandLandmarker, NormalizedLandmark, HandLandmarkerResult } from "@mediapipe/tasks-vision";
import { HandSample, physicalSide } from "./play/twoHands";

export type TrackerSession = { tracker: HandLandmarker; delegate: "GPU" | "CPU" };
export async function createTracker(preferCpu = false): Promise<TrackerSession> {
  const fileset = await FilesetResolver.forVisionTasks(import.meta.env.BASE_URL + "mediapipe/wasm");
  const modelAssetPath = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
  const create = (delegate: "GPU" | "CPU") => HandLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath, delegate },
    runningMode: "VIDEO",
    numHands: 2,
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

/** Raw model handedness is kept separate from the mirrored display coordinates. */
export function readHands(result: HandLandmarkerResult, swap: boolean): HandSample[] {
  return result.landmarks.flatMap((lm, i) => {
    if (lm.length < 21 || !lm.every(p => Number.isFinite(p.x) && Number.isFinite(p.y))) return [];
    const h = readHand(lm);
    const category = (result.handedness ?? result.handednesses)?.[i]?.[0];
    const confidence = Number.isFinite(category?.score) ? category.score : 0;
    return [{ ...h, palmX: 1 - lm[9].x, palmY: lm[9].y,
      side: physicalSide(category?.categoryName || category?.displayName, confidence, swap), confidence }];
  });
}
