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
  /** Why a reply was not said. Never what it says. */
  log(problem: string): void;
}

/** The browser lists the system's joke voices beside the real ones, in the order of the alphabet. */
const JOKES =
  /^(albert|bad news|bahh|bells|boing|bubbles|cellos|fred|good news|jester|junior|kathy|organ|ralph|superstar|trinoids|whisper|wobble|zarvox)\b/i;
/** Real languages, but voices that sound like an old machine. Better than none. */
const MACHINES = /^(eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley)\b/i;

/** A browser that has just started knows no voices for a second, and on a busy computer for much longer. */
const LOOK_AGAIN_MS = 100;
const MOST_LOOKS = 200;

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

  constructor(work: VoiceWork) {
    this.#work = work;
  }

  say(message: SayMessage): Promise<void> {
    return this.#queue(message, this.#work.isMuted);
  }

  /** The first use of a voice takes up to some seconds, so that happens now and without a sound. */
  warm(language: string): Promise<void> {
    return this.#queue({ type: "say", text: "Ready", language }, true);
  }

  /** Also silences what was said before the browser stopped the worker. */
  hush(): void {
    this.#hushes += 1;
    this.#work.tts.stop();
  }

  #queue(message: SayMessage, isMuted: boolean): Promise<void> {
    const hushes = this.#hushes;
    this.#last = this.#last
      .then(() => this.#speak(message, isMuted, hushes))
      .catch(() => this.#work.log("The browser could not speak."));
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

  async #speak({ text, language, voice }: SayMessage, isMuted: boolean, hushes: number): Promise<void> {
    const { tts, log } = this.#work;
    const voiceName = voiceFor(await this.#voices(), language, voice);
    if (hushes !== this.#hushes) return;
    if (!voiceName) {
      log(`No voice on this device speaks ${language}. Replies are shown and not said.`);
      return;
    }
    const onEvent = ({ type }: chrome.tts.TtsEvent) => {
      if (type === "error") log("The voice could not say a reply.");
    };
    await tts.speak(text, { voiceName, enqueue: true, onEvent, ...(isMuted && { volume: 0 }) });
  }
}
