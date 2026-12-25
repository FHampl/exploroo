/** Proves that talking works at any moment, and that a speech process that crashes, hangs or idles harms nothing. */
import { fileURLToPath } from "node:url";
import type { Heard } from "@exploroo/core";
import { afterEach, expect, test, vi } from "vitest";
import { LocalSpeech } from "./engine.js";
import { PACKS } from "./pack-list.js";
import type { Installed } from "./packs.js";

const STAND_IN = [fileURLToPath(new URL("./testing/stand-in-ear.mjs", import.meta.url))];
const [pack] = PACKS;
const notes: unknown[] = [];
let engine: LocalSpeech | undefined;
afterEach(async () => {
  await engine?.rest();
  notes.length = 0;
});

/** Each start of the process behaves as the next word says. The last one stays. */
function speech(...behaviours: string[]): LocalSpeech {
  const installed = async (): Promise<Installed | undefined> => {
    const folder = behaviours.length > 1 ? behaviours.shift() : behaviours[0];
    return pack && folder ? { pack, folder } : undefined;
  };
  engine = new LocalSpeech({
    packs: { installed, isMissing: false },
    note: (event, facts) => notes.push([event, facts]),
    program: STAND_IN,
    idleMs: 150,
  });
  return engine;
}

const piece = (samples = 1600) => new Int16Array(samples);
const samplesOf = ({ text }: Heard) => Number(text.split(" ")[1]);
const processOf = ({ text }: Heard) => Number(text.split(" ")[0]);
const isAlive = (pid: number) => {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
};

test("[TLK-3.b] sound from before the model was loaded is not lost", async () => {
  const live: Heard[] = [];
  const stream = speech("slow").listen((heard) => live.push(heard));
  for (let count = 0; count < 3; count++) stream.hear(piece());
  const heard = await stream.finish();
  expect(samplesOf(heard)).toBe(4800);
  expect(heard).toMatchObject({ final: true, words: [{ start: 0, end: 100 }] });
  expect(live.map(samplesOf)).toEqual([1600, 3200, 4800]);
});

test("[SPD-2.a] two remarks at once keep their own words, and one process serves both", async () => {
  const both = speech("fine");
  const first = both.listen(() => {});
  first.hear(piece(100));
  const last = first.finish();
  const second = both.listen(() => {});
  second.hear(piece(200));
  const [one, two] = await Promise.all([last, second.finish()]);
  expect([samplesOf(one), samplesOf(two)]).toEqual([100, 200]);
  expect(processOf(one)).toBe(processOf(two));
});

test("a crash in the middle is repaired: the next process hears the whole remark again", async () => {
  const stream = speech("crash", "fine").listen(() => {});
  stream.hear(piece(100));
  stream.hear(piece(200));
  expect(samplesOf(await stream.finish())).toBe(300);
  expect(notes).toEqual([["speech.lost", { ready: true, open: 1 }]]);
});

test("an engine that always crashes gives the words heard so far, and the next remark tries again", async () => {
  const broken = speech("crash", "crash", "fine");
  const stream = broken.listen(() => {});
  stream.hear(piece(100));
  expect(samplesOf(await stream.finish())).toBe(100);
  const next = broken.listen(() => {});
  next.hear(piece(50));
  expect(samplesOf(await next.finish())).toBe(50);
});

test("an engine that cannot load at all ends the remark without words instead of waiting", async () => {
  const stream = speech("never-ready").listen(() => {});
  stream.hear(piece());
  expect(await stream.finish()).toEqual({ text: "", words: [], final: true });
});

test("[TLK-1.a] a cancelled remark is silent, and the next one is heard", async () => {
  const live = vi.fn();
  const both = speech("slow");
  const stream = both.listen(live);
  stream.hear(piece());
  stream.cancel();
  stream.hear(piece());
  const next = both.listen(() => {});
  next.hear(piece(70));
  expect(samplesOf(await next.finish())).toBe(70);
  expect(live).not.toHaveBeenCalled();
});

test("an engine that hangs is replaced when the core stops waiting", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    const hung = speech("hang", "fine");
    const live: Heard[] = [];
    const stream = hung.listen((heard) => live.push(heard));
    stream.hear(piece());
    await vi.waitFor(() => expect(live).toHaveLength(1), 3000);
    const pid = live.map(processOf)[0] ?? 0;
    void stream.finish();
    vi.setSystemTime(Date.now() + 60_000);
    stream.cancel();
    await vi.waitFor(() => expect(isAlive(pid)).toBe(false));
    const next = hung.listen(() => {});
    next.hear(piece(30));
    expect(samplesOf(await next.finish())).toBe(30);
  } finally {
    vi.useRealTimers();
  }
});

test("[SPD-3.d] the process ends when nobody has talked for a while, and comes back", async () => {
  const quiet = speech("fine");
  const first = quiet.listen(() => {});
  const pid = processOf(await first.finish());
  expect(isAlive(pid)).toBe(true);
  await vi.waitFor(() => expect(isAlive(pid)).toBe(false), 3000);
  expect(processOf(await quiet.listen(() => {}).finish())).not.toBe(pid);
  expect(notes).toEqual([]);
});

test("a process started ahead serves the first remark, and ends when none comes", async () => {
  const early = speech("fine");
  await early.prepare();
  await early.prepare();
  const pid = processOf(await early.listen(() => {}).finish());
  await vi.waitFor(() => expect(isAlive(pid)).toBe(false), 3000);
  expect(notes).toEqual([]);
});

test("without a pack the remark is refused, at once when that is known", async () => {
  const unknown = new LocalSpeech({
    packs: { installed: async () => undefined, isMissing: false },
    note() {},
  });
  await expect(unknown.listen(() => {}).finish()).rejects.toThrow("no voice pack");
  const known = new LocalSpeech({ packs: { installed: async () => undefined, isMissing: true }, note() {} });
  expect(() => known.listen(() => {})).toThrow("no voice pack");
});
