/** Unit and contract tests of every package. Browser tests live in e2e and run with Playwright. */
import { defineConfig } from "vitest/config";

/** Tests read the packages' sources, so an old build can never make them pass or fail. */
const conditions = ["source", "node", "import", "module", "default"];

export default defineConfig({
  resolve: { conditions },
  ssr: { resolve: { conditions }, noExternal: [/^@exploroo\//] },
  test: { include: ["packages/*/src/**/*.test.{ts,tsx}", "scripts/**/*.test.ts"] },
});
