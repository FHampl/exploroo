/** Keeps the pictures and details of the last few remarks until the hub asks for them. In memory only. */
import type { Target } from "@exploroo/protocol";
import type { Taken } from "./camera.js";
import { within } from "./pages.js";
import type { Shot } from "./paint.js";

interface Entry {
  shots: Shot[];
  /** Why the last try gave no picture. */
  reason?: string;
  details: Map<number, Target>;
  /** Work that still adds to this entry. */
  open: Set<Promise<unknown>>;
}

const MOST_REMARKS = 5;
const MOST_SHOTS = 4;
const WAIT_MS = 6000;

const shows = (shot: Shot, number: number) => shot.marks.some((mark) => mark.number === number);

export class Album {
  readonly #entries = new Map<string, Entry>();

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
  }

  drop(key: string): void {
    this.#entries.delete(key);
  }

  clear(): void {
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
    const entry: Entry = { shots: [], details: new Map(), open: new Set() };
    this.#entries.set(key, entry);
    const [oldest] = this.#entries.keys();
    if (this.#entries.size > MOST_REMARKS && oldest !== undefined) this.#entries.delete(oldest);
    return entry;
  }

  #follow(entry: Entry, work: Promise<unknown>): void {
    const done: Promise<unknown> = work.catch(() => undefined).finally(() => entry.open.delete(done));
    entry.open.add(done);
  }
}
