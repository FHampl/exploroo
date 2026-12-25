/** Keeps the pictures and details of remarks until the hub asks for them. In memory only, never on disk. */
import type { Target } from "@exploroo/protocol";
import type { Taken } from "./camera.js";
import { within } from "./pages.js";
import type { Shot } from "./paint.js";
import { type Kept, Shelf, type Store } from "./shelf.js";

export interface Packing {
  /** Small, as text. */
  pack(shot: Shot): Promise<string>;
  unpack(packed: string): Blob;
}

interface Entry {
  order: number;
  isGiven: boolean;
  shots: Shot[];
  /** Why the last try gave no picture. */
  reason?: string;
  details: Map<number, Target>;
  /** Work that still adds to this entry. */
  open: Set<Promise<unknown>>;
}

/** As many as may wait for a hub that is slow or gone. */
const MOST_REMARKS = 100;
/** The newest keep their pictures as they were taken. Those of older ones are packed, or they would fill the memory. */
const MOST_WHOLE = 5;
const MOST_SHOTS = 4;
const WAIT_MS = 6000;

const shows = (shot: Shot, number: number) => shot.marks.some((mark) => mark.number === number);

export class Album {
  readonly #entries = new Map<string, Entry>();
  readonly #shelf: Shelf;
  readonly #packing: Packing;
  readonly #packed = new WeakMap<Shot, Promise<string>>();
  #order = 0;
  /** Ends when what an earlier worker has kept is here again. */
  readonly ready: Promise<void>;

  constructor(store: Store, packing: Packing) {
    this.#shelf = new Shelf(store);
    this.#packing = packing;
    this.ready = this.#load().catch(() => undefined);
  }

  /** Ends when everything so far would survive a stopped worker. */
  written(): Promise<void> {
    return this.#shelf.written();
  }

  /** The hub has a picture of this remark, so it may go first when there is no room. */
  given(key: string): void {
    const entry = this.#entries.get(key);
    if (!entry || entry.isGiven) return;
    entry.isGiven = true;
    this.#keep(entry);
  }

  add(key: string, work: Promise<Taken>): void {
    const entry = this.#entry(key);
    this.#follow(
      entry,
      work.then((taken) => {
        if (taken.ok) entry.shots = [...entry.shots, taken.shot].slice(-MOST_SHOTS);
        else entry.reason = taken.reason;
      }),
    );
  }

  describe(key: string, number: number, work: Promise<Target | undefined>): void {
    const entry = this.#entry(key);
    this.#follow(
      entry,
      work.then((target) => {
        if (target) entry.details.set(number, target);
      }),
    );
  }

  /** The remark gets its real name once it is sent. */
  rename(from: string, to: string): void {
    const entry = this.#entries.get(from);
    if (!entry || from === to) return;
    this.#entries.delete(from);
    this.#entries.set(to, entry);
    this.#shelf.remove([from]);
    this.#keep(entry);
  }

  drop(key: string): void {
    if (this.#entries.delete(key)) this.#shelf.remove([key]);
  }

  clear(): void {
    this.#shelf.remove([...this.#entries.keys()]);
    this.#entries.clear();
  }

  /** Ends when nothing more is on its way for this remark. */
  async settled(key: string): Promise<void> {
    const entry = this.#entries.get(key);
    if (entry) await within(WAIT_MS, Promise.all(entry.open));
  }

  /** Whether one picture has all of these marks on it. */
  showsAll(key: string, numbers: readonly number[]): boolean {
    const shots = this.#entries.get(key)?.shots ?? [];
    return shots.some((shot) => numbers.every((number) => shows(shot, number)));
  }

  /** The newest picture with the most of the wanted marks. */
  best(key: string, numbers: readonly number[]): Shot | undefined {
    const count = (shot: Shot) => numbers.filter((number) => shows(shot, number)).length;
    const shots = [...(this.#entries.get(key)?.shots ?? [])].reverse();
    return shots.sort((a, b) => count(b) - count(a))[0];
  }

  reason(key: string): string | undefined {
    return this.#entries.get(key)?.reason;
  }

  detail(key: string, number: number): Target | undefined {
    return this.#entries.get(key)?.details.get(number);
  }

  #entry(key: string): Entry {
    const known = this.#entries.get(key);
    if (known) return known;
    const entry: Entry = {
      order: ++this.#order,
      isGiven: false,
      shots: [],
      details: new Map(),
      open: new Set(),
    };
    this.#entries.set(key, entry);
    const [oldest] = this.#entries.keys();
    if (this.#entries.size > MOST_REMARKS && oldest !== undefined) this.drop(oldest);
    this.#lighten();
    return entry;
  }

  #follow(entry: Entry, work: Promise<unknown>): void {
    const done: Promise<unknown> = work
      .catch(() => undefined)
      .finally(() => {
        entry.open.delete(done);
        this.#keep(entry);
      });
    entry.open.add(done);
  }

  /** The remark may have another name by the time it is written. */
  #keep(entry: Entry): void {
    const key = [...this.#entries].find(([, one]) => one === entry)?.[0];
    if (key === undefined) return;
    this.#shelf.put(key, async () => {
      if (this.#entries.get(key) !== entry) return undefined;
      const { order, isGiven, reason, details } = entry;
      const shots = await Promise.all(
        entry.shots.map(async (shot) => {
          const { view, marks, masked } = shot;
          return { view, marks, masked, packed: await this.#pack(shot) };
        }),
      );
      return { order, isGiven, reason, shots, details: [...details] };
    });
  }

  #pack(shot: Shot): Promise<string> {
    const known = this.#packed.get(shot);
    if (known) return known;
    const packed = this.#packing.pack(shot);
    this.#packed.set(shot, packed);
    return packed;
  }

  #lighten(): void {
    const old = [...this.#entries.values()].at(-1 - MOST_WHOLE);
    for (const shot of old?.shots ?? []) {
      const work = this.#pack(shot).then((packed) => {
        shot.picture = this.#packing.unpack(packed);
      });
      // Then it stays as it is.
      work.catch(() => undefined);
    }
  }

  async #load(): Promise<void> {
    for (const [key, kept] of await this.#shelf.load()) {
      this.#entries.set(key, this.#entryOf(kept));
      this.#order = Math.max(this.#order, kept.order);
    }
  }

  #entryOf({ order, isGiven, shots, reason, details }: Kept): Entry {
    const whole = shots.map(({ packed, ...rest }) => {
      const shot = { ...rest, picture: this.#packing.unpack(packed) };
      this.#packed.set(shot, Promise.resolve(packed));
      return shot;
    });
    return {
      order,
      isGiven,
      shots: whole,
      ...(reason !== undefined && { reason }),
      details: new Map(details),
      open: new Set(),
    };
  }
}
