/** Notices what the pointer rests on while the person talks, so that "this" works without a click. */

/** Shorter than this the pointer is only passing by. */
const REST_MS = 150;

export class Rests {
  readonly #report: (element: Element, at: number) => void;
  #isTalking = false;
  #element: Element | null = null;
  #since = 0;
  #timer = 0;

  constructor(report: (element: Element, at: number) => void) {
    this.#report = report;
  }

  /** What the pointer is on when the remark begins counts at once. */
  talk(isTalking: boolean): void {
    if (isTalking === this.#isTalking) return;
    this.#isTalking = isTalking;
    clearTimeout(this.#timer);
    if (!isTalking) return;
    this.#since = Date.now();
    if (this.#element) this.#report(this.#element, this.#since);
  }

  see(element: Element | null): void {
    if (element === this.#element) return;
    this.#element = element;
    this.#since = Date.now();
    clearTimeout(this.#timer);
    if (!this.#isTalking || !element) return;
    this.#timer = window.setTimeout(() => this.#report(element, this.#since), REST_MS);
  }
}
