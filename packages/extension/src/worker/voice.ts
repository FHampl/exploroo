/** Says replies aloud with a voice that lives on this device, one after the other, and is silent at once when told to. */
import type { FromHub } from "@exploroo/protocol";
import { pause } from "./pages.js";

export type SayMessage = Extract<FromHub, { type: "say" }>;
type Voices = readonly chrome.tts.TtsVoice[];

export interface VoiceWork {
  /** The browser's own speech. */
  tts: Pick<typeof chrome.tts, "getVoices" | "speak" | "stop">;
  /** Speaks without a sound. For tests. */
  isMuted: boolean;
  /** The person is making a sound right now. They are let finish. */
  isTalking(): boolean;
  /** A sentence begins, or the voice is silent again. */
  saying(text: string | undefined): void;
  /** Why a reply was not said, for the person to read. Never what it says. */
  trouble(problem: string): void;
}

/** The browser lists the system's joke voices beside the real ones, in the order of the alphabet. */
const JOKES =
  /^(albert|bad news|bahh|bells|boing|bubbles|cellos|fred|good news|jester|junior|kathy|organ|ralph|superstar|trinoids|whisper|wobble|zarvox)\b/i;
/** Real languages, but voices that sound like an old machine. Better than none. */
const MACHINES = /^(eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley)\b/i;

/** A browser that has just started knows no voices for a second, and on a busy computer for much longer. */
const LOOK_AGAIN_MS = 100;
const MOST_LOOKS = 200;

/** So long a reply waits for a quiet moment. A noisy room has none. */
const MOST_WAIT_MS = 3000;
/** The room still rings for a moment after the last word. */
const TAIL_MS = 300;
/** A voice that never says that it has ended. No real one is this slow. */
const mostMs = (text: string) => 4000 + text.length * 150;

const MUTE =
  "I could not say that aloud: the browser's voice failed. The reply is written here. Restarting the browser usually helps.";

const ENDS = new Set<string>(["end", "interrupted", "cancelled", "error"]);

const primary = (language: string) => language.toLowerCase().split(/[-_]/)[0];

/** Never a voice of a service, because a reply can hold what the app shows. Without `remote: false` it counts as one. */
export function voiceFor(voices: Voices, language: string, wanted?: string): string | undefined {
  const local = voices.filter(({ remote, voiceName }) => remote === false && voiceName);
  if (wanted && local.some(({ voiceName }) => voiceName === wanted)) return wanted;
  const speaks = local.filter(({ lang }) => lang && primary(lang) === primary(language));
  const rank = ({ lang, voiceName = "" }: chrome.tts.TtsVoice) =>
    (JOKES.test(voiceName) ? 4 : 0) +
    (MACHINES.test(voiceName) ? 2 : 0) +
    (lang?.toLowerCase() === language.toLowerCase() ? 0 : 1);
  return speaks.sort((a, b) => rank(a) - rank(b))[0]?.voiceName;
}

export class Voice {
  readonly #work: VoiceWork;
  /** Keeps the sentences in order while the voices are looked up. */
  #last: Promise<void> = Promise.resolve();
  /** Grows with every hush, so that a sentence on its way knows it is no longer wanted. */
  #hushes = 0;
  /** The sentences given to the browser that have not ended, in order. */
  #open: { text: string }[] = [];

  constructor(work: VoiceWork) {
    this.#work = work;
  }

  say(message: SayMessage): Promise<void> {
    return this.#queue(message, false);
  }

  /** The first use of a voice takes up to some seconds, so that happens now and without a sound. */
  warm(language: string): Promise<void> {
    return this.#queue({ type: "say", text: "Ready", language }, true);
  }

  /** Also silences what was said before the browser stopped the worker. */
  hush(): void {
    this.#hushes += 1;
    this.#work.tts.stop();
    this.#open = [];
    this.#work.saying(undefined);
  }

  #queue(message: SayMessage, isWarming: boolean): Promise<void> {
    const hushes = this.#hushes;
    this.#last = this.#last
      .then(() => this.#speak(message, isWarming, hushes))
      .catch(() => this.#work.trouble(MUTE));
    return this.#last;
  }

  async #voices(): Promise<Voices> {
    for (let look = 1; look < MOST_LOOKS; look += 1) {
      const voices = await this.#work.tts.getVoices();
      if (voices.length > 0) return voices;
      await pause(LOOK_AGAIN_MS);
    }
    return [];
  }

  async #speak({ text, language, voice }: SayMessage, isWarming: boolean, hushes: number): Promise<void> {
    const { tts, trouble, isMuted } = this.#work;
    const voiceName = voiceFor(await this.#voices(), language, voice);
    if (hushes !== this.#hushes) return;
    if (!voiceName) {
      trouble(`No voice on this device speaks ${language}. Replies are shown and not said.`);
      return;
    }
    if (!isWarming) await this.#quiet(hushes);
    if (hushes !== this.#hushes) return;
    // Always said, so that the silent first word leaves nothing behind.
    const volume = isWarming || isMuted ? 0 : 1;
    const over = isWarming ? () => {} : this.#begins(text);
    const onEvent = ({ type }: chrome.tts.TtsEvent) => {
      if (type === "error") trouble(MUTE);
      if (ENDS.has(type)) over();
    };
    await tts.speak(text, { voiceName, enqueue: true, onEvent, volume }).catch((error) => {
      over();
      throw error;
    });
  }

  /** Ends when the person makes no sound, or after a while in a room that is never quiet. */
  async #quiet(hushes: number): Promise<void> {
    for (let waited = 0; waited < MOST_WAIT_MS && this.#work.isTalking(); waited += LOOK_AGAIN_MS) {
      if (hushes !== this.#hushes) return;
      await pause(LOOK_AGAIN_MS);
    }
  }

  /** Told before the first sound, so that the microphone knows in time (TLK-7.c). Gives what to call at the end. */
  #begins(text: string): () => void {
    const one = { text };
    this.#open.push(one);
    if (this.#open.length === 1) this.#work.saying(text);
    let timer: ReturnType<typeof setTimeout>;
    const over = () => {
      clearTimeout(timer);
      if (!this.#open.includes(one)) return;
      this.#open = this.#open.filter((open) => open !== one);
      const [next] = this.#open;
      if (next) this.#work.saying(next.text);
      else setTimeout(() => this.#open.length === 0 && this.#work.saying(undefined), TAIL_MS);
    };
    timer = setTimeout(over, mostMs(text));
    return over;
  }
}
