/** Who has the floor: the microphone knows when Exploroo speaks, and Exploroo waits for the person to end (TLK-7.c). */

export interface FloorWork {
  /** Told to the microphone. */
  speaking(on: boolean): void;
  /** What the panels show as being said. */
  show(text: string | undefined): void;
}

/** Longer than the gap between two words. */
const QUIET_AFTER_MS = 700;

export class Floor {
  readonly #work: FloorWork;
  #loudAt = 0;

  constructor(work: FloorWork) {
    this.#work = work;
  }

  /** How loud the person is now. */
  level(level: number): void {
    if (level > 0) this.#loudAt = Date.now();
  }

  isTalking(): boolean {
    return Date.now() - this.#loudAt < QUIET_AFTER_MS;
  }

  saying(text: string | undefined): void {
    this.#work.speaking(text !== undefined);
    this.#work.show(text);
  }
}
