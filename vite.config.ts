import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { cpSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Copy the installed runtime, not a potentially incompatible CDN version.
// Vite serves this directory in dev and includes it in the production build.
const runtime = fileURLToPath(new URL("./node_modules/@mediapipe/tasks-vision/wasm/", import.meta.url));
const publicRuntime = fileURLToPath(new URL("./public/mediapipe/wasm/", import.meta.url));
mkdirSync(publicRuntime, { recursive: true });
cpSync(runtime, publicRuntime, { recursive: true });

export default defineConfig({ plugins: [react()] });
