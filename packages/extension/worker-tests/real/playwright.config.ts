/** Runs the worker against the real hub, with the end-to-end tests' own home and demo app. Not part of `pnpm test:e2e`. */
import { defineConfig } from "@playwright/test";
import { buildAll } from "../../../../e2e/kit/build.js";

if (!process.env.TEST_WORKER_INDEX && !process.env.NOBUILD) buildAll();

export default defineConfig({
  testDir: ".",
  testMatch: "*.real.ts",
  outputDir: "../.out/real",
  fullyParallel: true,
  workers: 2,
  timeout: 120_000,
  expect: { timeout: 20_000 },
  reporter: "line",
});
