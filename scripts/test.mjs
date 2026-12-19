import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
try {
  mkdirSync(".test-build", { recursive: true });
  execFileSync(process.execPath, ["node_modules/typescript/bin/tsc", "--target", "ES2020", "--module", "commonjs",
    "--lib", "ES2020,DOM", "--strict", "--skipLibCheck", "--outDir", ".test-build",
    "src/music/engine.ts", "src/music/ragas.ts", "src/gesture.ts", "src/filter.ts", "src/gamaka.ts", "src/audio/audio.ts", "src/play/input.ts", "src/play/twoHands.ts", "src/practice/engine.ts", "src/practice/history.ts", "src/studio/storage.ts"], { stdio: "inherit" });
  writeFileSync(".test-build/package.json", '{"type":"commonjs"}');
  execFileSync(process.execPath, ["--test", "tests/core.test.cjs"], { stdio: "inherit" });
} finally {
  rmSync(".test-build", { recursive: true, force: true });
}
