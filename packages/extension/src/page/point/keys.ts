/** The keys the layer answers in the page: the talk key, Escape, and the keys that point. Every other key is the app's. */
import type { PageKey } from "../../wire/from-page.js";
import { endsTalkKey, isTalkKey } from "../../wire/talk-key.js";
import { type Way, wayOf } from "./walk.js";

export interface KeyWork {
  tell(key: PageKey): void;
  go(way: Way): void;
  mark(): void;
}

export interface KeyMode {
  pointing: boolean;
  talking: boolean;
  /** Listening left on: Escape is the app's, for there is no one remark to throw away (TLK-7.b). */
  handsFree: boolean;
}

export class Keys {
  readonly #work: KeyWork;
  #isHeld = false;
  /** Keys whose press was ours. Their release is ours too. */
  readonly #taken = new Set<string>();

  constructor(work: KeyWork) {
    this.#work = work;
  }

  /** Returns whether the key was ours, so the app must not see it. */
  down(event: KeyboardEvent, mode: KeyMode): boolean {
    const isOurs = this.#answer(event, mode);
    if (isOurs) this.#taken.add(event.code);
    return isOurs;
  }

  up(event: KeyboardEvent): boolean {
    if (this.#isHeld && endsTalkKey(event)) this.letGo();
    return this.#taken.delete(event.code);
  }

  /** The window lost the focus: the release will never arrive here, so it counts as one. */
  letGo(): void {
    if (!this.#isHeld) return;
    this.#isHeld = false;
    this.#work.tell("talk-up");
  }

  #answer(event: KeyboardEvent, mode: KeyMode): boolean {
    if (isTalkKey(event)) {
      if (!event.repeat && !this.#isHeld) {
        this.#isHeld = true;
        this.#work.tell("talk-down");
      }
      return true;
    }
    if (event.key === "Escape" && (mode.pointing || (mode.talking && !mode.handsFree))) {
      if (!event.repeat) this.#work.tell("escape");
      return true;
    }
    return mode.pointing && this.#point(event);
  }

  #point(event: KeyboardEvent): boolean {
    const way = wayOf(event);
    if (way) this.#work.go(way);
    else if (event.key === "Enter" && !event.repeat) this.#work.mark();
    return way !== undefined || event.key === "Enter";
  }
}
