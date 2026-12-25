/** The natural voice: the hub's sound is played by the hidden document, ends on time, and stops for the person. */
import { expect, type Page } from "@playwright/test";
import { type Started, startSession, test } from "./browser.js";
import { SOUND } from "./sound.js";

const args = [
  "--use-fake-device-for-media-stream",
  "--use-fake-ui-for-media-stream",
  `--use-file-for-fake-audio-capture=${SOUND}`,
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

/** A second of a tone, as the hub sends it. */
const SECOND = Buffer.from(
  Int16Array.from({ length: 24_000 }, (_, at) => Math.sin(at / 20) * 8000).buffer,
).toString("base64");

let count = 0;
function speak({ hub }: Started, text: string, seconds: number, end: "done" | "failed" = "done") {
  const id = `sound-${++count}`;
  hub.say({ type: "reply", id, from: "exploroo", text, final: true });
  hub.say({ type: "say", text, language: "en-US", soundId: id });
  for (let second = 0; second < seconds; second++) hub.say({ type: "sound", id, samples: SECOND });
  hub.say({ type: "sound", id, samples: "", end });
}

/** What the browser itself was asked to say. */
async function browserSays({ context }: Started) {
  const [worker] = context.serviceWorkers();
  if (!worker) throw new Error("There is no worker.");
  await worker.evaluate(() => {
    const texts: string[] = [];
    Object.assign(globalThis, { texts });
    const speak = chrome.tts.speak.bind(chrome.tts) as (text: string, options: object) => Promise<void>;
    chrome.tts.speak = ((text: string, options: chrome.tts.TtsOptions = {}) => {
      if (options.volume !== 0) throw new Error("A test must not be heard.");
      texts.push(text);
      return speak(text, options);
    }) as typeof chrome.tts.speak;
  });
  return () => worker.evaluate(() => (globalThis as unknown as { texts: string[] }).texts);
}

const saying = (panel: Page) => panel.locator(".saying");

test("[TLK-2.a] the hub's sound plays in order and to its end, and the browser speaks only where there is none", async ({
  started,
}) => {
  const texts = await browserSays(started);
  const panel = await startSession(started);
  const from = Date.now();
  speak(started, "The first one.", 2);
  speak(started, "The second one.", 1);
  await expect(saying(panel)).toContainText("The first one.");
  await expect(saying(panel)).toContainText("The second one.");
  expect(Date.now() - from).toBeGreaterThan(1900);
  await expect(saying(panel)).toHaveCount(0);
  expect(Date.now() - from).toBeGreaterThan(2900);
  expect(Date.now() - from).toBeLessThan(6000);
  expect(await texts()).not.toContain("The first one.");
  speak(started, "Not in this script.", 0, "failed");
  await expect.poll(texts, { timeout: 15_000 }).toContain("Not in this script.");
});

test("[TLK-7.c] [TLK-2.c] it does not stop itself, a person who talks over it does, and so does the hub", async ({
  started,
}) => {
  const { hub } = started;
  const panel = await startSession(started);
  await started.inOffscreen(ROOM);
  await panel.getByRole("button", { name: "Start listening" }).click();
  await hub.wait((m) => m.type === "remark" && m.phase === "audio" && m.sequence > 5);
  // It comes back from the speaker, and is heard out.
  const from = Date.now();
  speak(started, "This is what I see.", 3);
  await expect(saying(panel)).toBeVisible();
  await started.inOffscreen("room(0.12)");
  await expect(saying(panel)).toHaveCount(0, { timeout: 10_000 });
  expect(Date.now() - from).toBeGreaterThan(2900);
  await started.inOffscreen("room(0)");
  // The person is louder than that.
  speak(started, "This one is far too long.", 20);
  await expect(saying(panel)).toBeVisible();
  await started.inOffscreen("room(0.12)");
  await started.app.waitForTimeout(600);
  await expect(saying(panel)).toBeVisible();
  await started.inOffscreen("room(0.6)");
  await expect(saying(panel)).toHaveCount(0, { timeout: 2000 });
  await started.inOffscreen("room(0)");
  await started.app.waitForTimeout(1000);
  speak(started, "And so is this one.", 20);
  await expect(saying(panel)).toBeVisible();
  hub.say({ type: "hush" });
  await expect(saying(panel)).toHaveCount(0, { timeout: 1000 });
});
