/** Tests how long the state sign may stay away for a picture. */
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Sign } from "./sign.js";

let corner: { hidden: boolean };
let frames: (() => void)[];

beforeEach(() => {
  vi.useFakeTimers();
  frames = [];
  const make = () => ({ hidden: false, append: vi.fn(), replaceChildren: vi.fn() });
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("document", { createElement: make });
  vi.stubGlobal("requestAnimationFrame", (draw: () => void) => frames.push(draw));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function makeSign(): Sign {
  const append = (added: typeof corner) => {
    corner = added;
  };
  return new Sign({ append } as unknown as Element, false);
}

test("[SPD-4.a] a sign nobody shows again returns by itself after five seconds", () => {
  const sign = makeSign();
  void sign.hide();
  vi.advanceTimersByTime(3000);
  // Another picture starts the time again.
  void sign.hide();
  vi.advanceTimersByTime(4999);
  expect(corner.hidden).toBe(true);
  vi.advanceTimersByTime(1);
  expect(corner.hidden).toBe(false);
});

test("[CTX-3.c] it counts as hidden after two frames, or after 100 ms without any", async () => {
  const sign = makeSign();
  const done = vi.fn();
  void sign.hide().then(done);
  frames.shift()?.();
  await vi.advanceTimersByTimeAsync(0);
  expect(done).not.toHaveBeenCalled();
  frames.shift()?.();
  await vi.advanceTimersByTimeAsync(0);
  expect(done).toHaveBeenCalledTimes(1);
  void sign.hide().then(done);
  await vi.advanceTimersByTimeAsync(100);
  expect(done).toHaveBeenCalledTimes(2);
});
