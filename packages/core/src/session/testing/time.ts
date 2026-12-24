/** A clock and timers that a test moves by hand, so nothing in the engine waits for real time. */
import type { Clock } from "../../ports.js";
import type { Timers } from "../ports.js";

interface Waiting {
  at: number;
  order: number;
  run(): void;
}

/** Lets every promise that is ready run, and what those start as well. */
export const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export class FakeTime implements Clock, Timers {
  readonly #boot: string;
  #now = 1_800_000_000_000;
  #ids = 0;
  #order = 0;
  #waiting: Waiting[] = [];

  /** `boot` counts the starts of the hub, so an id made after a restart never repeats one from before. */
  constructor(boot = 1) {
    this.#boot = boot > 1 ? `${boot}.` : "";
  }

  now(): number {
    return this.#now;
  }

  id(prefix: string): string {
    this.#ids += 1;
    return `${prefix}-${this.#boot}${this.#ids}`;
  }

  after(ms: number, run: () => void): () => void {
    this.#order += 1;
    const waiting = { at: this.#now + Math.max(0, ms), order: this.#order, run };
    this.#waiting.push(waiting);
    return () => {
      this.#waiting = this.#waiting.filter((one) => one !== waiting);
    };
  }

  /** How many timers wait. A finished engine leaves few behind. */
  get pending(): number {
    return this.#waiting.length;
  }

  /** Moves time on. What is due runs in order, and promises settle in between. */
  async advance(ms: number): Promise<void> {
    const until = this.#now + ms;
    await settle();
    for (;;) {
      const due = this.#waiting
        .filter((one) => one.at <= until)
        .sort((a, b) => a.at - b.at || a.order - b.order);
      const [next] = due;
      if (!next) break;
      this.#waiting = this.#waiting.filter((one) => one !== next);
      this.#now = Math.max(this.#now, next.at);
      next.run();
      await settle();
    }
    this.#now = until;
  }
}
