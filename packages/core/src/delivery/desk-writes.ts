/** Writes drafts to their journal, the writes of one draft in the order they were asked for. */
import type { Journal, JournalEntry } from "./desk-ports.js";

export class DraftWrites {
  readonly #journal: Journal;
  /** The last disk write of each draft, so an older state never lands on top of a newer one. */
  readonly #last = new Map<string, Promise<void>>();

  constructor(journal: Journal) {
    this.#journal = journal;
  }

  /** True when the disk has the entry as it is at the moment of the write. A draft that left needs none. */
  save(id: string, entry: JournalEntry | undefined): Promise<boolean> {
    if (!entry) return Promise.resolve(true);
    return this.#write(id, () => this.#journal.put({ ...entry })).then(
      () => true,
      () => false,
    );
  }

  forget(id: string): Promise<void> {
    return this.#write(id, () => this.#journal.remove(id));
  }

  /** Resolves when nothing is on its way to the disk any more. */
  async idle(): Promise<void> {
    await Promise.allSettled([...this.#last.values()]);
  }

  #write(id: string, write: () => Promise<void>): Promise<void> {
    const last = this.#last.get(id) ?? Promise.resolve();
    const next = last.catch(() => undefined).then(write);
    this.#last.set(id, next);
    return next;
  }
}
