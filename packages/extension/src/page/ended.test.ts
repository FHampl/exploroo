/** Tests that a part of the layer does nothing more once its session has ended, whatever still arrives. */
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Motion } from "./draw/motion.js";
import { Journal } from "./path/journal.js";

const listen = vi.fn();
const observe = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("origin", "https://shop.test");
  vi.stubGlobal("location", { href: "https://shop.test/orders" });
  vi.stubGlobal("document", { title: "Orders", readyState: "complete", hidden: false });
  vi.stubGlobal("addEventListener", listen);
  vi.stubGlobal("removeEventListener", vi.fn());
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  vi.stubGlobal(
    "MutationObserver",
    class {
      observe = observe;
      disconnect = vi.fn();
    },
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

test("[SEC-1.a] a mark numbered after the end does not make the layer watch the page again", () => {
  const work = { follow: vi.fn(() => false), settled: vi.fn(), look: vi.fn() };
  const motion = new Motion(work);
  motion.start();
  motion.stop();
  motion.watch(true);
  vi.advanceTimersByTime(5000);
  expect(listen).not.toHaveBeenCalled();
  expect(observe).not.toHaveBeenCalled();
  expect(work.look).not.toHaveBeenCalled();
});

test("[SEC-1.a] what happened before the end is sent, a step that comes later is not", () => {
  const send = vi.fn(async () => undefined);
  const journal = new Journal(send);
  journal.step({ kind: "open" });
  journal.close();
  expect(send).toHaveBeenCalledTimes(1);
  journal.step({ kind: "submit" });
  journal.trouble({ kind: "console", message: "late" });
  vi.advanceTimersByTime(5000);
  expect(send).toHaveBeenCalledTimes(1);
});
