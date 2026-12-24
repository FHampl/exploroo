/** Tells the surface the one state it shows. True at every moment, and quiet while only the step count moves. */
import type { FromHub, Overview, StateMessage, StateName } from "@exploroo/protocol";
import type { Timers } from "./ports.js";

export interface StateFacts {
  isOn: boolean;
  isListening: boolean;
  steps: number;
  /** Remarks waiting for the AI or with it. */
  drafting: number;
  /** Drafts that wait for the person. */
  waiting: number;
  asks: number;
  overview: Overview;
}

/** Steps arrive with every click. Their count alone is sent at most this often. */
const STEPS_EVERY_MS = 500;

function nameOf(facts: StateFacts): StateName {
  if (!facts.isOn) return "off";
  if (facts.isListening) return "listening";
  if (facts.drafting > 0) return "thinking";
  return facts.waiting > 0 || facts.asks > 0 ? "waiting" : "on";
}

const withoutSteps = (message: StateMessage) => JSON.stringify({ ...message, steps: 0 });

export class StateTeller {
  readonly #send: (message: FromHub) => void;
  readonly #timers: Timers;
  readonly #facts: () => StateFacts;
  #sent: StateMessage | undefined;
  #cancelLater: (() => void) | undefined;

  constructor(send: (message: FromHub) => void, timers: Timers, facts: () => StateFacts) {
    this.#send = send;
    this.#timers = timers;
    this.#facts = facts;
  }

  /** Sends the state when it differs from what the surface knows. */
  publish(): void {
    const message = this.#message();
    const sent = this.#sent;
    if (sent && withoutSteps(sent) === withoutSteps(message)) {
      if (sent.steps !== message.steps) this.#later();
      return;
    }
    this.#now(message);
  }

  /** For a surface that has just connected, or that waits for an answer to a click. */
  resend(): void {
    this.#now(this.#message());
  }

  #message(): StateMessage {
    const facts = this.#facts();
    const { steps, drafting, waiting, overview } = facts;
    return { type: "state", version: 1, state: nameOf(facts), steps, drafting, waiting, overview };
  }

  #now(message: StateMessage): void {
    this.#cancelLater?.();
    this.#cancelLater = undefined;
    this.#sent = message;
    this.#send(message);
  }

  #later(): void {
    this.#cancelLater ??= this.#timers.after(STEPS_EVERY_MS, () => {
      this.#cancelLater = undefined;
      this.#now(this.#message());
    });
  }
}
