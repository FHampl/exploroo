/** Makes the spoken remarks of the tests with Kokoro, a voice under Apache 2.0: `node scripts/make-clips.mjs <folder of kokoro-v1>`. */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const at = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const CLIPS = "packages/hub/src/speech/testing/";
const MADE = 24_000;
const RATE = 16_000;
/** A person's room is never silent. */
const NOISE = 0.012;

const TOTAL = "This total does not match the quote";
/** The number is the speaker in the pack. A speaker of another language brings the accent. */
const REMARKS = [
  ["total-american", 3, TOTAL],
  ["total-italian", 35, TOTAL],
  ["sidebar-british", 26, "The sidebar overlaps the table when I resize the window"],
  ["passenger-british", 21, "The passenger name disappears after I switch to the invoice tab"],
  ["label-hindi", 33, "The delivery instructions label is cut off"],
  ["pickup-noise", 34, "Can you check whether the pickup time uses the wrong time zone?"],
  ["save-spanish", 28, "When I click save nothing happens, but the console shows a five hundred"],
  ["aligned-french", 30, "This button and that column are not aligned"],
  ["bug-italian", 36, "This should be a bug, not an improvement"],
];

function wav(samples) {
  const bytes = Buffer.alloc(44 + samples.length * 2);
  bytes.write("RIFF", 0);
  bytes.writeUInt32LE(bytes.length - 8, 4);
  bytes.write("WAVEfmt ", 8);
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(RATE, 24);
  bytes.writeUInt32LE(RATE * 2, 28);
  bytes.writeUInt16LE(2, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write("data", 36);
  bytes.writeUInt32LE(samples.length * 2, 40);
  for (const [index, value] of samples.entries()) {
    bytes.writeInt16LE(Math.round(Math.max(-1, Math.min(1, value)) * 32_767), 44 + index * 2);
  }
  return bytes;
}

/** Without the quiet around the words, at the rate of the microphone. */
function trimmed(sound) {
  const isLoud = (value) => Math.abs(value) > 0.01;
  const inside = sound.slice(sound.findIndex(isLoud), sound.findLastIndex(isLoud) + MADE / 20);
  return Float32Array.from({ length: Math.floor((inside.length * RATE) / MADE) }, (_, index) => {
    const place = (index * MADE) / RATE;
    const before = Math.floor(place);
    const part = place - before;
    return (inside[before] ?? 0) * (1 - part) + (inside[before + 1] ?? 0) * part;
  });
}

/** The same noise every time, so the clip does not change without a reason. */
function noisy(sound) {
  let seed = 7;
  return sound.map((value) => {
    seed = (seed * 48_271) % 2_147_483_647;
    return value + (seed / 2_147_483_647 - 0.5) * 2 * NOISE;
  });
}

/** Where each word is, judged by how many sounds it has. The engine under test has no say in it. */
function placed(said, reader, milliseconds) {
  const words = said.split(" ");
  const sizes = words.map((word) => reader.soundsOf(word).replace(/[ˈˌ.,?]/g, "").length + 1);
  const all = sizes.reduce((sum, size) => sum + size, 0);
  let before = 0;
  return words.map((text, index) => {
    const start = Math.round((before / all) * milliseconds);
    before += sizes[index];
    return { text, start, end: Math.round((before / all) * milliseconds) };
  });
}

const pack = process.argv[2];
if (!pack) throw new Error("Name the folder of the installed kokoro-v1 voice.");
const folder = mkdtempSync(join(tmpdir(), "ex-clips-"));
try {
  const outfile = join(folder, "voice.mjs");
  await build({
    entryPoints: [at("packages/hub/src/speech/program/voice.ts")],
    outfile,
    bundle: true,
    platform: "node",
    format: "esm",
    conditions: ["source"],
    logLevel: "warning",
    banner: { js: `import { createRequire as r } from "node:module"; const require = r(import.meta.url);` },
    define: { "import.meta.url": JSON.stringify(pathToFileURL(at("packages/hub/package.json")).href) },
  });
  const { loadVoice } = await import(pathToFileURL(outfile).href);
  const { reader, speak } = await loadVoice(pack);
  const say = async (said, speaker) => trimmed(await speak(reader.soundsOf(`${said}.`), speaker));
  const clips = [];
  for (const [id, speaker, said] of REMARKS) {
    const sound = await say(said, speaker);
    writeFileSync(at(`${CLIPS}${id}.wav`), wav(id.endsWith("noise") ? noisy(sound) : sound));
    clips.push({ id, said, words: placed(said, reader, (sound.length / RATE) * 1000) });
  }
  writeFileSync(at(`${CLIPS}clips.json`), `${JSON.stringify(clips, null, 2)}\n`);
  writeFileSync(at("e2e/kit/clips/approve-it.wav"), wav(await say("Approve it", 3)));
} finally {
  rmSync(folder, { recursive: true, force: true });
}
