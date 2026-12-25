/** Runs the real extension with the real hub: `pnpm test:e2e`. `EXPLOROO_BROWSER=edge` takes the installed Edge. */
import { defineConfig } from "@playwright/test";
import { isEdge } from "./kit/browser.js";
import { buildAll } from "./kit/build.js";

// Workers load this file too. Only the first process builds.
if (!process.env.TEST_WORKER_INDEX && !process.env.NOBUILD) buildAll();

export default defineConfig({
  testDir: ".",
  testMatch: "*.spec.ts",
  outputDir: "../.artifacts/e2e/results",
  fullyParallel: true,
  // Edge's windows cover each other, and a covered window gives no picture.
  workers: isEdge ? 1 : 6,
  timeout: 60_000,
  expect: { timeout: 20_000 },
  reporter: "line",
});
