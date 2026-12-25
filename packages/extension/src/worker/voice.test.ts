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
  const saying: (string | undefined)[] = [];
  const room = { isLoud: false };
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
    isTalking: () => room.isLoud,
    saying: (text: string | undefined) => void saying.push(text),
    log: (one: string) => void logged.push(one),
  };
  return { voice: new Voice(work), calls, logged, stops: () => stops, saying, room };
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

const ended = (call: { options: chrome.tts.TtsOptions | undefined } | undefined) =>
  call?.options?.onEvent?.({ type: "end" } as chrome.tts.TtsEvent);

test("[TLK-7.c] the microphone is told of each sentence before it sounds, and that it is over only after the last", async () => {
  vi.useFakeTimers();
  try {
    const { voice, calls, saying } = rig(false, 0);
    await voice.warm("en");
    expect(saying).toEqual([]);
    await voice.say(say("One."));
    await voice.say(say("Two."));
    ended(calls[1]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(saying).toEqual(["One.", "Two."]);
    ended(calls[2]);
    expect(saying).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(300);
    expect(saying.at(-1)).toBeUndefined();
  } finally {
    vi.useRealTimers();
  }
});

test("[TLK-7.c] a voice that never ends, or is hushed, gives the microphone back", async () => {
  vi.useFakeTimers();
  try {
    const { voice, saying } = rig(false, 0);
    await voice.say(say("One."));
    await vi.advanceTimersByTimeAsync(6000);
    expect(saying).toEqual(["One.", undefined]);
    await voice.say(say("Two."));
    voice.hush();
    expect(saying.at(-1)).toBeUndefined();
  } finally {
    vi.useRealTimers();
  }
});

test("[TLK-7.c] a reply lets the person finish, but not a room that is never quiet", async () => {
  vi.useFakeTimers();
  try {
    const { voice, calls, room } = rig(false, 0);
    room.isLoud = true;
    void voice.say(say("One."));
    await vi.advanceTimersByTimeAsync(1000);
    expect(calls).toEqual([]);
    room.isLoud = false;
    await vi.advanceTimersByTimeAsync(200);
    expect(calls).toHaveLength(1);
    room.isLoud = true;
    void voice.say(say("Two."));
    await vi.advanceTimersByTimeAsync(3200);
    expect(calls).toHaveLength(2);
  } finally {
    vi.useRealTimers();
  }
});
