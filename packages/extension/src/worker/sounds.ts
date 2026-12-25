/** Holds the sound the hub makes of a sentence until its turn has come. */
import type { FromHub } from "@exploroo/protocol";
import { within } from "./pages.js";

export type SoundMessage = Extract<FromHub, { type: "sound" }>;
type Play = (samples: string, isLast: boolean) => void;

interface Coming {
  pieces: SoundMessage[];
  /** Whether there is anything to hear. */
  began: Promise<boolean>;
  begin(isSound: boolean): void;
  play?: Play;
}

function passOn({ samples, end }: SoundMessage, play: Play): void {
  play(samples, end !== undefined);
}

export class Sounds {
  readonly #coming = new Map<string, Coming>();

  /** From now on the pieces of this sentence are kept. Others are dropped, because nobody wants them any more. */
  expect(id: string): void {
    let begin = (_isSound: boolean) => {};
    const began = new Promise<boolean>((resolve) => {
      begin = resolve;
    });
    this.#coming.set(id, { pieces: [], began, begin });
  }

  take(message: SoundMessage): void {
    const coming = this.#coming.get(message.id);
    if (!coming) return;
    if (message.samples !== "") coming.begin(true);
    else if (message.end) coming.begin(false);
    if (coming.play) passOn(message, coming.play);
    else coming.pieces.push(message);
    if (message.end && coming.play) this.#coming.delete(message.id);
  }

  /** Whether the first sound came in time. If not, the sentence is given up here. */
  async hasBegun(id: string, ms: number): Promise<boolean> {
    const isHere = (await within(ms, this.#coming.get(id)?.began ?? Promise.resolve(false))) === true;
    if (!isHere) this.#coming.delete(id);
    return isHere;
  }

  /** Its turn has come: what is here goes on now, and the rest as it arrives. */
  release(id: string, play: Play): void {
    const coming = this.#coming.get(id);
    if (!coming) return;
    for (const piece of coming.pieces) passOn(piece, play);
    if (coming.pieces.at(-1)?.end) this.#coming.delete(id);
    coming.pieces = [];
    coming.play = play;
  }

  forget(): void {
    for (const { begin } of this.#coming.values()) begin(false);
    this.#coming.clear();
  }
}
