/** Runs the built speech process with a real voice pack on recorded remarks. Skipped where no pack is installed. */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Heard } from "@exploroo/core";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { startProcess } from "../platform/index.js";
import { lineReader } from "../platform/lines.js";
import { buildPrograms } from "../runtime/testing/hub-box.js";
import { LocalSpeech } from "./engine.js";
import { FromEar, MOST_BYTES, packSamples, RATE } from "./messages.js";
import { PACKS } from "./pack-list.js";
import { PackStore } from "./packs.js";

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const FOLDER = process.env.EXPLOROO_TEST_PACKS ?? here("../../../../spikes/voice/models/installed");
const [pack] = PACKS;
const WORST = 0.15;

interface Clip {
  id: string;
  said: string;
  words: { text: string; start: number; end: number }[];
}
const clips: Clip[] = JSON.parse(readFileSync(here("./testing/clips.json"), "utf8"));
const soundOf = ({ id }: Clip) => {
  const bytes = readFileSync(here(`./testing/${id}.wav`)).subarray(44);
  return new Int16Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
};
const bare = (text: string) =>
  text
    .toLowerCase()
    .replace(/\ba ?500\b/g, "a five hundred")
    .replace(/[^a-z' ]/g, "")
    .split(/\s+/)
    .filter(Boolean);

/** The fewest words to change, add or leave out. */
function wrongWords(said: string[], heard: string[]): number {
  let row = heard.map((_, index) => index + 1);
  row.unshift(0);
  for (const [index, word] of said.entries()) {
    const next = [index + 1];
    for (const [place, other] of heard.entries()) {
      const swap = (row[place] ?? 0) + (word === other ? 0 : 1);
      next.push(Math.min(swap, (row[place + 1] ?? 0) + 1, (next[place] ?? 0) + 1));
    }
    row = next;
  }
  return row.at(-1) ?? 0;
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe.skipIf(!pack || !existsSync(join(FOLDER, pack.id, "pack.json")))("with a real pack", () => {
  let programs: Awaited<ReturnType<typeof buildPrograms>>;
  let engine: LocalSpeech;
  beforeAll(async () => {
    programs = await buildPrograms();
    const machine = { canListen: true, memory: 64e9 };
    const packs = new PackStore({ folder: FOLDER, packs: PACKS, machine, release: async () => {} });
    engine = new LocalSpeech({ packs, note() {}, program: [join(programs.folder, "speech.js")] });
    // The model is in memory from the start of a session.
    await engine.listen(() => {}).finish();
  }, 60_000);
  afterAll(async () => {
    await engine.rest();
    await programs.remove();
  });

  test("[TLK-3.b] words are on their way while a person still speaks", async () => {
    const clip = clips.find(({ id }) => id === "passenger-british")!;
    const live: Heard[] = [];
    const stream = engine.listen((heard) => live.push(heard));
    const sound = soundOf(clip);
    for (let from = 0; from < sound.length; from += RATE / 10) {
      stream.hear(sound.slice(from, from + RATE / 10));
      await pause(100);
    }
    const heard = await stream.finish();
    expect(live.length).toBeGreaterThan(1);
    expect(wrongWords(bare(clip.said), bare(heard.text))).toBeLessThan(2);
  }, 30_000);

  test("[TLK-3.c] [TLK-4.a] accented remarks are understood, and every word has its place in time", async () => {
    let wrong = 0;
    let all = 0;
    for (const clip of clips) {
      const stream = engine.listen(() => {});
      stream.hear(soundOf(clip));
      const heard = await stream.finish();
      wrong += wrongWords(bare(clip.said), bare(heard.text));
      all += bare(clip.said).length;
      if (heard.words.length !== clip.words.length) continue;
      for (const [index, { start, end }] of clip.words.entries()) {
        const at = (start + end) / 2;
        const far = (word?: { start: number; end: number }) =>
          word ? Math.max(word.start - at, at - word.end, 0) : Number.POSITIVE_INFINITY;
        const nearest = heard.words.reduce(
          (best, word, place) => (far(word) < far(heard.words[best]) ? place : best),
          0,
        );
        expect(Math.abs(nearest - index)).toBeLessThanOrEqual(1);
      }
    }
    expect(all).toBeGreaterThan(70);
    expect(wrong / all).toBeLessThanOrEqual(WORST);
  }, 30_000);

  test("silence gives no words", async () => {
    const stream = engine.listen(() => {});
    stream.hear(new Int16Array(RATE * 2));
    expect(await stream.finish()).toEqual({ text: "", words: [], final: true });
  }, 20_000);

  test.runIf(process.platform === "darwin")(
    "[TLK-3.a] with the network cut by the system, a remark still becomes text",
    async () => {
      const cut = ["-p", "(version 1)(allow default)(deny network*)", process.execPath];
      const command = "/usr/bin/sandbox-exec";
      const probe = await startProcess({ command, args: [...cut, "-e", "fetch('https://example.com')"] });
      expect((await probe.ended).code).toBe(1);
      const folder = join(FOLDER, pack?.id ?? "");
      const args = [...cut, join(programs.folder, "speech.js"), "parakeet", folder];
      const child = await startProcess({ command, args });
      const heard = new Promise<string>((resolve) => {
        const take = (value: unknown) => {
          const message = FromEar.parse(value);
          if (message.type === "heard" && message.final) resolve(message.text);
        };
        child.output.on(
          "data",
          lineReader(() => MOST_BYTES, take),
        );
      });
      const samples = packSamples(soundOf(clips.find(({ id }) => id === "total-american")!));
      const messages = [{ type: "begin" }, { type: "audio", samples }, { type: "end" }];
      for (const message of messages) child.input.write(`${JSON.stringify({ ...message, id: "a" })}\n`);
      expect(await heard).toBe("This total does not match the quote.");
      await child.stop();
    },
    30_000,
  );
});
