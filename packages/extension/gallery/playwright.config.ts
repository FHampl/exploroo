/** Runs the panel's own browser tests on the gallery: `pnpm exec playwright test -c packages/extension/gallery`. */
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { defineConfig } from "@playwright/test";

// Workers load this file too. Only the first process builds.
if (!process.env.TEST_WORKER_INDEX) {
  execFileSync(process.execPath, [fileURLToPath(new URL("../build.mjs", import.meta.url)), "--gallery"]);
}

export default defineConfig({
  testDir: ".",
  outputDir: "./.out/test-results",
  fullyParallel: true,
  reporter: "line",
  // The full browser that is installed anyway, not the separate headless shell.
  use: { channel: "chromium", viewport: { width: 400, height: 720 }, deviceScaleFactor: 2 },
});
