/** Tests how long the sign and the outline may stay away for a picture. */
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Curtain } from "./curtain.js";

let classes: Set<string>;
let frames: (() => void)[];

beforeEach(() => {
  vi.useFakeTimers();
  frames = [];
  classes = new Set();
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("requestAnimationFrame", (draw: () => void) => frames.push(draw));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function makeCurtain(): Curtain {
  const classList = {
    add: (name: string) => classes.add(name),
    remove: (name: string) => classes.delete(name),
  };
  return new Curtain({ classList } as unknown as Element);
}

test("[SPD-4.a] what nobody shows again returns by itself after five seconds", () => {
  const curtain = makeCurtain();
  void curtain.close();
  vi.advanceTimersByTime(3000);
  // Another picture starts the time again.
  void curtain.close();
  vi.advanceTimersByTime(4999);
  expect(classes.size).toBe(1);
  vi.advanceTimersByTime(1);
  expect(classes.size).toBe(0);
});

test("[CTX-3.c] it counts as hidden after two frames, or after 100 ms without any", async () => {
  const curtain = makeCurtain();
  const done = vi.fn();
  void curtain.close().then(done);
  frames.shift()?.();
  await vi.advanceTimersByTimeAsync(0);
  expect(done).not.toHaveBeenCalled();
  frames.shift()?.();
  await vi.advanceTimersByTimeAsync(0);
  expect(done).toHaveBeenCalledTimes(1);
  void curtain.close().then(done);
  await vi.advanceTimersByTimeAsync(100);
  expect(done).toHaveBeenCalledTimes(2);
});
