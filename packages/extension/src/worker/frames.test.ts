/** Which frames are waited for while a page is measured. One that can never answer costs no time. */
import { afterEach, expect, test, vi } from "vitest";
import type { Measurement } from "../wire/from-page.js";
import { Frames } from "./frames.js";

const view = { width: 100, height: 100, scale: 1 };
const area = (key: string) => ({
  key,
  box: { x: 10, y: 10, width: 20, height: 20 },
  inner: { x: 10, y: 10, scale: 1 },
});
const measured = (origin: string, keys: string[] = []): Measurement => ({
  origin,
  view,
  secrets: [],
  marks: [],
  frames: keys.map(area),
});

afterEach(() => void vi.useRealTimers());

/** A page with frames. `own` is what each covered one is called, by its number. */
function rig(origins: Record<number, string>, keys: string[], own: Record<number, string> = {}) {
  vi.useFakeTimers();
  const frames = new Frames(() => ["http://a.test"]);
  const executeScript = async ({ target }: { target: { allFrames?: boolean } }) =>
    target.allFrames
      ? Object.entries(origins).map(([frameId, result]) => ({ frameId: Number(frameId), result }))
      : [{ frameId: 0, result: { inner: { x: 0, y: 0, scale: 1 }, scroll: { x: 0, y: 7 } } }];
  const sendMessage = async (_tab: number, _message: object, { frameId }: { frameId: number }) => {
    if (frameId !== 0) return measured("http://a.test");
    for (const [id, key] of Object.entries(own))
      setTimeout(() => frames.keys.note(key, { tabId: 1, frameId: Number(id), from: "http://a.test" }), 20);
    return measured("http://a.test", keys);
  };
  Object.assign(globalThis, { chrome: { scripting: { executeScript }, tabs: { sendMessage } } });
  return frames;
}

/** The answer, when it is there within this time. */
async function within(ms: number, frames: Frames) {
  const look = frames.look(1);
  let found: Awaited<typeof look>;
  void look.then((one) => {
    found = one;
  });
  await vi.advanceTimersByTimeAsync(ms);
  return found;
}

test("[SPD-1.a][SEC-5.b] a frame of a foreign site is closed at once", async () => {
  const look = await within(5, rig({ 0: "http://a.test", 3: "http://ads.test" }, ["x"]));
  expect(look).toMatchObject({ frames: [{ frameId: 0 }], scroll: { x: 0, y: 7 } });
  expect(look?.closed).toHaveLength(1);
});

test("[SPD-1.a][SEC-5.b] beside a foreign frame only our own is waited for", async () => {
  const frames = rig({ 0: "http://a.test", 3: "http://ads.test", 4: "http://a.test" }, ["x", "y"], {
    4: "y",
  });
  const look = await within(30, frames);
  expect(look?.frames.map(({ frameId }) => frameId)).toEqual([0, 4]);
  expect(look?.closed).toHaveLength(1);
});

test("[SEC-5.b] a covered frame that stays silent is closed after its time", async () => {
  const frames = rig({ 0: "http://a.test", 4: "http://a.test" }, ["y"]);
  expect(await within(250, frames)).toBeUndefined();
  expect((await within(320, frames))?.closed).toHaveLength(1);
});
