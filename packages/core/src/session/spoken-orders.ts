/** Carries a spoken order to the panel, which alone knows what the person was looking at, and says how it went. */
import type { Decision, Draft } from "@exploroo/protocol";
import type { DeliveryDesk } from "../delivery/desk.js";
import type { Result } from "../ports.js";
import { isOpen } from "./drafts.js";
import { echoId } from "./live-remark.js";
import type { Shared } from "./shared.js";
import type { Voice } from "./speak.js";
import type { Order } from "./spoken-order.js";
import { SAYS } from "./words.js";

type Choice = Extract<Decision, { action: "pass" }>;

/** A panel answers at once. Without one nothing is approved. */
const OBEYED_WITHIN_MS = 2500;

export class SpokenOrders {
  readonly #shared: Shared;
  readonly #voice: Voice;
  readonly #desk: DeliveryDesk;
  #remarkId: string | undefined;
  #stopWaiting: () => void = () => undefined;

  constructor(shared: Shared, voice: Voice, desk: DeliveryDesk) {
    this.#shared = shared;
    this.#voice = voice;
    this.#desk = desk;
  }

  /** The hub never approves by itself: the panel answers with a decision for the exact text that was open (SEC-4). */
  take(order: Order, remarkId: string): void {
    this.#stopWaiting();
    this.#remarkId = remarkId;
    const open = this.#desk.drafts.filter(isOpen).length;
    const isMove = order === "next" || order === "previous";
    if (open === 0 || (isMove && open === 1)) {
      this.#answer(open === 0 ? SAYS.order.nothing : SAYS.order.onlyOne);
      return;
    }
    this.#shared.send({ type: "order", order, saidId: echoId(remarkId) });
    if (isMove) return;
    const late = () => this.#answer(SAYS.order.notDone);
    this.#stopWaiting = this.#shared.ports.timers.after(OBEYED_WITHIN_MS, late);
  }

  /** The panel has obeyed. How it went is told when it is known. */
  obeyed(): void {
    this.#stopWaiting();
  }

  passed(why: Choice["why"]): void {
    this.#stopWaiting();
    this.#answer(SAYS.order.passed[why]);
  }

  approved(results: readonly Result<Draft>[]): void {
    const sent = results.flatMap((result) => (result.ok ? [result.value] : []));
    const [first] = sent;
    if (first) this.#answer(SAYS.order.approved(sent.length, first.destination.label));
    // The draft or the conversation shows why already.
    for (const result of results) if (!result.ok) this.#aloud(SAYS.order.failed(result.problem));
  }

  dismissed(amount: number): void {
    if (amount > 0) this.#answer(SAYS.order.dismissed);
  }

  #answer(text: string): void {
    const { talk, ports, settings } = this.#shared;
    const about = this.#remarkId === undefined ? {} : { remarkId: this.#remarkId };
    talk.exploroo({ id: ports.clock.id("reply"), ...about, text, aloud: settings().reply.aloud });
    this.#aloud(text);
  }

  #aloud(text: string): void {
    if (this.#shared.settings().reply.aloud) this.#voice.announce(text);
  }
}
