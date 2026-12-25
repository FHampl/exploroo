/** Keeps the path through the app and what went wrong on it, in memory and under a fixed size. */
import type { Step, Trouble } from "@exploroo/protocol";

const MOST_STEPS = 200;
const MOST_TROUBLE = 50;
const LONGEST_MESSAGE = 2000;

interface Seen {
  trouble: Trouble;
  times: number;
  /** A remark took it along. An error that happens again is new again. */
  isTaken?: boolean;
}

/** Typing in one field, or one route change reported twice. A second click is a fact of its own. */
function repeats(before: Step | undefined, step: Step): boolean {
  if (!before || before.kind !== step.kind || before.place.address !== step.place.address) return false;
  if (step.kind === "navigate") return true;
  return (
    step.kind === "change" &&
    before.target?.role === step.target?.role &&
    before.target?.name === step.target?.name
  );
}

function sameTrouble(trouble: Trouble): string {
  return JSON.stringify([trouble.kind, trouble.message, trouble.address, trouble.status, trouble.method]);
}

/** The count goes into the message, so it survives into the draft without a field of its own. */
function withCount({ trouble, times }: Seen): Trouble {
  if (times === 1) return trouble;
  const count = ` (seen ${times} times)`;
  return { ...trouble, message: trouble.message.slice(0, LONGEST_MESSAGE - count.length) + count };
}

export class JourneyLog {
  #steps: Step[] = [];
  /** Oldest first. A repeated error moves to the end. */
  readonly #trouble = new Map<string, Seen>();

  add(steps: readonly Step[], trouble: readonly Trouble[]): void {
    for (const step of steps) this.#addStep(step);
    for (const one of trouble) this.#addTrouble(one);
  }

  #addStep(step: Step): void {
    if (repeats(this.#steps.at(-1), step)) this.#steps.pop();
    this.#steps.push(step);
    if (this.#steps.length > MOST_STEPS) this.#steps.shift();
  }

  #addTrouble(trouble: Trouble): void {
    const key = sameTrouble(trouble);
    const times = (this.#trouble.get(key)?.times ?? 0) + 1;
    this.#trouble.delete(key);
    this.#trouble.set(key, { trouble, times });
    if (this.#trouble.size <= MOST_TROUBLE) return;
    const [oldest] = this.#trouble.keys();
    if (oldest !== undefined) this.#trouble.delete(oldest);
  }

  /** Steps kept now. */
  get count(): number {
    return this.#steps.length;
  }

  /** A range, oldest first. 0 is the oldest step kept. */
  steps(from: number, count: number): Step[] {
    const start = Math.max(0, from);
    return this.#steps.slice(start, start + Math.max(0, count));
  }

  /** The newest steps, oldest first. */
  last(count: number): Step[] {
    return this.steps(this.#steps.length - Math.max(0, Math.min(count, this.#steps.length)), count);
  }

  /**
   * What went wrong up to this moment and was not taken before, oldest first. It is taken from now on.
   * An error is found by whether it was taken, not by its time: it may arrive after the remark it came before.
   */
  takeTrouble(until: number): Trouble[] {
    const fresh = [...this.#trouble.values()].filter((seen) => !seen.isTaken && seen.trouble.at <= until);
    for (const seen of fresh) seen.isTaken = true;
    return fresh.map(withCount);
  }

  /** The newest trouble, newest first. */
  recentTrouble(count: number): Trouble[] {
    return [...this.#trouble.values()].reverse().slice(0, Math.max(0, count)).map(withCount);
  }
}
