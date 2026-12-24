/** Asks the surface for what only it can see, and never waits for an answer longer than a set time. */
import type { EvidenceMessage, FromHub, NeedMessage } from "@exploroo/protocol";
import type { Clock, SurfaceEye } from "../ports.js";
import type { Timers } from "./ports.js";

type Asked = Parameters<SurfaceEye["need"]>[0];

/** A picture of a busy page can take a moment. After this the AI is told that nothing came. */
const ANSWER_WITHIN_MS = 10_000;
const NO_ANSWER = "The app did not answer in time.";

const missing = (reason: string): EvidenceMessage => ({ type: "evidence", kind: "missing", reason });

export class Needs implements SurfaceEye {
  readonly #parts: { send(message: FromHub): void; clock: Clock; timers: Timers };
  readonly #open = new Map<string, { message: NeedMessage; answer(evidence: EvidenceMessage): void }>();

  constructor(parts: { send(message: FromHub): void; clock: Clock; timers: Timers }) {
    this.#parts = parts;
  }

  need(asked: Asked): Promise<EvidenceMessage> {
    const id = this.#parts.clock.id("need");
    return new Promise((resolve) => {
      const cancel = this.#parts.timers.after(ANSWER_WITHIN_MS, () => this.#answer(id, missing(NO_ANSWER)));
      const message = { type: "need", id, ...asked } as NeedMessage;
      const answer = (evidence: EvidenceMessage) => {
        cancel();
        resolve(evidence);
      };
      this.#open.set(id, { message, answer });
      this.#parts.send(message);
    });
  }

  /** Evidence nobody asked for is not taken. */
  take(evidence: EvidenceMessage): boolean {
    return evidence.needId !== undefined && this.#answer(evidence.needId, evidence);
  }

  /** For a surface that has just connected: what the one before it did not answer. */
  replay(): void {
    for (const { message } of this.#open.values()) this.#parts.send(message);
  }

  /** The session ended. Whoever still waits is told so. */
  closeAll(): void {
    for (const id of [...this.#open.keys()]) this.#answer(id, missing("The session ended."));
  }

  #answer(id: string, evidence: EvidenceMessage): boolean {
    const waiting = this.#open.get(id);
    this.#open.delete(id);
    waiting?.answer(evidence);
    return waiting !== undefined;
  }
}
