/** Notices when the page moves. Runs frame by frame while something does, and stands still otherwise. */

const POLL_MS = 500;
/** Frames to go on after an event, and after something was seen to move. */
const AFTER_EVENT = 4;
const AFTER_MOVE = 6;
const MOVES = ["scroll", "resize", "transitionrun", "transitionend", "animationstart", "load"];

export interface MotionWork {
  /** Puts everything in its place. Returns whether something had moved. */
  follow(): boolean;
  /** Nothing moves any more. */
  settled(): void;
  /** Twice a second, for what no event reports: a canvas, late fonts, a popover opened in a shadow root. */
  look(): void;
}

export class Motion {
  readonly #work: MotionWork;
  readonly #observer = new MutationObserver(() => this.nudge());
  #isWatching = false;
  #isStopped = false;
  #frame = 0;
  #left = 0;
  #timer = 0;

  constructor(work: MotionWork) {
    this.#work = work;
  }

  start(): void {
    this.#timer = window.setInterval(() => {
      if (!document.hidden) this.#work.look();
    }, POLL_MS);
  }

  stop(): void {
    clearInterval(this.#timer);
    this.watch(false);
    this.#isStopped = true;
  }

  /** On only while something is drawn that could move with the page. */
  watch(isNeeded: boolean): void {
    // The number of a mark may still arrive after the end.
    if (this.#isStopped || isNeeded === this.#isWatching) return;
    this.#isWatching = isNeeded;
    for (const type of MOVES) {
      if (isNeeded) addEventListener(type, this.nudge, { capture: true, passive: true });
      else removeEventListener(type, this.nudge, { capture: true });
    }
    if (isNeeded) {
      this.#observer.observe(document, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
      });
      return;
    }
    this.#observer.disconnect();
    cancelAnimationFrame(this.#frame);
    this.#frame = 0;
  }

  readonly nudge = (): void => {
    if (!this.#isWatching) return;
    this.#left = Math.max(this.#left, AFTER_EVENT);
    this.#frame ||= requestAnimationFrame(this.#step);
  };

  readonly #step = (): void => {
    this.#frame = 0;
    this.#left = this.#work.follow() ? AFTER_MOVE : this.#left - 1;
    if (this.#left > 0) this.#frame = requestAnimationFrame(this.#step);
    else this.#work.settled();
  };
}
