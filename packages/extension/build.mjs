/** Builds the extension into dist, one line per entry. `--gallery` builds the panel's gallery instead, `--watch` keeps going. */
import { cp, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { context } from "esbuild";

const here = (path) => fileURLToPath(new URL(path, import.meta.url));

/** `scripts` become `<name>.js` or `<name>.css`. `files` are copied as they are. */
const ENTRIES = [
  {
    name: "panel",
    scripts: { panel: "src/panel/main.tsx", "panel.styles": "src/panel/panel.css" },
    files: { "panel.html": "src/panel/panel.html", icons: "src/design/icons" },
  },
];

const GALLERY = [
  {
    name: "gallery",
    scripts: {
      panel: "gallery/state.tsx",
      "panel.styles": "src/panel/panel.css",
      index: "gallery/index.ts",
      "index.styles": "gallery/index.css",
    },
    files: { "state.html": "src/panel/panel.html", "index.html": "gallery/index.html" },
  },
];

const isGallery = process.argv.includes("--gallery");
const isWatching = process.argv.includes("--watch");
const outdir = here(isGallery ? "gallery/.out" : "dist");

async function build({ name, scripts, files }) {
  const entryPoints = Object.entries(scripts).map(([out, path]) => ({
    in: here(path),
    out: out.replace(".styles", ""),
  }));
  const builder = await context({
    entryPoints,
    outdir,
    bundle: true,
    format: "iife",
    target: "chrome138",
    conditions: ["source"],
    jsx: "automatic",
    jsxImportSource: "preact",
    minify: !isWatching && !isGallery,
    sourcemap: isWatching || isGallery ? "linked" : false,
    logLevel: "warning",
  });
  await builder.rebuild();
  for (const [out, path] of Object.entries(files))
    await cp(here(path), `${outdir}/${out}`, { recursive: true });
  if (isWatching) await builder.watch();
  else await builder.dispose();
  console.log(`built ${name}`);
}

await mkdir(outdir, { recursive: true });
await Promise.all((isGallery ? GALLERY : ENTRIES).map(build));
