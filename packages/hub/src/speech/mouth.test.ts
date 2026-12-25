/** The process that speaks: a sentence always ends, also when there is no pack, a crash or a hush. */
import { fileURLToPath } from "node:url";
import { afterEach, expect, test, vi } from "vitest";
import { Mouth, type SoundPiece } from "./mouth.js";
import { SPEAKING } from "./pack-list.js";

const STAND_IN = [fileURLToPath(new URL("./testing/stand-in-ear.mjs", import.meta.url))];
const [pack] = SPEAKING;
let mouth: Mouth | undefined;
afterEach(() => mouth?.rest());

function rig(...behaviours: string[]) {
  const starts: string[] = [];
  mouth = new Mouth({
    installed: async () => {
      const folder = behaviours.shift();
      if (folder) starts.push(folder);
      return pack && folder ? { pack, folder } : undefined;
    },
    note: () => {},
    program: STAND_IN,
    idleMs: 100,
  });
  const told: [string, SoundPiece][] = [];
  const say = (id: string, text: string) =>
    mouth?.say(id, text, { speaker: 3, gain: 1 }, (piece) => told.push([id, piece]));
  return { mouth, told, say, starts };
}
const sound = (text: string) => ({ samples: Buffer.from(text).toString("base64") });
const DONE = { samples: "", end: "done" };
const FAILED = { samples: "", end: "failed" };

test("[TLK-2.a] sentences said while the model loads come in order, from one process that rests when idle", async () => {
  const { told, say, starts } = rig("slow", "fine");
  say("a", "One.");
  say("b", "Two.");
  await vi.waitFor(() => expect(told).toHaveLength(4), 5000);
  expect(told).toEqual([
    ["a", sound("One.")],
    ["a", DONE],
    ["b", sound("Two.")],
    ["b", DONE],
  ]);
  expect(starts).toEqual(["slow"]);
  await new Promise((resolve) => setTimeout(resolve, 400));
  say("c", "Three.");
  await vi.waitFor(() => expect(told).toHaveLength(6), 5000);
  expect(starts).toEqual(["slow", "fine"]);
});

test("[TLK-2.a] without a pack, or after a crash, the sentence is said to have failed, and the next one works", async () => {
  const none = rig();
  none.say("a", "One.");
  await vi.waitFor(() => expect(none.told).toEqual([["a", FAILED]]));
  const { told, say } = rig("crash", "fine");
  say("a", "One.");
  await vi.waitFor(() => expect(told).toEqual([["a", FAILED]]), 5000);
  say("b", "Two.");
  await vi.waitFor(() => expect(told.at(-1)).toEqual(["b", DONE]), 5000);
});

test("[TLK-2.c] after a hush nothing more of a sentence comes", async () => {
  const { mouth: here, told, say } = rig("slow");
  say("a", "One.");
  here.hush();
  say("b", "Two.");
  await vi.waitFor(() => expect(told.at(-1)).toEqual(["b", DONE]), 5000);
  expect(told.some(([id]) => id === "a")).toBe(false);
});
