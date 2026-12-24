/** Collects steps and trouble for a moment and sends them together, in order. */
import type { Step, Trouble } from "@exploroo/protocol";
import { placeNow } from "./where.js";

const WAIT_MS = 120;
/** As many as one message may hold. A page that throws in a loop gets no more than this per message. */
const MOST = 50;

/** How often sending waits for a page that is still loading, because until then it has no title. */
const PATIENCE = 20;

export type NewStep = Pick<Step, "kind" | "target">;

/** The title appears a moment after the address. While the address is the same, the newest title is the right one. */
function withTitle(step: Step): Step {
  const place = placeNow();
  const isPage = step.kind === "open" || step.kind === "navigate";
  return isPage && step.place.address === place.address ? { ...step, place } : step;
}

export class Journal {
  readonly #send: (steps: Step[], trouble: Trouble[]) => void;
  #steps: Step[] = [];
  #trouble: Trouble[] = [];
  #timer = 0;
  #patience = PATIENCE;

  constructor(send: (steps: Step[], trouble: Trouble[]) => void) {
    this.#send = send;
  }

  step(step: NewStep): void {
    this.#steps = [...this.#steps.map(withTitle), { at: Date.now(), place: placeNow(), ...step }];
    if (this.#steps.length >= MOST) this.flush();
    else this.#soon();
  }

  trouble(trouble: Omit<Trouble, "at">): void {
    const last = this.#trouble.at(-1);
    if (this.#trouble.length >= MOST || last?.message === trouble.message) return;
    this.#trouble.push({ at: Date.now(), ...trouble });
    this.#soon();
  }

  flush(): void {
    clearTimeout(this.#timer);
    this.#timer = 0;
    if (this.#steps.length === 0 && this.#trouble.length === 0) return;
    this.#send(this.#steps.map(withTitle), this.#trouble);
    this.#steps = [];
    this.#trouble = [];
  }

  #soon(): void {
    this.#timer ||= window.setTimeout(this.#due, WAIT_MS);
  }

  readonly #due = (): void => {
    this.#timer = 0;
    this.#patience -= 1;
    if (document.readyState === "loading" && this.#patience > 0) this.#soon();
    else this.flush();
  };
}
