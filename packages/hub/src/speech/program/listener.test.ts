/** Proves live words, long remarks, order and cancelling, with a model that reads words from the sound's level. */
import { expect, test } from "vitest";
import { type FromEar, packSamples, RATE } from "../messages.js";
import { Listener } from "./listener.js";
import type { Decode } from "./recognizer.js";
import type { TimedWord } from "./timing.js";

type HeardMessage = Extract<FromEar, { type: "heard" }>;
const LEVEL = 100;

/** Word `n` is a third of a second at a level of its own, then a short pause. */
function sound(count: number): Int16Array {
  const samples = new Int16Array(count * (RATE / 2));
  for (let word = 0; word < count; word++) {
    samples.fill((word + 1) * LEVEL, word * (RATE / 2), word * (RATE / 2) + RATE / 3);
  }
  return samples;
}

function model(sizes: number[] = []): Decode {
  return async (samples) => {
    sizes.push(samples.length / RATE);
    await Promise.resolve();
    const words: TimedWord[] = [];
    let last = 0;
    // A look every millisecond is enough, and quick.
    for (let index = 0; index < samples.length; index += RATE / 1000) {
      const level = Math.round(((samples[index] ?? 0) * 32_768) / LEVEL);
      if (level !== last && level > 0)
        words.push({ text: `w${level}`, start: index / RATE, end: index / RATE + 0.3 });
      last = level;
    }
    return words;
  };
}

function listening() {
  const said: FromEar[] = [];
  const listener = new Listener((message) => said.push(message));
  const heard = (id: string) =>
    said.filter((message): message is HeardMessage => message.type === "heard" && message.id === id);
  const talk = async (id: string, samples: Int16Array) => {
    for (let from = 0; from < samples.length; from += RATE / 10) {
      const part = packSamples(samples.slice(from, from + RATE / 10));
      await listener.take({ type: "audio", id, samples: part });
    }
  };
  return { listener, said, heard, talk };
}

test("[TLK-3.b] words come while the sound still arrives, with their times since the remark began", async () => {
  const { listener, heard, talk } = listening();
  await listener.start(model());
  await listener.take({ type: "begin", id: "a" });
  await talk("a", sound(6));
  const live = heard("a");
  expect(live.length).toBeGreaterThanOrEqual(6);
  expect(live.every(({ final }) => !final)).toBe(true);
  expect(live[0]?.text).toBe("w1");
  await listener.take({ type: "end", id: "a" });
  const last = heard("a").at(-1);
  expect(last).toMatchObject({ text: "w1 w2 w3 w4 w5 w6", final: true });
  expect(last?.words.map(({ start }) => start)).toEqual([0, 500, 1000, 1500, 2000, 2500]);
});

test("a remark of five minutes keeps every word once and never decodes more than ten seconds", async () => {
  const sizes: number[] = [];
  const { listener, heard, talk } = listening();
  await listener.start(model(sizes));
  await listener.take({ type: "begin", id: "a" });
  await talk("a", sound(300));
  await talk("a", sound(300));
  await listener.take({ type: "end", id: "a" });
  const words = heard("a").at(-1)?.words ?? [];
  const counts = heard("a").map((message) => message.words.length);
  expect(counts, "words never vanish on the way").toEqual([...counts].sort((a, b) => a - b));
  const numbers = Array.from({ length: 300 }, (_, index) => `w${index + 1}`);
  expect(words.map(({ text }) => text)).toEqual([...numbers, ...numbers]);
  for (const [index, { start }] of words.entries()) expect(Math.abs(start - index * 500)).toBeLessThan(3);
  expect(Math.max(...sizes)).toBeLessThanOrEqual(10);
});

test("what was said while the model loaded is heard, also when it was a lot", async () => {
  const { listener, heard, talk } = listening();
  await listener.take({ type: "begin", id: "a" });
  await talk("a", sound(80));
  await listener.take({ type: "end", id: "a" });
  expect(heard("a")).toEqual([]);
  await listener.start(model());
  expect(heard("a").at(-1)).toMatchObject({ final: true });
  expect(heard("a").at(-1)?.words).toHaveLength(80);
});

test("[TLK-1.a] nothing is heard of a remark that was thrown away while the model worked on it", async () => {
  const { listener, heard, talk } = listening();
  let go = () => {};
  const slow: Decode = () =>
    new Promise((resolve) => {
      go = () => resolve([{ text: "gone", start: 0, end: 1 }]);
    });
  await listener.start(slow);
  await listener.take({ type: "begin", id: "a" });
  const working = talk("a", sound(1));
  await listener.take({ type: "cancel", id: "a" });
  go();
  await working;
  expect(heard("a")).toEqual([]);
});

test("[SPD-2.a] a finished remark is answered before the live words of the next one", async () => {
  const { listener, said, talk } = listening();
  await listener.take({ type: "begin", id: "next" });
  await talk("next", sound(2));
  await listener.take({ type: "begin", id: "done" });
  await talk("done", sound(1));
  await listener.take({ type: "end", id: "done" });
  await listener.start(model());
  expect(said[1]).toMatchObject({ id: "done", final: true });
});

test("silence and a press without sound give empty text", async () => {
  const { listener, heard } = listening();
  await listener.start(model());
  for (const [id, length] of [
    ["silent", RATE * 2],
    ["short", 0],
  ] as const) {
    await listener.take({ type: "begin", id });
    await listener.take({ type: "audio", id, samples: packSamples(new Int16Array(length)) });
    await listener.take({ type: "end", id });
    expect(heard(id).at(-1)).toMatchObject({ text: "", words: [], final: true });
  }
});
