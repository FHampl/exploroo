/** Takes everything but the person's own marks out of the way while a picture is taken. */

/** Whoever asked for it may be gone. The person must see that a session is on. */
const LONGEST_MS = 5000;
/** A page in the background draws no frames. */
const LONGEST_PAINT_MS = 100;

/** The first frame draws what has changed, and when the second begins, it is on the screen. */
function painted(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, LONGEST_PAINT_MS);
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
}

/** Everything goes on behind it, so what is new meanwhile is seen when it opens. */
export class Curtain {
  readonly #stage: Element;
  #timer = 0;

  constructor(stage: Element) {
    this.#stage = stage;
  }

  close(): Promise<void> {
    clearTimeout(this.#timer);
    this.#timer = window.setTimeout(this.open, LONGEST_MS);
    this.#stage.classList.add("marks-only");
    return painted();
  }

  readonly open = (): void => {
    clearTimeout(this.#timer);
    this.#stage.classList.remove("marks-only");
  };
}
