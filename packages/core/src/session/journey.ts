/** Whether capture is on, where it is, and the path with its trouble. Nothing from a site you did not allow gets in. */
import type { FromSurface, Step, Trouble } from "@exploroo/protocol";
import { JourneyLog } from "../context/journey-log.js";
import type { PolicyGate } from "../policy/gate.js";
import { safeStep, safeTrouble } from "./mask-intake.js";

type JourneyMessage = Extract<FromSurface, { type: "journey" }>;

/** How much of the path and the trouble one remark takes along into its draft. */
const PATH_KEPT = 40;
const TROUBLE_KEPT = 20;

export interface Seen {
  path: Step[];
  trouble: Trouble[];
  troubleTotal: number;
}

export class Journey {
  readonly #gate: Pick<PolicyGate, "decide">;
  readonly #own: () => string[];
  #log = new JourneyLog();
  #on = false;
  #origin: string | undefined;
  #startedAt = 0;

  /** `own` gives the person's own strings to hide. */
  constructor(gate: Pick<PolicyGate, "decide">, own: () => string[]) {
    this.#gate = gate;
    this.#own = own;
  }

  get on(): boolean {
    return this.#on;
  }

  get origin(): string | undefined {
    return this.#origin;
  }

  get startedAt(): number {
    return this.#startedAt;
  }

  get log(): JourneyLog {
    return this.#log;
  }

  /** May a session run on this site at all? */
  allows(origin: string): boolean {
    return this.#gate.decide({ kind: "capture", origin, sessionOn: true }).verdict === "allow";
  }

  /** Is this site part of the session that is on (SEC-1.b)? */
  covers(origin: string): boolean {
    return this.#gate.decide({ kind: "capture", origin, sessionOn: this.#on }).verdict === "allow";
  }

  start(origin: string, at: number): void {
    this.#on = true;
    this.#origin = origin;
    this.#startedAt = at;
  }

  /** The same session on another of the allowed sites. */
  moveTo(origin: string): void {
    this.#origin = origin;
  }

  /** Empties the memory of the path. */
  stop(): void {
    this.#on = false;
    this.#origin = undefined;
    this.#log = new JourneyLog();
  }

  /** A message with a step from anywhere else is dropped whole, its errors included. */
  take({ steps, trouble }: JourneyMessage): boolean {
    if (!steps.every((step) => this.covers(step.place.origin))) return false;
    if (!this.#on) return false;
    const own = this.#own();
    this.#log.add(
      steps.map((step) => safeStep(step, own)),
      trouble.map((one) => safeTrouble(one, own)),
    );
    this.#origin = steps.at(-1)?.place.origin ?? this.#origin;
    return true;
  }

  /**
   * What a remark that ended at this moment takes along: the way here, and the errors up to then that no
   * remark has taken yet (CTX-3.a). The surface sends in batches, so an error can arrive after its remark.
   */
  seenUntil(at: number): Seen {
    const all = this.#log.takeTrouble(at);
    return { path: this.#log.last(PATH_KEPT), trouble: all.slice(-TROUBLE_KEPT), troubleTotal: all.length };
  }
}
