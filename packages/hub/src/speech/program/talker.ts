/** Takes the hub's sentences and answers with their sound, one after the other, a second at a time. */
import { type FromEar, packSamples, SPOKEN_RATE, type ToEar } from "../messages.js";
import { breaths } from "./breaths.js";
import type { LoadedVoice } from "./voice.js";

type Sentence = Extract<ToEar, { type: "speak" }>;

/** Above this a sound is pressed together, so that nothing is cut off with a crack. */
const KNEE = 0.8;

function pressed(sample: number): number {
  const size = Math.abs(sample);
  if (size <= KNEE) return sample;
  return Math.sign(sample) * (KNEE + (1 - KNEE) * Math.tanh((size - KNEE) / (1 - KNEE)));
}

const toInt16 = (samples: Float32Array, gain: number) =>
  Int16Array.from(samples, (sample) => Math.round(pressed(sample * gain) * 0x7fff));

export class Talker {
  readonly #say: (message: FromEar) => void;
  readonly #waiting: Sentence[] = [];
  /** The one being made, until it is cancelled. */
  #current: string | undefined;
  #voice: LoadedVoice | undefined;
  #isBusy = false;

  constructor(say: (message: FromEar) => void) {
    this.#say = say;
  }

  /** What was asked for while the model was loading has waited for this. */
  async start(voice: LoadedVoice): Promise<void> {
    this.#voice = voice;
    this.#say({ type: "ready" });
    await this.#work();
  }

  async take(message: ToEar): Promise<void> {
    if (message.type === "speak") this.#waiting.push(message);
    if (message.type === "cancel") this.#cancel(message.id);
    await this.#work();
  }

  #cancel(id: string): void {
    if (this.#current === id) this.#current = undefined;
    const at = this.#waiting.findIndex((one) => one.id === id);
    if (at >= 0) this.#waiting.splice(at, 1);
  }

  async #work(): Promise<void> {
    if (this.#isBusy || !this.#voice) return;
    this.#isBusy = true;
    for (let next = this.#waiting.shift(); next; next = this.#waiting.shift()) {
      this.#current = next.id;
      await this.#speak(next, this.#voice);
    }
    this.#isBusy = false;
  }

  async #speak({ id, text, speaker, gain }: Sentence, voice: LoadedVoice): Promise<void> {
    const parts = breaths(voice.reader.soundsOf(text));
    for (const part of parts) {
      const samples = toInt16(await voice.speak(part, speaker), gain);
      if (this.#current !== id) return;
      for (let at = 0; at < samples.length; at += SPOKEN_RATE)
        this.#say({ type: "sound", id, samples: packSamples(samples.subarray(at, at + SPOKEN_RATE)) });
    }
    // Nothing in it could be read, such as a text in another script.
    this.#say({ type: "sound", id, samples: "", end: parts.length > 0 ? "done" : "failed" });
  }
}
