/** Collects steps and trouble for a moment and sends them together, in order. */
import type { Step, Trouble } from "@exploroo/protocol";
import { placeNow } from "./where.js";

const WAIT_MS = 120;
/** As many as one message may hold. A page that throws in a loop gets no more than this per message. */
const MOST = 50;

/** How often sending waits for a page that is still loading, because until then it has no title. */
const PATIENCE = 20;

export type NewStep = Pick<Step, "kind" | "target">;

const isPage = ({ kind }: Pick<Step, "kind">) => kind === "open" || kind === "navigate";

/** The title appears a moment after the address, so the newest title is the last page's. Earlier pages keep theirs. */
function withTitle(steps: Step[]): Step[] {
  const last = steps.findLastIndex(isPage);
  const { title } = placeNow();
  return steps.map((step, index) => (index === last ? { ...step, place: { ...step.place, title } } : step));
}

export class Journal {
  readonly #send: (steps: Step[], trouble: Trouble[]) => Promise<void>;
  /** Settled when everything sent so far has arrived. */
  #arrived: Promise<unknown> = Promise.resolve();
  #steps: Step[] = [];
  #trouble: Trouble[] = [];
  #timer = 0;
  #patience = PATIENCE;
  #isClosed = false;

  constructor(send: (steps: Step[], trouble: Trouble[]) => Promise<void>) {
    this.#send = send;
  }

  step(step: NewStep): void {
    if (this.#isClosed) return;
    this.#steps = [...withTitle(this.#steps), { at: Date.now(), place: placeNow(), ...step }];
    // The title of a new page needs the whole wait, also when something before it is about to be sent.
    if (step.kind === "navigate") this.#stopWaiting();
    if (this.#steps.length >= MOST) this.flush();
    else this.#soon();
  }

  trouble(trouble: Omit<Trouble, "at">): void {
    if (this.#isClosed) return;
    const last = this.#trouble.at(-1);
    if (this.#trouble.length >= MOST || last?.message === trouble.message) return;
    this.#trouble.push({ at: Date.now(), ...trouble });
    this.#soon();
  }

  /** Sends what happened until now, and takes nothing any more. */
  close(): void {
    void this.flush();
    this.#isClosed = true;
  }

  /** Sends at once, and resolves when this and everything before it has arrived. */
  async flush(): Promise<void> {
    this.#stopWaiting();
    if (this.#steps.length > 0 || this.#trouble.length > 0) {
      this.#arrived = Promise.all([this.#arrived, this.#send(withTitle(this.#steps), this.#trouble)]);
      this.#steps = [];
      this.#trouble = [];
    }
    await this.#arrived;
  }

  #stopWaiting(): void {
    clearTimeout(this.#timer);
    this.#timer = 0;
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
