/** Spoken replies with a stand-in for the browser's speech. */
import { expect, test, vi } from "vitest";
import { Voice, voiceFor } from "./voice.js";

const local = (voiceName: string, lang: string) => ({ voiceName, lang, remote: false });
const VOICES = [
  local("Albert", "en-US"),
  local("Eddy (English (US))", "en-US"),
  local("Daniel", "en-GB"),
  local("Samantha", "en-US"),
  local("Zuzana", "cs-CZ"),
  { voiceName: "Cloud", lang: "de-DE", remote: true },
  { voiceName: "Unclear", lang: "fr-FR" },
];

function rig(isMuted = false, emptyLooks = 2) {
  const calls: { text: string; options: chrome.tts.TtsOptions | undefined }[] = [];
  const logged: string[] = [];
  let stops = 0;
  let looks = 0;
  const tts = {
    getVoices: async () => {
      looks += 1;
      return looks > emptyLooks ? VOICES : [];
    },
    speak: async (text: string, options?: chrome.tts.TtsOptions) => void calls.push({ text, options }),
    stop: () => {
      stops += 1;
    },
  };
  const work = {
    tts: tts as unknown as typeof chrome.tts,
    isMuted,
    log: (one: string) => void logged.push(one),
  };
  return { voice: new Voice(work), calls, logged, stops: () => stops };
}
const say = (text: string, language = "en") => ({ type: "say", text, language }) as const;

test("[TLK-2.a] a voice is chosen by language, and the named one when it is here", () => {
  expect(voiceFor(VOICES, "en-US")).toBe("Samantha");
  expect(voiceFor(VOICES, "en-GB")).toBe("Daniel");
  expect(voiceFor(VOICES, "cs")).toBe("Zuzana");
  expect(voiceFor(VOICES, "en", "Daniel")).toBe("Daniel");
  expect(voiceFor(VOICES, "en-US", "Nobody")).toBe("Samantha");
});

test("[SEC-3.a] a voice that is not on the device is never used, not even when it is named", async () => {
  expect(voiceFor(VOICES, "de", "Cloud")).toBeUndefined();
  expect(voiceFor(VOICES, "fr")).toBeUndefined();
  const { voice, calls, logged } = rig();
  await voice.say(say("Geheim", "de"));
  expect(calls).toEqual([]);
  expect(logged).toEqual(["No voice on this device speaks de. Replies are shown and not said."]);
});

test("[TLK-2.a] sentences are said in order, each after the one before", async () => {
  const { voice, calls } = rig();
  void voice.say(say("One."));
  await voice.say(say("Two."));
  expect(calls.map(({ text }) => text)).toEqual(["One.", "Two."]);
  expect(calls.every(({ options }) => options?.enqueue && options.volume === undefined)).toBe(true);
});

test("[TLK-2.a] a reply is still said when a busy browser knows its voices only after ten seconds", async () => {
  vi.useFakeTimers();
  try {
    const { voice, calls } = rig(false, 100);
    const said = voice.say(say("Late."));
    await vi.advanceTimersByTimeAsync(11_000);
    await said;
    expect(calls.map(({ text }) => text)).toEqual(["Late."]);
  } finally {
    vi.useRealTimers();
  }
});

test("[TLK-2.c] a hush stops the voice at once and forgets what waits", async () => {
  const { voice, calls, stops } = rig();
  const waiting = voice.say(say("Never heard."));
  voice.hush();
  expect(stops()).toBe(1);
  await waiting;
  expect(calls).toEqual([]);
  await voice.say(say("Heard."));
  expect(calls.map(({ text }) => text)).toEqual(["Heard."]);
});

test("[TLK-2.a] warming up makes no sound, and neither does a muted build", async () => {
  const { voice, calls } = rig();
  await voice.warm("en");
  const muted = rig(true);
  await muted.voice.say(say("Quiet."));
  expect([calls[0]?.options?.volume, muted.calls[0]?.options?.volume]).toEqual([0, 0]);
});
