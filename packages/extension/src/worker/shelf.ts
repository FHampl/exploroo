/** Keeps the album in the browser's memory for the session, so that a stopped worker finds its pictures again. */
import type { Target } from "@exploroo/protocol";
import type { Shot } from "./paint.js";

/** What a remark has kept, with pictures as text, because the browser's store takes nothing else. */
export interface Kept {
  /** Grows with every remark, to know the oldest one. */
  order: number;
  /** The hub has a picture of this remark already. */
  isGiven: boolean;
  shots: (Omit<Shot, "picture"> & { packed: string })[];
  reason?: string | undefined;
  details: [number, Target][];
}

/** `chrome.storage.session`: never on disk, and gone with the browser. */
export interface Store {
  get(key: null): Promise<object>;
  set(values: object): Promise<void>;
  remove(keys: string | string[]): Promise<void>;
}

const PREFIX = "album:";
/** The browser gives 10 MB for everything the worker keeps. */
const MOST = 8_000_000;

interface Held {
  size: number;
  order: number;
  isGiven: boolean;
}

export class Shelf {
  readonly #store: Store;
  readonly #held = new Map<string, Held>();
  /** One write after the other, or an old state could overwrite a newer one. */
  #last: Promise<void> = Promise.resolve();

  constructor(store: Store) {
    this.#store = store;
  }

  async load(): Promise<[string, Kept][]> {
    const found = Object.entries(await this.#store.get(null)).filter(([name]) => name.startsWith(PREFIX));
    const kept = found.map(([name, value]): [string, Kept] => [name.slice(PREFIX.length), value]);
    for (const [key, one] of kept) this.#note(key, one);
    return kept.sort(([, a], [, b]) => a.order - b.order);
  }

  /** `read` gives what is true when its turn comes, or nothing when the remark is gone by then. */
  put(key: string, read: () => Promise<Kept | undefined>): void {
    this.#inTurn(async () => {
      const kept = await read();
      if (!kept) return;
      this.#note(key, kept);
      await this.#makeRoom(key);
      if (this.#held.has(key)) await this.#store.set({ [PREFIX + key]: kept });
    });
  }

  remove(keys: string[]): void {
    this.#inTurn(async () => {
      for (const key of keys) this.#held.delete(key);
      await this.#store.remove(keys.map((key) => PREFIX + key));
    });
  }

  written(): Promise<void> {
    return this.#last;
  }

  #note(key: string, kept: Kept): void {
    const { order, isGiven } = kept;
    this.#held.set(key, { size: JSON.stringify(kept).length, order, isGiven });
  }

  /** First what the hub has, then the oldest. The one that is written now goes only when nothing else is left. */
  async #makeRoom(writing: string): Promise<void> {
    const rank = ([key, { order, isGiven }]: [string, Held]) =>
      (key === writing ? 2e12 : 0) + (isGiven ? 0 : 1e12) + order;
    const going: string[] = [];
    let size = [...this.#held.values()].reduce((sum, one) => sum + one.size, 0);
    for (const [key, one] of [...this.#held].sort((a, b) => rank(a) - rank(b))) {
      if (size <= MOST) break;
      size -= one.size;
      going.push(key);
      this.#held.delete(key);
    }
    if (going.length > 0) await this.#store.remove(going.map((key) => PREFIX + key));
  }

  /** What cannot be written is still in the worker's own memory. */
  #inTurn(work: () => Promise<void>): void {
    this.#last = this.#last.then(work).catch(() => undefined);
  }
}
