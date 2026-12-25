/** The person's own words in the panel. A finished echo means: this remark is written down, the surface may forget it. */
import type { KnownRemark } from "./known-remark.js";
import { echoId, type Live, noticeId } from "./live-remark.js";
import type { Shared } from "./shared.js";
import { SAYS } from "./words.js";

export class Echo {
  readonly #shared: Shared;

  constructor(shared: Shared) {
    this.#shared = shared;
  }

  /** Words that are not final yet: heard so far, or typed and waiting behind a remark that is still written down. */
  soFar(live: Live, text: string): void {
    this.#shared.talk.you({ ...this.#line(live, live.root, text), final: false });
  }

  /** The words as they are kept. They are shown at once, and called final only when `written` says they are on disk. */
  kept(live: Live, joined: string, text: string, written: Promise<unknown>): void {
    const line = this.#line(live, joined, text);
    const { talk } = this.#shared;
    if (text !== "") talk.you({ ...line, final: false });
    // A write that failed was said in its own words. The surface is told the end either way, or it would send again.
    // Words that were thrown away meanwhile do not come back: the surface only hears that they are over.
    const end = () => (text !== "" && talk.shows(line.id) ? talk.you(line) : talk.settled(line.id));
    void written.then(end, end);
  }

  /** An order to the panel. It stands on its own, also while a question is open. */
  ordered(live: Live, text: string): void {
    this.#shared.talk.you(this.#line(live, live.begin.id, text));
    this.written(live);
  }

  /** The remark is over and nothing of it is kept: refused, canceled, or without words. */
  none(surfaceId: string): void {
    this.#shared.talk.settled(echoId(surfaceId));
  }

  /** A surface sent a remark again that was taken before. It hears the end once more and nothing is taken twice. */
  again(surfaceId: string, known: KnownRemark | undefined): void {
    const { talk } = this.#shared;
    const id = echoId(surfaceId);
    if (talk.again(id)) return;
    const typed = known?.typed ? { typed: true } : {};
    if (known?.text) talk.you({ id, remarkId: known.remarkId, text: known.text, ...typed });
    else talk.settled(id);
  }

  nothingSaid(live: Live): void {
    const id = this.#shared.ports.clock.id("reply");
    this.#shared.talk.exploroo({ id, remarkId: live.root, text: SAYS.remark.empty });
  }

  /** The last words take long: the panel says that they are still being written down. */
  writing(live: Live): void {
    live.isShownWriting = true;
    const line = { id: noticeId(live.begin.id), remarkId: live.root, text: SAYS.remark.writing };
    this.#shared.talk.exploroo({ ...line, final: false });
  }

  /** The words came, or the remark is over without them: that notice leaves. */
  written(live: Live): void {
    if (live.isShownWriting) this.#shared.talk.gone(noticeId(live.begin.id));
    live.isShownWriting = false;
  }

  /** The last words never came. The remark is kept with what there is, and the person is told (SPD-3.c). */
  lost(live: Live, joined: string, isEmpty: boolean): void {
    const text = isEmpty ? SAYS.remark.unwritten : SAYS.remark.cut;
    this.#shared.talk.exploroo({ id: noticeId(live.begin.id), remarkId: joined, text });
  }

  #line(live: Live, remarkId: string, text: string) {
    const typed = live.begin.mode === "text" ? { typed: true } : {};
    return { id: echoId(live.begin.id), remarkId, text, ...typed };
  }
}
