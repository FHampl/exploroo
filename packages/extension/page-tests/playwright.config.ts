/** Runs the in-page layer in a real browser: `pnpm exec playwright test -c packages/extension/page-tests`. */
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { defineConfig } from "@playwright/test";
import { PORT } from "./port.js";

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

// Workers load this file too. Only the first process builds.
if (!process.env.TEST_WORKER_INDEX)
  execFileSync(process.execPath, [here("./build.mjs")], { stdio: "inherit" });

export default defineConfig({
  testDir: ".",
  outputDir: "./.out/test-results",
  fullyParallel: true,
  workers: 5,
  timeout: 20_000,
  expect: { timeout: 4000 },
  reporter: "line",
  // Budgets are measured alone, after everything else has let go of the machine.
  projects: [
    { name: "page", testIgnore: "budget.spec.ts" },
    { name: "budget", testMatch: "budget.spec.ts", dependencies: ["page"], fullyParallel: false },
  ],
  webServer: { command: `node ${here("./server.mjs")} ${PORT}`, port: PORT, reuseExistingServer: false },
});
