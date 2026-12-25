/** Takes what the in-page layer says. A page can say what it saw and which key was pressed, and nothing else. */
import { readFromPage } from "../wire/check.js";
import type { FromPage, MarkAnswer } from "../wire/from-page.js";
import { onEscape } from "../wire/rules.js";
import type { PageState } from "../wire/to-page.js";
import { framesOf, tellFrame } from "./pages.js";
import type { PageSender } from "./senders.js";
import type { Session, SessionParts } from "./session.js";

export interface PageEars extends SessionParts {
  session: Session;
}

type Said<T extends FromPage["type"]> = Extract<FromPage, { type: T }>;
type Answer = PageState | MarkAnswer | undefined;

export class FromPages {
  readonly #parts: PageEars;

  constructor(parts: PageEars) {
    this.#parts = parts;
  }

  async take(raw: unknown, from: PageSender): Promise<Answer> {
    const message = readFromPage(raw);
    if (!message) return undefined;
    const isCovered = this.#isCovered(from);
    if (message.type === "here") return this.#here(message, from, isCovered);
    if (!isCovered) return message.type === "mark" ? { number: null } : undefined;
    if (message.type === "mark") {
      const { at, how, target } = message;
      this.#parts.session.use(from.tabId);
      return this.#parts.marks.add({ tabId: from.tabId, frameId: from.frameId }, { at, how, target });
    }
    this.#note(message, from);
    return undefined;
  }

  #isCovered({ tabId, origin }: PageSender): boolean {
    const { session, sites } = this.#parts.memory.now;
    return sites.includes(origin) && session?.tabs.some(({ id }) => id === tabId) === true;
  }

  #here({ place, view }: Said<"here">, from: PageSender, isCovered: boolean): PageState {
    if (!isCovered || place.origin !== from.origin) return { on: false };
    if (from.frameId === 0) this.#parts.session.moved({ id: from.tabId, place, view });
    return this.#parts.pageState();
  }

  #note(message: Exclude<FromPage, Said<"here"> | Said<"mark">>, from: PageSender): void {
    const { tabId, frameId } = from;
    if (message.type === "moved") this.#moved(message, from);
    else if (message.type === "pointer") void this.#leaveOthers(from);
    else if (message.type === "rest") void this.#rest(message, from);
    else if (message.type === "journey") this.#journey(message, from);
    else if (message.type === "key") this.#key(message, from);
    else this.#parts.frames.keys.note(message.key, { tabId, frameId, from: message.from });
  }

  #moved({ place, view }: Said<"moved">, { tabId, frameId, origin }: PageSender): void {
    if (frameId === 0 && place.origin === origin) this.#parts.session.moved({ id: tabId, place, view });
  }

  #journey(message: Said<"journey">, { origin, tabId }: PageSender): void {
    const steps = message.steps.filter(({ place }) => place.origin === origin);
    // Failed requests come from the browser itself. A page that reports one makes it up.
    const trouble = message.trouble.filter(({ kind }) => kind !== "request");
    if (steps.length + trouble.length === 0) return;
    this.#parts.hub.send({ type: "journey", steps, trouble });
    if (steps.length === 0) return;
    this.#parts.camera.changed(tabId);
    this.#parts.session.toldFrom(origin);
  }

  #key({ at, key }: Said<"key">, { tabId }: PageSender): void {
    const { session, talk } = this.#parts;
    session.use(tabId);
    if (key === "talk-down") talk.press(at);
    else if (key === "talk-up") talk.release(at);
    else this.#escape();
  }

  async #rest({ at, target }: Said<"rest">, { tabId, frameId }: PageSender): Promise<void> {
    const box = await this.#parts.frames.toWindow({ tabId, frameId }, target.box);
    this.#parts.talk.rest(at, { ...target, box });
  }

  async #leaveOthers({ tabId, frameId }: PageSender): Promise<void> {
    for (const frame of await framesOf(tabId))
      if (frame.frameId !== frameId) void tellFrame({ tabId, frameId: frame.frameId }, { type: "leave" });
  }

  #escape(): void {
    const { memory, talk, marks } = this.#parts;
    const { capture, pointing } = memory.now;
    const last = capture?.marks.at(-1);
    const isTalking = capture?.mode === "voice";
    const means = onEscape({
      talking: isTalking && !capture?.handsFree,
      marks: capture?.marks.length ?? 0,
      pointing,
    });
    if (means === "throw-away") void talk.stop("throw-away");
    else if (means === "undo-mark" && last) marks.remove(last.number);
    else if (means === "stop-pointing") memory.change({ pointing: false });
  }
}
