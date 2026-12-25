/** While the microphone stays on, says where one remark ends and the next begins: at a pause (TLK-7.a). */
import type { Live, Phase } from "./live-remark.js";
import type { Shared } from "./shared.js";
import { orderIn } from "./spoken-order.js";

/** So long without a new word ends a remark. A breath is shorter. */
const PAUSE_MS = 2000;
/** An order is complete as soon as it is said, and should feel obeyed. */
const ORDER_PAUSE_MS = 1000;
/** Without any word a remark is begun anew, so it stays about the page on which words are said. */
const EMPTY_MS = 15_000;

export class Pauses {
  readonly #shared: Shared;

  constructor(shared: Shared) {
    this.#shared = shared;
  }

  /** The microphone stays on from now. */
  listen(live: Live, message: Phase<"listen">): void {
    live.recorder.take(message);
    if (live.listening || !live.stream) return;
    live.listening = { said: "", stopPause: () => undefined };
    this.#after(live, EMPTY_MS);
  }

  /** The words so far. The same words again are silence. True when these are the first. */
  heard(live: Live, text: string): boolean {
    const { listening } = live;
    const said = text.trim();
    if (!listening || said === "" || said === listening.said) return false;
    const isFirst = listening.said === "";
    listening.said = said;
    this.#after(live, orderIn(said) ? ORDER_PAUSE_MS : PAUSE_MS);
    return isFirst;
  }

  /** The person has gone to another page. A remark without a word starts over there. */
  moved(live: Live): void {
    if (live.listening?.said === "") this.#cut(live);
  }

  stop(live: Live): void {
    live.listening?.stopPause();
  }

  #after(live: Live, ms: number): void {
    this.stop(live);
    if (live.listening) live.listening.stopPause = this.#shared.ports.timers.after(ms, () => this.#cut(live));
  }

  /** Asked again until the surface ends the remark, in case one asking is lost. */
  #cut(live: Live): void {
    this.#shared.send({ type: "cut", remarkId: live.begin.id });
    this.#after(live, EMPTY_MS);
  }
}
