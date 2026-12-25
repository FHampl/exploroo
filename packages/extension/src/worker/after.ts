/** What happens to marks once their remark is sent: typed remarks, and the look that follows the draft's kind. */
import type { Draft, FromSurface } from "@exploroo/protocol";
import { REASONS } from "./camera.js";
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

  /** The panel clears its field after sending and after dropping. Only this tells the two apart. */
  #isSent = false;

  /** The page a typed remark is about, by the remark's id, from its begin to its end. */
  readonly #addresses = new Map<string, string>();

  /**
   * The panel names and sends a typed remark. Its pictures were taken under another name.
   * `beside` is the tab in the panel's own window.
   */
  typed(remark: Remark, beside: number | undefined): void {
    const { memory, album, hub, camera } = this.#desk;
    const { capture } = memory.now;
    if (remark.phase === "begin") this.#addresses.set(remark.id, remark.place.address);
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
    this.#portray(remark.id, open?.spots.at(-1)?.tabId ?? beside);
    camera.next();
    this.#isSent = true;
    this.#addresses.delete(remark.id);
    if (open?.key === remark.id)
      memory.change({ capture: undefined, settled: { remarkId: remark.id, spots: open.spots } });
  }

  /** The picture is taken while the person still types, so that it is there when the remark is sent. */
  typing(isOn: boolean, beside: number | undefined): void {
    const { memory, camera } = this.#desk;
    const isInside = memory.now.session?.tabs.some(({ id }) => id === beside);
    if (isOn && isInside && beside !== undefined) void camera.shoot(beside, "if-changed");
    if (!isOn && !memory.now.capture) camera.forget();
  }

  /** Beside a page outside the session the remark is about the last one inside, which may still be seen elsewhere. */
  #portray(id: string, beside: number | undefined): void {
    const { memory, album, camera } = this.#desk;
    const tabs = memory.now.session?.tabs ?? [];
    const address = this.#addresses.get(id);
    const tab =
      tabs.find((one) => one.id === beside) ?? tabs.find(({ place }) => place && place.address === address);
    const refused = { ok: false, reason: REASONS.notInFront } as const;
    album.add(id, tab ? camera.shoot(tab.id, "if-changed") : Promise.resolve(refused));
  }

  /** The typed remark was sent or dropped. After sending, its marks wait for their picture. */
  async clear(): Promise<void> {
    const { memory, album, camera } = this.#desk;
    if (memory.now.capture?.mode === "text") return this.#marks.drop();
    if (!this.#isSent) camera.forget();
    this.#isSent = false;
    const { settled } = memory.now;
    if (!settled) return;
    await album.settled(settled.remarkId);
    if (memory.now.settled?.remarkId === settled.remarkId) await this.#marks.retire();
  }

  /**
   * The AI has said what it is, so marks still on the page get that look. They go when the draft is done with.
   * Those of a typed remark are gone by then: the panel clears them once their picture is taken.
   */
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
