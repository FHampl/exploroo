/** Writes remarks to their journal and takes them off it, one write after the other, each with a time limit. */
import { inTurn } from "./guard.js";
import type { Shared } from "./shared.js";
import { type Thread, toKept } from "./threads.js";
import { SAYS } from "./words.js";

const NOTE_WITHIN_MS = 5000;
const MOST_LEFT = 1000;

export class RemarkNotes {
  readonly #shared: Shared;
  /** In turn, so a late note never brings back a remark that is drafted. */
  readonly #inTurn = inTurn();
  readonly #unnoted = new Set<string>();
  /** Remarks a draft took over on its way out. They are never written here again (SPD-3.a). */
  readonly #left = new Set<string>();

  constructor(shared: Shared) {
    this.#shared = shared;
  }

  /** Writes the remark where a crash cannot take it (SPD-3.c). Says once when that failed. True when it is written. */
  put(thread: Thread): Promise<boolean> {
    if (thread.stage === "done" || this.#left.has(thread.id)) return Promise.resolve(true);
    const { guard, ports, talk } = this.#shared;
    const put = () => ports.remarks.put(toKept(thread)).then(() => true);
    return this.#inTurn(() => guard.within("remarks.put", NOTE_WITHIN_MS, put, false)).then((isNoted) => {
      if (isNoted || this.#unnoted.has(thread.id)) return isNoted;
      this.#unnoted.add(thread.id);
      talk.exploroo({ id: ports.clock.id("reply"), remarkId: thread.id, text: SAYS.remark.notNoted });
      return false;
    });
  }

  remove(remarkId: string): Promise<void> {
    const { guard, ports } = this.#shared;
    const remove = () => ports.remarks.remove(remarkId);
    return this.#inTurn(() => guard.within("remarks.remove", NOTE_WITHIN_MS, remove, undefined));
  }

  /** A draft with these remarks is on its way out. The draft's own journal holds them from here on. */
  async leave(remarkIds: readonly string[]): Promise<void> {
    for (const id of remarkIds) {
      this.#left.add(id);
      const [oldest] = this.#left;
      if (this.#left.size > MOST_LEFT && oldest !== undefined) this.#left.delete(oldest);
    }
    await Promise.all(remarkIds.map((id) => this.remove(id)));
  }

  /** Resolves when nothing is on its way to the journal any more. */
  idle(): Promise<void> {
    return this.#inTurn(async () => undefined);
  }
}
