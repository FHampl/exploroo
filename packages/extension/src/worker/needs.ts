/** Answers what the hub asks for: a picture, the page's outline or one mark in detail, or a plain reason why not. */
import type { EvidenceMessage, NeedMessage } from "@exploroo/protocol";
import { readOutline } from "../wire/check.js";
import { REASONS } from "./camera.js";
import { type Desk, detailsOf } from "./marks.js";
import type { Spot } from "./memory.js";
import { askFrame } from "./pages.js";
import { cut, type Shot } from "./paint.js";

/** The longest side of a picture an AI gets (CTX-3.c). */
const LONGEST = 1000;
const NO_PICTURE =
  "There is no picture of that remark any more. The page may look different now, so none was taken instead.";
const NO_MARK = "That mark is no longer on the page.";
const NO_OUTLINE = "The page in front is not part of this session, or it did not answer.";

type Need<K extends NeedMessage["kind"]> = Extract<NeedMessage, { kind: K }>;

export class Needs {
  readonly #desk: Desk;

  constructor(desk: Desk) {
    this.#desk = desk;
  }

  async answer(need: NeedMessage): Promise<void> {
    const evidence = await this.#answerTo(need).catch(() => this.#missing(need, REASONS.failed));
    this.#desk.hub.send(evidence);
  }

  #answerTo(need: NeedMessage): Promise<EvidenceMessage> {
    if (!this.#desk.memory.now.session) return Promise.resolve(this.#missing(need, REASONS.off));
    if (need.kind === "picture") return this.#picture(need);
    if (need.kind === "outline") return this.#outline(need);
    return this.#element(need);
  }

  #missing(need: NeedMessage, reason: string): EvidenceMessage {
    const remarkId = need.kind === "outline" ? undefined : need.remarkId;
    return { type: "evidence", kind: "missing", needId: need.id, ...(remarkId && { remarkId }), reason };
  }

  async #picture(need: Need<"picture">): Promise<EvidenceMessage> {
    const { remarkId, markNumber } = need;
    const found = await this.#shotFor(remarkId, markNumber);
    if ("reason" in found) return this.#missing(need, found.reason);
    const { shot } = found;
    if (remarkId) this.#desk.album.given(remarkId);
    const boxes = shot.marks.filter(({ number }) => markNumber === undefined || number === markNumber);
    if (markNumber !== undefined && boxes.length === 0) return this.#missing(need, NO_MARK);
    const wanted = Math.min(need.longSide, LONGEST);
    const picture = await cut(
      shot,
      boxes.map(({ box }) => box),
      wanted,
    );
    return {
      type: "evidence",
      kind: "picture",
      needId: need.id,
      ...(remarkId && { remarkId }),
      format: "image/png",
      ...picture,
      masked: shot.masked,
    };
  }

  /**
   * The picture taken with the remark. Later the page may show something else, and a wrong picture is worse than none.
   * Asked for no remark in particular, the page as it is now.
   */
  async #shotFor(
    remarkId: string | undefined,
    markNumber: number | undefined,
  ): Promise<{ shot: Shot } | { reason: string }> {
    const { album, camera, memory } = this.#desk;
    if (remarkId) {
      await album.settled(remarkId);
      const numbers = markNumber === undefined ? this.#numbersOf(remarkId) : [markNumber];
      const shot = album.best(remarkId, numbers);
      return shot ? { shot } : { reason: album.reason(remarkId) ?? NO_PICTURE };
    }
    const { session } = memory.now;
    if (!session) return { reason: REASONS.off };
    const taken = await camera.shoot(session.currentTab);
    return taken.ok ? { shot: taken.shot } : { reason: taken.reason };
  }

  #spotsOf(remarkId: string): Spot[] {
    const { capture, settled } = this.#desk.memory.now;
    if (settled?.remarkId === remarkId) return settled.spots;
    return capture?.key === remarkId ? capture.spots : [];
  }

  #numbersOf(remarkId: string): number[] {
    const numbers = this.#spotsOf(remarkId).map(({ number }) => number);
    return numbers.length > 0 ? numbers : Array.from({ length: 20 }, (_, index) => index + 1);
  }

  async #outline(need: Need<"outline">): Promise<EvidenceMessage> {
    const { session } = this.#desk.memory.now;
    const tab = session?.tabs.find(({ id, place }) => id === session.currentTab && place);
    const answer = tab && (await askFrame({ tabId: tab.id, frameId: 0 }, { type: "outline" }));
    const outline = readOutline(answer);
    if (!outline) return this.#missing(need, NO_OUTLINE);
    return { type: "evidence", kind: "outline", needId: need.id, outline };
  }

  async #element(need: Need<"element">): Promise<EvidenceMessage> {
    const { album, frames } = this.#desk;
    const { remarkId, markNumber } = need;
    await album.settled(remarkId);
    const spot = this.#spotsOf(remarkId).find(({ number }) => number === markNumber);
    const target = album.detail(remarkId, markNumber) ?? (spot && (await detailsOf(frames, spot)));
    if (!target) return this.#missing(need, NO_MARK);
    return { type: "evidence", kind: "element", needId: need.id, remarkId, target };
  }
}
