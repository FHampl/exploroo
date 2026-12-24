/** Remarks go to the AI one at a time, in the order they were made. A slow reply delays a draft, never a remark. */

export interface Job {
  remarkId: string;
  /** What to send when it is not the remark's card: a word from the hub about the remark. */
  note?: string;
}

/** `again` puts the job back in front, for an AI that was switched in the middle of it. */
export type Ran = "done" | "again";

export class PromptQueue {
  readonly #run: (job: Job) => Promise<Ran>;
  readonly #changed: () => void;
  #waiting: Job[] = [];
  #running: Job | undefined;

  constructor(run: (job: Job) => Promise<Ran>, changed: () => void) {
    this.#run = run;
    this.#changed = changed;
  }

  /** How many remarks are being drafted: waiting for the AI, or with it. */
  get size(): number {
    return this.#waiting.length + (this.#running ? 1 : 0);
  }

  isWaiting(remarkId: string): boolean {
    return this.#waiting.some((job) => job.remarkId === remarkId);
  }

  has(remarkId: string): boolean {
    return this.isWaiting(remarkId) || this.#running?.remarkId === remarkId;
  }

  /** A remark that waits already is not added twice. */
  add(job: Job): void {
    if (this.isWaiting(job.remarkId)) return;
    this.#waiting.push(job);
    this.#changed();
    this.#next();
  }

  /** Forgets what waits. What is with the AI has to be stopped by the caller. */
  clear(): void {
    this.#waiting = [];
    this.#changed();
  }

  #next(): void {
    if (this.#running) return;
    const job = this.#waiting.shift();
    if (!job) return;
    this.#running = job;
    this.#run(job)
      .catch((): Ran => "done")
      .then((ran) => {
        this.#running = undefined;
        if (ran === "again") this.#waiting.unshift(job);
        this.#changed();
        this.#next();
      });
  }
}
