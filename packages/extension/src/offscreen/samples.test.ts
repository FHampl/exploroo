/** Sound as numbers. */
import { expect, test } from "vitest";
import { isHeard, RATE, silence, toBase64, toInt16 } from "./samples.js";

test("[TLK-1.a] samples become signed 16-bit, low byte first, and loud ones are cut off", () => {
  expect([...toInt16(Float32Array.of(0, 1, -1, 2, -2))]).toEqual([0, 32767, -32768, 32767, -32768]);
  expect([...atob(toBase64(Int16Array.of(1, -2)))].map((one) => one.charCodeAt(0))).toEqual([1, 0, 254, 255]);
});

test("[TLK-4.a] the time before the first sound is filled with exactly as much silence", () => {
  const total = silence(250).reduce((sum, piece) => sum + piece.length, 0);
  expect(total).toBe(RATE / 4);
  expect(silence(-5)).toEqual([]);
});

test("[TLK-1.a] a silent room is not heard, a voice is", () => {
  expect(isHeard(new Float32Array(1600).fill(0.001))).toBe(false);
  expect(isHeard(new Float32Array(1600).fill(0.1))).toBe(true);
});
