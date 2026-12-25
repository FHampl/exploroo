/** Plays the sentences of the natural voice, one after the other and without gaps, and is silent at once when told to. */
import type { ToMic } from "./mic-line.js";
import { fromBase64 } from "./samples.js";

declare const IS_MUTED: boolean;

/** What the hub sends. */
const RATE = 24_000;
/** Between two sentences, as a person breathes. */
const PAUSE_SECONDS = 0.12;
/** The first piece starts a moment later, so that its beginning is not cut. */
const SOON_SECONDS = 0.02;

type Piece = Extract<ToMic, { type: "play" }>;

export class Player {
  readonly #onPlayed: (key: string) => void;
  #context: AudioContext | undefined;
  #out: GainNode | undefined;
  #playing = new Set<AudioBufferSourceNode>();
  /** When everything given so far has been played. */
  #until = 0;
  /** Changes with every silence, so that nothing of before it is told. */
  #silences = 0;

  constructor(onPlayed: (key: string) => void) {
    this.#onPlayed = onPlayed;
  }

  play({ key, samples, isLast }: Piece): void {
    const context = this.#room();
    const sound = fromBase64(samples);
    if (sound.length > 0) this.#append(context, sound);
    if (!isLast) return;
    const silences = this.#silences;
    const left = Math.max(0, this.#until - context.currentTime);
    this.#until += PAUSE_SECONDS;
    setTimeout(() => {
      if (silences === this.#silences) this.#onPlayed(key);
    }, left * 1000);
  }

  silence(): void {
    this.#silences += 1;
    for (const node of this.#playing) node.stop();
    this.#playing.clear();
    this.#until = 0;
  }

  #append(context: AudioContext, sound: Float32Array<ArrayBuffer>): void {
    const buffer = context.createBuffer(1, sound.length, RATE);
    buffer.copyToChannel(sound, 0);
    const node = new AudioBufferSourceNode(context, { buffer });
    node.connect(this.#out ?? context.destination);
    node.onended = () => this.#playing.delete(node);
    this.#playing.add(node);
    const at = Math.max(this.#until, context.currentTime + SOON_SECONDS);
    node.start(at);
    this.#until = at + buffer.duration;
  }

  /** Of its own, because the one with the microphone rests between remarks. */
  #room(): AudioContext {
    if (!this.#context) {
      this.#context = new AudioContext({ sampleRate: RATE });
      // Tests run the whole way and make no sound.
      this.#out = new GainNode(this.#context, { gain: IS_MUTED ? 0 : 1 });
      this.#out.connect(this.#context.destination);
    }
    if (this.#context.state !== "running") void this.#context.resume();
    return this.#context;
  }
}
