/** Spoken replies with the browser's real speech, always at volume 0. A call that could be heard is not let through. */
import { expect } from "@playwright/test";
import { type Started, startSession, test } from "./browser.js";

interface Spoken {
  text: string;
  volume: number | undefined;
  events: string[];
}

/** Watches the browser's speech from inside the worker. */
async function listen({ context }: Started): Promise<() => Promise<{ spoken: Spoken[]; stops: number }>> {
  const worker = context.serviceWorkers()[0];
  if (!worker) throw new Error("There is no worker.");
  await worker.evaluate(() => {
    const record = { spoken: [] as Spoken[], stops: 0 };
    Object.assign(globalThis, { record });
    const { speak, stop } = chrome.tts;
    chrome.tts.stop = () => {
      record.stops += 1;
      stop.call(chrome.tts);
    };
    chrome.tts.speak = (async (text: string, options: chrome.tts.TtsOptions = {}) => {
      const one: Spoken = { text, volume: options.volume, events: [] };
      record.spoken.push(one);
      if (options.volume !== 0) return;
      const onEvent = (event: chrome.tts.TtsEvent) => {
        one.events.push(event.type);
        options.onEvent?.(event);
      };
      await (speak as (text: string, options: object) => Promise<void>).call(chrome.tts, text, {
        ...options,
        onEvent,
      });
    }) as typeof chrome.tts.speak;
  });
  return () => worker.evaluate(() => (globalThis as unknown as { record: never }).record);
}

const LONG =
  "This is a long sentence that goes on for a while, so that there is time to be interrupted in it.";
const say = (text: string) => ({ type: "say", text, language: "en-US" }) as const;

test("[TLK-2.a][TLK-2.c] replies are said in order, and talking silences them at once", async ({
  started,
}) => {
  const { hub } = started;
  const heard = await listen(started);
  const panel = await startSession(started);
  await expect.poll(async () => (await heard()).spoken.map(({ text }) => text)).toEqual(["Ready"]);
  hub.say(say("First."));
  hub.say(say(LONG));
  await expect.poll(async () => (await heard()).spoken[1]?.events, { timeout: 15_000 }).toContain("end");
  await expect.poll(async () => (await heard()).spoken[2]?.events, { timeout: 15_000 }).toContain("start");
  const before = (await heard()).stops;
  await panel.getByRole("button", { name: "Start listening" }).hover();
  await panel.mouse.down();
  // The hub is not asked. It has not said hush in this test.
  await expect
    .poll(async () => (await heard()).spoken[2]?.events, { intervals: [20] })
    .toEqual(expect.arrayContaining([expect.stringMatching(/interrupted|cancelled/)]));
  await panel.mouse.up();
  expect((await heard()).stops).toBeGreaterThan(before);
  expect((await heard()).spoken.every(({ volume }) => volume === 0)).toBe(true);
});

test("[TLK-2.c] the hub's hush and the end of the session silence it too", async ({ started }) => {
  const { hub } = started;
  const heard = await listen(started);
  const panel = await startSession(started);
  const ends = expect.arrayContaining([expect.stringMatching(/interrupted|cancelled/)]);
  hub.say(say(LONG));
  await expect.poll(async () => (await heard()).spoken[1]?.events, { timeout: 15_000 }).toContain("start");
  hub.say({ type: "hush" });
  await expect.poll(async () => (await heard()).spoken[1]?.events).toEqual(ends);
  hub.say(say(LONG));
  await expect.poll(async () => (await heard()).spoken[2]?.events, { timeout: 15_000 }).toContain("start");
  await panel.getByRole("button", { name: "Stop" }).click();
  await expect.poll(async () => (await heard()).spoken[2]?.events).toEqual(ends);
  hub.say(say("Too late."));
  await started.app.waitForTimeout(400);
  expect((await heard()).spoken).toHaveLength(3);
});
