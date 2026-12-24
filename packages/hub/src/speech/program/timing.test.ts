/** Proves the times of words from tokens, and the estimate for a model that gives none. */
import { expect, test } from "vitest";
import { RATE } from "../messages.js";
import { quietestPlace, spreadWords, wordsOfTokens } from "./timing.js";

test("[TLK-4.a] tokens become words with a start and an end that never overlap", () => {
  const tokens = [" Th", "is", " to", "tal", "."];
  const words = wordsOfTokens(tokens, [0.1, 0.2, 0.3, 0.5, 0.7], [0.1, 0.4, 0.1, 0.1, 0]);
  expect(words.map(({ text }) => text)).toEqual(["This", "total."]);
  expect(words[0]).toMatchObject({ start: 0.1, end: 0.3 });
  expect(words[1]?.end).toBeCloseTo(0.86);
});

test("[TLK-4.a] without token times the words lie where the sound is, not in the pause", () => {
  const samples = new Float32Array(RATE * 4);
  samples.fill(0.5, RATE, RATE * 1.5);
  samples.fill(0.5, RATE * 3, RATE * 3.5);
  const [first, second] = spreadWords("this that", samples);
  expect(first?.start).toBeCloseTo(1, 1);
  expect(second?.start).toBeCloseTo(3, 1);
  expect(spreadWords("word", new Float32Array(RATE))).toHaveLength(1);
});

test("a long remark is cut in a pause", () => {
  const samples = new Float32Array(RATE * 10).fill(0.5);
  samples.fill(0, RATE * 5, RATE * 5.4);
  const cut = quietestPlace(samples, RATE * 3, RATE * 8) / RATE;
  expect(cut).toBeGreaterThan(5);
  expect(cut).toBeLessThan(5.4);
});
