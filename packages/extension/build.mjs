/** Builds the extension into dist, one line per entry. `--gallery` builds the panel's gallery instead, `--watch` keeps going, `--test` allows the test sites and speaks without sound, in dist-test. */
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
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
  {
    name: "page",
    scripts: { page: "src/page/main.ts", "page-errors": "src/page/errors-main.ts" },
    files: {},
  },
  { name: "worker", scripts: { worker: "src/worker/main.ts" }, files: { "manifest.json": "manifest.json" } },
  {
    name: "offscreen",
    scripts: { offscreen: "src/offscreen/main.ts", "mic-worklet": "src/offscreen/worklet.ts" },
    files: { "offscreen.html": "src/offscreen/offscreen.html" },
  },
  {
    name: "welcome",
    scripts: { welcome: "src/welcome/main.tsx", "welcome.styles": "src/welcome/welcome.css" },
    files: { "welcome.html": "src/welcome/welcome.html" },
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
const isTest = process.argv.includes("--test");
const outdir = here(isGallery ? "gallery/.out" : isTest ? "dist-test" : "dist");

/** The test sites, and what is asked for with a site, need no prompt. Pictures still need the icon, because only `<all_urls>` would hide that. */
async function allowTestSites() {
  const file = `${outdir}/manifest.json`;
  const manifest = JSON.parse(await readFile(file, "utf8"));
  const { optional_permissions: withSite, ...rest } = manifest;
  const permissions = [...manifest.permissions, ...withSite];
  const allowed = { ...rest, permissions, host_permissions: ["http://*.test/*"] };
  await writeFile(file, JSON.stringify(allowed, null, 2));
}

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
    define: { IS_MUTED: String(isTest) },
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
if (isTest && !isGallery) await allowTestSites();
