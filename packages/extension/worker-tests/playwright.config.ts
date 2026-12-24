/** Runs the real extension with a stand-in hub, in Chromium or, with `EXPLOROO_BROWSER=edge`, in the installed Edge. */
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { defineConfig } from "@playwright/test";
import { writeSound } from "./sound.js";

const isEdge = process.env.EXPLOROO_BROWSER === "edge";

// Workers load this file too. Only the first process builds.
if (!process.env.TEST_WORKER_INDEX) {
  writeSound();
  if (!process.env.NOBUILD)
    for (const flags of [[], ["--test"]])
      execFileSync(process.execPath, [fileURLToPath(new URL("../build.mjs", import.meta.url)), ...flags]);
}

export default defineConfig({
  testDir: ".",
  outputDir: "./.out/test-results",
  fullyParallel: true,
  // Edge's windows cover each other, and a covered window gives no picture.
  workers: isEdge ? 1 : 4,
  timeout: isEdge ? 60_000 : 40_000,
  expect: { timeout: 8000 },
  reporter: "line",
});
