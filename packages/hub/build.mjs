/** Builds the hub's programs as single files into dist, or into the folder after `--out`. */
import { chmod, copyFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const here = (path) => fileURLToPath(new URL(path, import.meta.url));

const PROGRAMS = {
  exploroo: "src/cli/main.ts",
  relay: "src/relay/main.ts",
  hub: "src/runtime/main.ts",
  "tool-bridge": "src/ai/tool-bridge.ts",
  speech: "src/speech/program/main.ts",
};

/** The program inside an adapter's package. Its export list does not name it. */
const adapter = (name) => {
  const manifest = createRequire(import.meta.url).resolve(`@agentclientprotocol/${name}/package.json`);
  return join(dirname(manifest), "dist", "index.js");
};

/** Native code cannot be part of a single file. */
const OUTSIDE = ["sherpa-onnx-node"];

const after = (name) =>
  process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined;
const outdir = after("--out") ?? here("dist");
/** Tells a relay that the hub it finds is older than itself. `--built-at` is for tests. */
const builtAt = Number(after("--built-at") ?? Date.now());

await build({
  entryPoints: [
    ...Object.entries(PROGRAMS).map(([out, path]) => ({ in: here(path), out })),
    // Only the adapter itself. The agent's 324 MB program is the one the person installed.
    { in: adapter("claude-agent-acp"), out: "claude-agent-acp" },
  ],
  outdir,
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  conditions: ["source"],
  external: OUTSIDE,
  define: { EXPLOROO_BUILT_AT: String(builtAt) },
  minify: true,
  legalComments: "linked",
  // Parts of the SDKs are still CommonJS and ask for `require`.
  banner: {
    js: 'import { createRequire as makeRequire } from "node:module"; const require = makeRequire(import.meta.url);',
  },
  logLevel: "warning",
});
// Published as one finished file already.
await copyFile(adapter("codex-acp"), `${outdir}/codex-acp.js`);
await chmod(`${outdir}/exploroo.js`, 0o755);
console.log(`built ${Object.keys(PROGRAMS).join(", ")}`);
