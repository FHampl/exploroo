/** Unit and contract tests of every package. Browser tests live in e2e and run with Playwright. */
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/** Tests read the packages' sources, so an old build can never make them pass or fail. */
const alias = ["protocol", "core", "testkit"].map((name) => ({
  find: `@exploroo/${name}`,
  replacement: fileURLToPath(new URL(`./packages/${name}/src/index.ts`, import.meta.url)),
}));

export default defineConfig({
  resolve: { alias },
  test: { include: ["packages/*/src/**/*.test.{ts,tsx}", "scripts/**/*.test.ts"] },
});
