/** One remark on the hub's side. It keeps the sound in memory until the words are final, to say it again after a crash. */
import type { Heard, SpeechStream } from "@exploroo/core";
import { packSamples, type ToEar } from "./messages.js";

export interface SpokenParts {
  id: string;
  tell(message: ToEar): void;
  onWords(heard: Heard): void;
  /** Finished, thrown away or given up. `isStuck` when the last words were waited for in vain. */
  onClosed(isStuck: boolean): void;
}

/** The core stops waiting for the last words after a minute. A slow engine that is cancelled earlier still works. */
const STUCK_MS = 55_000;
const NOTHING: Heard = { text: "", words: [], final: true };

export class Spoken implements SpeechStream {
  readonly #parts: SpokenParts;
  #sound: string[] = [];
  #last = NOTHING;
  #endedAt: number | undefined;
  #isClosed = false;
  #wasLost = false;
  readonly #final: Promise<Heard>;
  #settle: (heard: Heard) => void = () => {};
  #refuse: (why: Error) => void = () => {};

  constructor(parts: SpokenParts) {
    this.#parts = parts;
    this.#final = new Promise((resolve, reject) => {
      this.#settle = resolve;
      this.#refuse = reject;
    });
    // It can fail before anyone waits for it.
    this.#final.catch(() => {});
    parts.tell({ type: "begin", id: parts.id });
  }

  hear(samples: Int16Array): void {
    if (this.#isClosed || this.#endedAt !== undefined || samples.length === 0) return;
    const packed = packSamples(samples);
    this.#sound.push(packed);
    this.#parts.tell({ type: "audio", id: this.#parts.id, samples: packed });
  }

  finish(): Promise<Heard> {
    if (!this.#isClosed && this.#endedAt === undefined) {
      this.#endedAt = Date.now();
      this.#parts.tell({ type: "end", id: this.#parts.id });
    }
    return this.#final;
  }

  cancel(): void {
    if (this.#isClosed) return;
    this.#parts.tell({ type: "cancel", id: this.#parts.id });
    const isStuck = this.#endedAt !== undefined && Date.now() - this.#endedAt >= STUCK_MS;
    this.#close({ ...this.#last, final: true }, isStuck);
  }

  heard(heard: Heard): void {
    if (this.#isClosed) return;
    this.#last = heard;
    if (heard.final) this.#close(heard);
    else this.#parts.onWords(heard);
  }

  /** The engine is gone. The first time everything is said again to the next one, the second time it is given up. */
  sayAgain(): void {
    if (this.#wasLost) {
      this.giveUp();
      return;
    }
    this.#wasLost = true;
    const { id, tell } = this.#parts;
    tell({ type: "begin", id });
    for (const samples of this.#sound) tell({ type: "audio", id, samples });
    if (this.#endedAt !== undefined) tell({ type: "end", id });
  }

  /** The words heard so far are better than none. */
  giveUp(): void {
    if (!this.#isClosed) this.#close({ ...this.#last, final: true });
  }

  /** There is no engine at all. */
  fail(why: Error): void {
    this.#refuse(why);
    this.giveUp();
  }

  #close(heard: Heard, isStuck = false): void {
    this.#isClosed = true;
    this.#sound = [];
    this.#settle(heard);
    this.#parts.onClosed(isStuck);
  }
}
