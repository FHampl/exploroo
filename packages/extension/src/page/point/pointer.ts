/** Follows the pointer: moves to look at, a press to mark, a drag to draw around something. */
import type { Point } from "../draw/pen.js";

/** Shorter than this a drag is a click made by a hand that shakes. */
const DRAG = 8;

export interface PointerWork {
  move(x: number, y: number): void;
  pick(x: number, y: number): void;
  /** The line so far, then the finished one. */
  draw(line: Point[]): void;
  drawn(line: Point[]): void;
}

export class Pointer {
  /** Where the pointer is, or nothing while it is in another frame or outside. */
  at: { x: number; y: number } | undefined;
  readonly #work: PointerWork;
  #down: Point | undefined;
  #line: Point[] | undefined;

  constructor(work: PointerWork) {
    this.#work = work;
  }

  moved({ clientX: x, clientY: y }: PointerEvent): void {
    if (this.#down && this.#drag([x, y])) return;
    // The browser repeats the last move after a scroll. The pointer has not moved then.
    if (this.at?.x === x && this.at.y === y) return;
    this.at = { x, y };
    this.#work.move(x, y);
  }

  pressed({ button, clientX, clientY }: PointerEvent): void {
    if (button === 0) this.#down = [clientX, clientY];
  }

  released({ clientX: x, clientY: y }: PointerEvent): void {
    if (!this.#down) return;
    const line = this.#line;
    this.letGo();
    if (line) this.#work.drawn(line);
    else this.#work.pick(x, y);
  }

  letGo(): void {
    this.#down = undefined;
    this.#line = undefined;
  }

  #drag(to: Point): boolean {
    const from = this.#down;
    if (!from) return false;
    if (!this.#line && Math.hypot(to[0] - from[0], to[1] - from[1]) > DRAG) this.#line = [from];
    this.#line?.push(to);
    if (this.#line) this.#work.draw(this.#line);
    return this.#line !== undefined;
  }
}
