/** `pnpm budgets`: measures size, speed, card, messages and disk, prints each beside its limit, fails when one is over. */
import { execFileSync, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { firstSound } from "./budget-sound.mjs";

// The parts measured here are TypeScript sources, and this lets plain Node read them.
await import("../packages/hub/src/ai/testing/run-ts.mjs");

const root = fileURLToPath(new URL("..", import.meta.url));
const at = (path) => join(root, path);
const load = (path) => import(new URL(`../${path}`, import.meta.url));
const MEGABYTE = 1_000_000;
const KILOBYTE = 1024;

const sizeOf = (path) => {
  const found = statSync(path);
  if (!found.isDirectory()) return found.size;
  return readdirSync(path).reduce((sum, name) => sum + sizeOf(join(path, name)), 0);
};

function build() {
  for (const path of ["packages/hub/build.mjs", "packages/extension/build.mjs"]) {
    execFileSync(process.execPath, [at(path)], { stdio: "pipe" });
  }
}

/** The files that `npm install` brings, and the speech engine for this system. */
function installSize() {
  const { files } = JSON.parse(readFileSync(at("packages/hub/package.json"), "utf8"));
  const endings = files.map((pattern) => pattern.replace("dist/*", ""));
  const own = readdirSync(at("packages/hub/dist")).filter((name) =>
    endings.some((end) => name.endsWith(end)),
  );
  const programs = own.reduce((sum, name) => sum + sizeOf(at(`packages/hub/dist/${name}`)), 0);
  const engine = createRequire(at("packages/hub/package.json")).resolve("sherpa-onnx-node");
  const beside = dirname(dirname(engine));
  const system = `sherpa-onnx-${process.platform === "win32" ? "win" : process.platform}-${process.arch}`;
  const native = join(beside, system);
  if (!existsSync(native)) throw new Error(`The speech engine for this system is not beside ${beside}`);
  return (programs + sizeOf(dirname(engine)) + sizeOf(native)) / MEGABYTE;
}

function layerSize() {
  const files = ["page.js", "page-errors.js"].map((name) =>
    readFileSync(at(`packages/extension/dist/${name}`)),
  );
  return files.reduce((sum, file) => sum + gzipSync(file).length, 0) / KILOBYTE;
}

/** Highlight and idle are measured by the layer's own test in a real browser, which prints them. */
function layerSpeed() {
  const args = ["exec", "playwright", "test", "-c", "packages/extension/page-tests", "budget", "--no-deps"];
  const { stdout, stderr } = spawnSync("pnpm", args, { cwd: root, encoding: "utf8" });
  const number = (pattern) => {
    const found = pattern.exec(stdout)?.[1];
    if (found === undefined) throw new Error(`The page layer was not measured:\n${stdout}${stderr}`);
    return Number(found);
  };
  return { highlight: number(/p95 ([\d.]+) ms/), idle: number(/idle: ([\d.]+)%/) };
}

const LONG = "Überaus lange Bezeichnung mit vielen Wörtern und einem Schlüssel 4111 ".repeat(5).slice(0, 300);
const PLACE = { origin: "http://shop.test", address: "http://shop.test/a", title: LONG };
const VIEW = { width: 1200, height: 800, scale: 2 };
const markOf = (number) => ({
  number,
  at: number * 100,
  how: "picked",
  target: {
    kind: "element",
    role: "button",
    name: LONG,
    box: { x: 1000, y: 1000, width: 100, height: 100 },
    selector: LONG,
    state: Array(12).fill(LONG),
    around: { heading: LONG, landmark: LONG, label: LONG, neighbours: Array(6).fill(LONG) },
  },
});
const MARKS = Array.from({ length: 20 }, (_, index) => markOf(index + 1));

/** The heaviest remark the protocol allows: every field full, every list at its end. */
async function cardTokens() {
  const { buildCard, CARD_TOKENS, estimateTokens } = await load("packages/core/src/context/index.ts");
  const words = MARKS.map(({ number }) => `${LONG} [${number}]`)
    .join(" ")
    .slice(0, 8000);
  const input = {
    remark: {
      id: "r".repeat(100),
      mode: "text",
      startedAt: 1,
      place: PLACE,
      view: VIEW,
      words: { text: words, spoken: false, marks: MARKS },
    },
    path: Array.from({ length: 200 }, () => ({
      at: 1,
      kind: "click",
      place: PLACE,
      target: { role: LONG, name: LONG },
    })),
    trouble: Array.from({ length: 50 }, () => ({ at: 1, kind: "console", message: LONG.repeat(6) })),
    troubleTotal: 500,
    abilities: { console: true, network: true, picture: true, outline: true, microphone: true },
    waiting: Array.from({ length: 50 }, (_, index) => ({ id: `draft-${index}`, title: LONG })),
  };
  return { tokens: estimateTokens(buildCard(input).text), limit: CARD_TOKENS };
}

async function until(look, what) {
  for (const end = Date.now() + 60_000; Date.now() < end; ) {
    if (look()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error(`Waited in vain for ${what}`);
}

/** The real relay and hub in a throwaway home: the time to the first answer, and the largest message under load. */
async function hubNumbers() {
  const { Home } = await load("e2e/kit/home.ts");
  const { Surface } = await load("e2e/kit/surface.ts");
  const { PROGRAMS } = await load("e2e/kit/build.ts");
  const { baseSettings } = await load("e2e/kit/settings.ts");
  execFileSync(process.execPath, [at("packages/hub/build.mjs"), "--out", PROGRAMS], { stdio: "pipe" });
  const abilities = { console: true, network: true, picture: false, outline: false, microphone: false };
  const starts = [];
  const open = async (home) => {
    const from = performance.now();
    const line = new Surface(home.folder);
    line.send({ type: "hello", version: 1, surface: { kind: "browser", name: "Budget", abilities } });
    await until(() => line.heard.some(({ type }) => type === "state"), "the first state");
    starts.push(performance.now() - from);
    return line;
  };
  let largest = 0;
  for (let round = 0; round < 3; round += 1) {
    const home = await Home.make();
    await home.write({ ...baseSettings(home), sites: [{ origin: PLACE.origin }] });
    const line = await open(home);
    if (round === 0) largest = await largestMessage(line);
    line.leave();
    await home.remove();
  }
  return { start: Math.min(...starts), largest: largest / KILOBYTE };
}

async function largestMessage(line) {
  line.send({ type: "session", action: "start", place: PLACE, view: VIEW });
  const steps = Array(50).fill({
    at: 1,
    kind: "click",
    place: PLACE,
    target: { role: "button", name: LONG },
  });
  const trouble = Array(50).fill({ at: 1, kind: "console", message: LONG.repeat(6) });
  for (let round = 0; round < 4; round += 1) line.send({ type: "journey", steps, trouble });
  const said = { type: "remark", id: "heavy" };
  line.send({ ...said, phase: "begin", mode: "text", at: 1, place: PLACE, view: VIEW });
  for (const mark of MARKS) line.send({ ...said, phase: "mark", mark });
  line.send({ ...said, phase: "end", at: 2, text: LONG.repeat(26) });
  await until(() => line.heard.some(({ type }) => type === "draft"), "the draft");
  return Math.max(...line.heard.map((message) => Buffer.byteLength(JSON.stringify(message))));
}

/** Fills a store until it refuses. The cap is the smallest the settings take, so that little is written. */
async function diskUse() {
  const { createEvidenceStore } = await load("packages/hub/src/storage/evidence.ts");
  const { Settings } = await load("packages/protocol/src/settings.ts");
  const cap = 10 * MEGABYTE;
  const folder = at(`.artifacts/budget-${randomBytes(4).toString("hex")}`);
  const store = createEvidenceStore(folder, () => cap);
  const picture = {
    format: "image/png",
    data: Buffer.alloc(900_000).toString("base64"),
    width: 10,
    height: 10,
  };
  try {
    for (let index = 0; index < 20; index += 1) await store.keep(`remark-${index}`, picture);
    const share = (100 * (await store.usedBytes())) / cap;
    return { share, usual: Settings.parse({}).storage.capMegabytes };
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

build();
const speed = layerSpeed();
const card = await cardTokens();
const hub = await hubNumbers();
const disk = await diskUse();
const sound = await firstSound();
const rows = [
  ["Page layer, compressed", layerSize(), 30, "KB"],
  ["Highlight after the pointer, p95", speed.highlight, 16, "ms"],
  ["Page layer while idle", speed.idle, 1, "%"],
  ["Heaviest context card", card.tokens, card.limit, "tokens"],
  ["Largest message to the browser", hub.largest, 1024, "KB"],
  ["Install size without voice packs", installSize(), 50, "MB"],
  ["Browser to first answer, hub not running", hub.start, 2000, "ms"],
  ["Evidence on disk, share of the cap", disk.share, 100, "%"],
  ["Cap by default", disk.usual, 200, "MB"],
  ...sound,
];
const isFine = ([, value, limit]) => value <= limit;
for (const row of rows) {
  const [name, value, limit, unit] = row;
  const number = Number.isInteger(value) ? String(value) : value.toFixed(value < 10 ? 2 : 1);
  console.log(
    `${isFine(row) ? "ok  " : "OVER"} ${name.padEnd(42)} ${number.padStart(8)} of ${limit} ${unit}`,
  );
}
process.exit(rows.every(isFine) ? 0 : 1);
