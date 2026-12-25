/** The speaking process without its model: what it sends for a sentence, and that a cancelled one goes quiet. */
import { expect, test } from "vitest";
import type { FromEar } from "../messages.js";
import { breaths } from "./breaths.js";
import { Talker } from "./talker.js";

const LONG = "It says one thing on this page, and it says another thing on the page before it, which is odd.";

test("[TLK-2.a] a long sentence starts with a short piece, and nothing of it is lost", () => {
  expect(breaths("Got it.")).toEqual(["Got it."]);
  expect(breaths(LONG)).toEqual([LONG.slice(0, 31), LONG.slice(32)]);
  expect(breaths("One is here. Two is there.")).toEqual(["One is here.", "Two is there."]);
  const endless = "word ".repeat(500).trim();
  const parts = breaths(endless);
  expect(parts.every(({ length }) => length <= 400)).toBe(true);
  expect(parts.join(" ")).toBe(endless);
  expect(breaths("x".repeat(1000)).join("")).toBe("x".repeat(1000));
  expect(breaths("")).toEqual([]);
});

/** Speaks a second and a half for each piece, when it is let. */
function rig() {
  const told: FromEar[] = [];
  const talker = new Talker((message) => told.push(message));
  const spoken: string[] = [];
  const steps: (() => void)[] = [];
  const speak = (sounds: string) => {
    spoken.push(sounds);
    return new Promise<Float32Array>((resolve) =>
      steps.push(() => resolve(new Float32Array(36_000).fill(2))),
    );
  };
  const step = async () => {
    steps.shift()?.();
    await new Promise((resolve) => setTimeout(resolve, 0));
  };
  const ends = () => told.flatMap((one) => (one.type === "sound" && one.end ? [[one.id, one.end]] : []));
  const ready = talker.start({ reader: { soundsOf: (text) => (text === "日本" ? "" : text) }, speak });
  const say = (id: string, text: string) =>
    void talker.take({ type: "speak", id, text, speaker: 3, gain: 2 });
  return { talker, told, spoken, step, ends, say, ready };
}

test("[TLK-2.a] the sound comes in pieces the browser takes, and none is louder than it can be", async () => {
  const { told, say, step, ends, ready } = rig();
  await ready;
  say("a", "Got it.");
  await step();
  const sizes = told.map((one) =>
    one.type === "sound" ? Buffer.from(one.samples, "base64").length / 2 : one.type,
  );
  expect(sizes).toEqual(["ready", 24_000, 12_000, 0]);
  expect(told[1]?.type === "sound" && Buffer.from(told[1].samples, "base64").readInt16LE(0)).toBe(0x7fff);
  say("b", "日本");
  await step();
  expect(ends()).toEqual([
    ["a", "done"],
    ["b", "failed"],
  ]);
});

test("[TLK-2.c] a cancelled sentence sends nothing more, whether it waits or is being made", async () => {
  const { talker, spoken, told, say, step, ends, ready } = rig();
  await ready;
  say("a", LONG);
  say("b", "Two.");
  say("c", "Three.");
  void talker.take({ type: "cancel", id: "b" });
  void talker.take({ type: "cancel", id: "a" });
  await step();
  await step();
  expect(spoken).toEqual([LONG.slice(0, 31), "Three."]);
  expect(told.some((one) => one.type === "sound" && one.id !== "c")).toBe(false);
  expect(ends()).toEqual([["c", "done"]]);
});
