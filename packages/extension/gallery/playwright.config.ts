/** Runs the panel's own browser tests on the gallery: `pnpm exec playwright test -c packages/extension/gallery`. */
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  outputDir: "./.out/test-results",
  globalSetup: "./setup.ts",
  fullyParallel: true,
  workers: "50%",
  reporter: "line",
  use: { viewport: { width: 400, height: 720 }, deviceScaleFactor: 2 },
});
