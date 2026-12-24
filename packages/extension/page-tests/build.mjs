/** Builds the harness: the real layer, exactly as it ships, with a small worker that speaks the wire. */
import { cp } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const here = (path) => fileURLToPath(new URL(path, import.meta.url));

export const EXTENSION = here("./.out/extension");

await build({
  entryPoints: [
    { in: here("../src/page/main.ts"), out: "page" },
    { in: here("../src/page/errors-main.ts"), out: "page-errors" },
    { in: here("./harness/worker.ts"), out: "worker" },
  ],
  outdir: EXTENSION,
  bundle: true,
  format: "iife",
  target: "chrome138",
  conditions: ["source"],
  minify: true,
  logLevel: "warning",
});
await cp(here("./harness/manifest.json"), `${EXTENSION}/manifest.json`);
