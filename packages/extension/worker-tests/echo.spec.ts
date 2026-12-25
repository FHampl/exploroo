/** Listening with the speaker beside the microphone: Exploroo hears itself, and still speaks to the end (TLK-7.c). */
import { expect } from "@playwright/test";
import { type Started, startSession, test } from "./browser.js";
import { SOUND } from "./sound.js";

const args = [
  "--use-fake-device-for-media-stream",
  "--use-fake-ui-for-media-stream",
  `--use-file-for-fake-audio-capture=${SOUND}`,
  "--autoplay-policy=no-user-gesture-required",
];
test.use({ options: { build: "test", args, headless: true, hasHub: true } });

/** Takes the place of the microphone. What the room holds is set by `room`. */
const ROOM = `(() => {
  const context = new AudioContext();
  const tone = new OscillatorNode(context, { frequency: 220 });
  const level = new GainNode(context, { gain: 0 });
  const heard = new MediaStreamAudioDestinationNode(context);
  tone.connect(level).connect(heard);
  tone.start();
  navigator.mediaDevices.getUserMedia = async () => heard.stream;
  self.room = (gain) => level.gain.setValueAtTime(gain, context.currentTime);
})()`;

/** What the browser's speech has told of each sentence. The silent first one is left out. */
async function follow({ context }: Started) {
  const [worker] = context.serviceWorkers();
  if (!worker) throw new Error("There is no worker.");
  await worker.evaluate(() => {
    const events: Record<string, string[]> = {};
    Object.assign(globalThis, { events });
    const speak = chrome.tts.speak.bind(chrome.tts) as (text: string, options: object) => Promise<void>;
    chrome.tts.speak = ((text: string, options: chrome.tts.TtsOptions = {}) => {
      if (options.volume !== 0) throw new Error("A test must not be heard.");
      const mine: string[] = [];
      events[text] = mine;
      const onEvent = (event: chrome.tts.TtsEvent) => {
        if (event.type !== "word") mine.push(event.type);
        options.onEvent?.(event);
      };
      return speak(text, { ...options, onEvent });
    }) as typeof chrome.tts.speak;
  });
  return (text: string) =>
    worker.evaluate(
      (key) => (globalThis as unknown as { events: Record<string, string[]> }).events[key],
      text,
    );
}

const FIRST = "They differ by the delivery fee, which the quote does not mention anywhere on this page.";
const SECOND = "I have drafted it as a bug, with the page, the numbers and a picture of what you see.";

test("[TLK-7.c] its own voice from the speaker does not stop it, a person who talks over it does", async ({
  started,
}) => {
  const { hub, app } = started;
  const eventsOf = await follow(started);
  const panel = await startSession(started);
  await expect.poll(() => eventsOf("Ready")).toContain("end");
  await started.inOffscreen(ROOM);
  await panel.getByRole("button", { name: "Start listening" }).click();
  await hub.wait((m) => m.type === "remark" && m.phase === "audio" && m.sequence > 5);
  const speak = async (text: string) => {
    await started.inOffscreen("room(0)");
    hub.say({ type: "say", text, language: "en-US" });
    await expect.poll(() => eventsOf(text), { timeout: 15_000 }).toContain("start");
    // The first sound is later than the browser says.
    await app.waitForTimeout(900);
    await started.inOffscreen("room(0.12)");
  };
  await speak(FIRST);
  await expect.poll(() => eventsOf(FIRST), { timeout: 15_000 }).toEqual(["start", "end"]);
  await speak(SECOND);
  await app.waitForTimeout(600);
  expect(await eventsOf(SECOND)).toEqual(["start"]);
  await started.inOffscreen("room(0.6)");
  await expect
    .poll(() => eventsOf(SECOND))
    .toEqual(["start", expect.stringMatching(/interrupted|cancelled/)]);
});
