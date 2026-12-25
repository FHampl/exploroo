/** What happens to marks once their remark is sent: typed remarks, and the look that follows the draft's kind. */
import type { Draft, FromSurface } from "@exploroo/protocol";
import type { Desk, MarkKeeper } from "./marks.js";
import { tellFrame } from "./pages.js";

type Remark = Extract<FromSurface, { type: "remark" }>;

export class Afterwards {
  readonly #desk: Desk;
  readonly #marks: MarkKeeper;

  constructor(desk: Desk, marks: MarkKeeper) {
    this.#desk = desk;
    this.#marks = marks;
  }

  /** Keeps a remark's messages in order while a mark's place in the window is still being found. */
  #last: Promise<void> = Promise.resolve();

  /** The panel names and sends a typed remark. Its pictures were taken under another name. */
  typed(remark: Remark): void {
    const { memory, album, camera, hub } = this.#desk;
    const { capture, session } = memory.now;
    const open = capture?.mode === "text" ? capture : undefined;
    if (remark.phase === "begin" && open) {
      album.rename(open.key, remark.id);
      memory.change({ capture: { ...open, key: remark.id } });
    }
    // Asked now, because what happens after the person has sent the remark is not part of it.
    const caughtUp = remark.phase === "end" ? this.#desk.catchUp() : undefined;
    this.#last = this.#last.then(async () => {
      await caughtUp;
      if (remark.phase === "mark") hub.send({ ...remark, mark: await this.#marks.placed(remark.mark) });
      else hub.send(remark);
    });
    if (remark.phase !== "end") return;
    const numbers = open?.marks.map(({ number }) => number) ?? [];
    if (session && (numbers.length === 0 || !album.showsAll(remark.id, numbers)))
      album.add(remark.id, camera.shoot(session.currentTab));
    if (open?.key === remark.id)
      memory.change({ capture: undefined, settled: { remarkId: remark.id, spots: open.spots } });
  }

  /** The typed remark was sent or dropped. After sending, its marks wait for their picture. */
  async clear(): Promise<void> {
    const { memory, album } = this.#desk;
    if (memory.now.capture?.mode === "text") return this.#marks.drop();
    const { settled } = memory.now;
    if (!settled) return;
    await album.settled(settled.remarkId);
    if (memory.now.settled?.remarkId === settled.remarkId) await this.#marks.retire();
  }

  /** The AI has said what it is, so the marks get that look. They go when the draft is done with. */
  drafted({ remarkIds, words, text, status }: Draft): void {
    const { settled } = this.#desk.memory.now;
    if (!settled || !remarkIds.includes(settled.remarkId)) return;
    if (status === "logged" || status === "dismissed") return void this.#marks.retire();
    const numbers = new Set(words.flatMap(({ marks }) => marks.map(({ number }) => number)));
    for (const spot of settled.spots)
      if (numbers.has(spot.number))
        void tellFrame(spot, { type: "mark-kind", number: spot.number, kind: text.kind });
  }
}
