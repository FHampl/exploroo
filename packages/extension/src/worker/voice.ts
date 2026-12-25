/** Says replies aloud, with the natural voice from the hub or a voice of the browser, and is silent at once when told to. */
import type { FromHub } from "@exploroo/protocol";
import { voiceFor } from "./browser-voices.js";
import type { Microphone } from "./microphone.js";
import { pause } from "./pages.js";
import { type SoundMessage, Sounds } from "./sounds.js";

export type SayMessage = Extract<FromHub, { type: "say" }>;
type Voices = readonly chrome.tts.TtsVoice[];

export interface VoiceWork {
  /** The browser's own speech. */
  tts: Pick<typeof chrome.tts, "getVoices" | "speak" | "stop">;
  /** Plays the natural voice. `warm` fails where that is not possible. */
  player(): Pick<Microphone, "warm" | "play" | "silence">;
  /** Speaks without a sound. For tests. */
  isMuted: boolean;
  /** The person is making a sound right now. They are let finish. */
  isTalking(): boolean;
  /** A sentence begins, or the voice is silent again. */
  saying(text: string | undefined): void;
  /** Why a reply was not said, for the person to read. Never what it says. */
  trouble(problem: string): void;
}

/** A browser that has just started knows no voices for a second, and on a busy computer for much longer. */
const LOOK_AGAIN_MS = 100;
const MOST_LOOKS = 200;

/** So long the hub has for the first sound. A computer that needs more is better off with the browser's voice. */
const FIRST_WITHIN_MS = 4000;
/** So long a reply waits for a quiet moment. A noisy room has none. */
const MOST_WAIT_MS = 3000;
/** The room still rings for a moment after the last word. */
const TAIL_MS = 300;
/** A voice that never says that it has ended. No real one is this slow. */
const mostMs = (text: string) => 4000 + text.length * 150;

const MUTE =
  "I could not say that aloud: the browser's voice failed. The reply is written here. Restarting the browser usually helps.";

const ENDS = new Set<string>(["end", "interrupted", "cancelled", "error"]);

interface Sentence {
  text: string;
  isNatural: boolean;
}

export class Voice {
  readonly #work: VoiceWork;
  /** Keeps the sentences in order while the voices are looked up. */
  #last: Promise<void> = Promise.resolve();
  /** Grows with every hush, so that a sentence on its way knows it is no longer wanted. */
  #hushes = 0;
  /** The sentences on their way to the ear that have not ended, in order. */
  #open: Sentence[] = [];
  readonly #sounds = new Sounds();
  /** What to call when a sentence of the natural voice has been heard. */
  readonly #natural = new Map<string, () => void>();

  constructor(work: VoiceWork) {
    this.#work = work;
  }

  say(message: SayMessage): Promise<void> {
    if (message.soundId) this.#sounds.expect(message.soundId);
    return this.#queue(message, false);
  }

  /** A piece of the natural voice, made by the hub. */
  sound(message: SoundMessage): void {
    this.#sounds.take(message);
  }

  /** A sentence of the natural voice has been heard to its end. */
  played(id: string): void {
    this.#natural.get(id)?.();
    this.#natural.delete(id);
  }

  /** The first use of a voice takes up to some seconds, so that happens now and without a sound. */
  warm(language: string): Promise<void> {
    return this.#queue({ type: "say", text: "Ready", language }, true);
  }

  /** Also silences what was said before the browser stopped the worker. */
  hush(): void {
    this.#hushes += 1;
    this.#work.tts.stop();
    this.#work.player().silence();
    this.#sounds.forget();
    this.#natural.clear();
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

  async #speak(message: SayMessage, isWarming: boolean, hushes: number): Promise<void> {
    if (message.soundId && (await this.#speakNaturally(message.soundId, message.text, hushes))) return;
    if (hushes === this.#hushes) await this.#speakWithBrowser(message, isWarming, hushes);
  }

  /** `false` when there is nothing to hear, so that the browser says it. */
  async #speakNaturally(id: string, text: string, hushes: number): Promise<boolean> {
    const player = this.#work.player();
    const isReady = player.warm().then(
      () => true,
      () => false,
    );
    if (!(await this.#sounds.hasBegun(id, FIRST_WITHIN_MS)) || !(await isReady)) return false;
    await this.#turn(true, hushes);
    if (hushes !== this.#hushes) return true;
    this.#natural.set(id, this.#begins(text, true));
    this.#sounds.release(id, (samples, isLast) => player.play(id, samples, isLast));
    return true;
  }

  async #speakWithBrowser(
    { text, language, voice }: SayMessage,
    isWarming: boolean,
    hushes: number,
  ): Promise<void> {
    const { tts, trouble, isMuted } = this.#work;
    const voiceName = voiceFor(await this.#voices(), language, voice);
    if (hushes !== this.#hushes) return;
    if (!voiceName) {
      trouble(`No voice on this device speaks ${language}. Replies are shown and not said.`);
      return;
    }
    if (!isWarming) await this.#turn(false, hushes);
    if (hushes !== this.#hushes) return;
    // Always said, so that the silent first word leaves nothing behind.
    const volume = isWarming || isMuted ? 0 : 1;
    const over = isWarming ? () => {} : this.#begins(text, false);
    const onEvent = ({ type }: chrome.tts.TtsEvent) => {
      if (type === "error") trouble(MUTE);
      if (ENDS.has(type)) over();
    };
    await tts.speak(text, { voiceName, enqueue: true, onEvent, volume }).catch((error) => {
      over();
      throw error;
    });
  }

  /** Each of the two voices keeps its own order. Between them a sentence waits for the other's end. */
  async #turn(isNatural: boolean, hushes: number): Promise<void> {
    while (this.#open.some((one) => one.isNatural !== isNatural)) await pause(LOOK_AGAIN_MS);
    await this.#quiet(hushes);
  }

  /** Ends when the person makes no sound, or after a while in a room that is never quiet. */
  async #quiet(hushes: number): Promise<void> {
    for (let waited = 0; waited < MOST_WAIT_MS && this.#work.isTalking(); waited += LOOK_AGAIN_MS) {
      if (hushes !== this.#hushes) return;
      await pause(LOOK_AGAIN_MS);
    }
  }

  /** Told before the first sound, so that the microphone knows in time (TLK-7.c). Gives what to call at the end. */
  #begins(text: string, isNatural: boolean): () => void {
    const one = { text, isNatural };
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
