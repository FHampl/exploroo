/** Takes a spoken order to the one panel the person looks at. A page that plays sound could have said it (SEC-7.b). */
import type { Decision, OrderMessage } from "@exploroo/protocol";

export interface OrderWork {
  tabs: Pick<typeof chrome.tabs, "query">;
  /** False when no panel is open beside the session. */
  show(order: OrderMessage): boolean;
  send(decision: Decision): void;
}

/** From the first word of an order to its arrival here. A sound that ended before is no doubt. */
const LATELY_MS = 8000;

export class SpokenOrders {
  readonly #work: OrderWork;
  #endedAt = 0;

  constructor(work: OrderWork) {
    this.#work = work;
  }

  /** A tab has become silent. */
  silent(): void {
    this.#endedAt = Date.now();
  }

  async take(order: OrderMessage): Promise<void> {
    const isMove = order.order === "next" || order.order === "previous";
    if (!isMove && (await this.#hasSound())) this.#pass("page-sound");
    else if (!this.#work.show(order)) this.#pass("not-shown");
  }

  /** Any tab, because they all come out of the same speaker. */
  async #hasSound(): Promise<boolean> {
    if (Date.now() - this.#endedAt < LATELY_MS) return true;
    const loud = await this.#work.tabs.query({ audible: true }).catch(() => []);
    return loud.some(({ mutedInfo }) => !mutedInfo?.muted);
  }

  #pass(why: Extract<Decision, { action: "pass" }>["why"]): void {
    this.#work.send({ type: "decision", action: "pass", why });
  }
}
