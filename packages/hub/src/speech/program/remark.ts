/** One remark while it is spoken: its sound that may still change the words, and the words heard so far. */
import { RATE } from "../messages.js";
import type { Decode } from "./recognizer.js";
import { quietestPlace, type TimedWord } from "./timing.js";

/** New sound worth another look. Sets how often the live words change. */
const EVERY = 0.4 * RATE;
/** Longer sound is settled piece by piece, so a long remark is as quick as a short one. */
const WINDOW = 10 * RATE;
/** A pause is looked for between these two places. */
const PAUSE_FROM = 3 * RATE;
const PAUSE_TO = 8 * RATE;

export class SpokenRemark {
  #open = new Float32Array(WINDOW * 2);
  /** Samples in `#open`, and the settled ones before it. */
  #length = 0;
  #before = 0;
  /** Samples of `#open` that the present words cover. */
  #covered = 0;
  #settled: TimedWord[] = [];
  #latest: TimedWord[] = [];
  #hasEnded = false;

  add(samples: Float32Array): void {
    const length = this.#length + samples.length;
    if (length > this.#open.length) {
      const larger = new Float32Array(length * 2);
      larger.set(this.#open.subarray(0, this.#length));
      this.#open = larger;
    }
    this.#open.set(samples, this.#length);
    this.#length = length;
  }

  end(): void {
    this.#hasEnded = true;
  }

  get hasEnded(): boolean {
    return this.#hasEnded;
  }

  /** Every sample is in the words, and no more will come. */
  get isDone(): boolean {
    return this.#hasEnded && this.#covered === this.#length;
  }

  /** Between settling a piece and looking at the rest, a word at the cut can be missing or there twice. */
  get isBetween(): boolean {
    return this.#covered === 0 && this.#length > 0;
  }

  get wantsLook(): boolean {
    return this.#length - this.#covered >= (this.#hasEnded ? 1 : EVERY);
  }

  get words(): TimedWord[] {
    return [...this.#settled, ...this.#latest];
  }

  /** Decodes once: settles the oldest piece when there is too much, else looks at all that is open. */
  async look(decode: Decode): Promise<void> {
    if (this.#length > WINDOW) return this.#settle(decode);
    const length = this.#length;
    this.#latest = this.#placed(await decode(this.#open.slice(0, length)));
    this.#covered = length;
  }

  async #settle(decode: Decode): Promise<void> {
    const cut = quietestPlace(this.#open, PAUSE_FROM, PAUSE_TO);
    this.#settled.push(...this.#placed(await decode(this.#open.slice(0, cut))));
    this.#latest = [];
    this.#open.copyWithin(0, cut, this.#length);
    this.#before += cut;
    this.#length -= cut;
    this.#covered = 0;
  }

  #placed(words: TimedWord[]): TimedWord[] {
    const offset = this.#before / RATE;
    return words.map(({ text, start, end }) => ({ text, start: start + offset, end: end + offset }));
  }
}
