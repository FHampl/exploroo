/** Unit and contract tests of every package. Browser tests live in e2e and run with Playwright. */
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { conditions: ["source"] },
  test: { include: ["packages/*/src/**/*.test.{ts,tsx}", "scripts/**/*.test.ts"] },
});
