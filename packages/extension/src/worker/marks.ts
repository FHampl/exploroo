/** Numbers marks and keeps them with the remark they belong to, whichever frame drew them. */
import type { Box, Mark, Target } from "@exploroo/protocol";
import { readElement } from "../wire/check.js";
import type { MarkAnswer } from "../wire/from-page.js";
import { MOST_MARKS, sinceStart } from "../wire/rules.js";
import type { Album } from "./album.js";
import type { Camera } from "./camera.js";
import type { Frames } from "./frames.js";
import type { HubLine } from "./hub-line.js";
import type { KeptCapture, Memory, Spot } from "./memory.js";
import { askFrame, type FrameAt, pause, tellFrame, within } from "./pages.js";

export interface Desk {
  memory: Memory;
  hub: HubLine;
  frames: Frames;
  camera: Camera;
  album: Album;
  /** Sends what happened until now, before a remark ends. Takes a short time at most. */
  catchUp(): Promise<void>;
}

type Made = Pick<Mark, "target" | "how"> & { at: number };

/** The layer writes the number on the mark after our answer, and the picture should show it. */
const NUMBER_DRAWN_MS = 60;
const CONVERT_MS = 1500;
const MOST_PLACES = 100;

const placeKey = ({ number, at }: Mark) => `${number}/${at}`;

export const isVoiceOpen = (capture: KeptCapture | undefined) =>
  capture?.mode === "voice" && capture.phase === "open";

/** Numbers grow and are never given twice in one remark, so a removed one cannot be mistaken for another. */
export function nextNumber(marks: readonly Pick<Mark, "number">[]): number | null {
  const next = Math.max(0, ...marks.map(({ number }) => number)) + 1;
  return next > MOST_MARKS ? null : next;
}

export class MarkKeeper {
  readonly #desk: Desk;
  /** Marks whose place in the window is still being found. */
  readonly #open = new Set<Promise<void>>();

  /** Where the last marks lie in the window, also when their remark is sent already. */
  readonly #places = new Map<string, Promise<Box>>();

  constructor(desk: Desk) {
    this.#desk = desk;
  }

  async add(from: FrameAt, made: Made): Promise<MarkAnswer> {
    const { memory } = this.#desk;
    const mayMark = () => {
      const { pointing, capture } = memory.now;
      return pointing || (capture?.mode === "voice" && !capture.handsFree);
    };
    if (!mayMark()) return { number: null };
    await this.retire();
    if (!mayMark()) return { number: null };
    const capture = memory.now.capture ?? newTextCapture();
    const number = nextNumber(capture.marks);
    if (number === null) return { number };
    const mark: Mark = { ...made, number, at: sinceStart(made.at, capture.startedAt) };
    const spots = [...capture.spots, { number, ...from }];
    memory.change({ capture: { ...capture, marks: [...capture.marks, mark], spots } });
    const work = this.#finish(from, mark).finally(() => this.#open.delete(work));
    this.#open.add(work);
    this.#portray(capture.key, { number, ...from });
    return { number };
  }

  /** Ends when every mark made so far has reached the hub. */
  async settled(): Promise<void> {
    await within(CONVERT_MS, Promise.all(this.#open));
  }

  /** The panel may send a mark before its place in the window is known. */
  async placed(mark: Mark): Promise<Mark> {
    const box = await within(
      CONVERT_MS,
      this.#places.get(placeKey(mark)) ?? Promise.resolve(mark.target.box),
    );
    return box ? { ...mark, target: { ...mark.target, box } } : mark;
  }

  /** Takes one mark off the page and off the open remark. */
  remove(number: number): void {
    const { memory, album, camera } = this.#desk;
    const { capture } = memory.now;
    const spot = capture?.spots.find((one) => one.number === number);
    if (!capture || !spot) return;
    void this.#takeOff([spot]);
    const marks = capture.marks.filter((mark) => mark.number !== number);
    const spots = capture.spots.filter((one) => one !== spot);
    if (marks.length > 0 || capture.mode === "voice")
      memory.change({ capture: { ...capture, marks, spots } });
    else {
      memory.change({ capture: undefined });
      album.drop(capture.key);
      camera.forget();
    }
  }

  /** The open typed remark is dropped with all its marks. */
  drop(): void {
    const { capture } = this.#desk.memory.now;
    if (!capture) return;
    this.#desk.memory.change({ capture: undefined });
    this.#desk.album.drop(capture.key);
    this.#desk.camera.forget();
    void this.#takeOff(capture.spots);
  }

  /** Marks of the remark before leave the page, so that a number is never there twice. */
  async retire(): Promise<void> {
    const { settled } = this.#desk.memory.now;
    if (!settled) return;
    this.#desk.memory.change({ settled: undefined });
    await this.#takeOff(settled.spots);
  }

  async #takeOff(spots: readonly Spot[]): Promise<void> {
    await Promise.all(spots.map((spot) => tellFrame(spot, { type: "remove-mark", number: spot.number })));
  }

  /** Boxes come in the coordinates of their frame. The hub thinks in those of the window. */
  async #finish(from: FrameAt, made: Mark): Promise<void> {
    const { memory, frames, hub } = this.#desk;
    const { target, number } = made;
    const place = frames.toWindow(from, target.box);
    this.#places.set(placeKey(made), place);
    const [oldest] = this.#places.keys();
    if (this.#places.size > MOST_PLACES && oldest) this.#places.delete(oldest);
    const box = await place;
    const { capture } = memory.now;
    // The remark may have become a spoken one in the meantime, with the same marks.
    if (!capture?.marks.some((one) => one.target === target)) return;
    const marks = capture.marks.map((one) =>
      one.target === target && box !== target.box ? { ...one, target: { ...target, box } } : one,
    );
    memory.change({ capture: { ...capture, marks } });
    const mark = marks.find((one) => one.number === number);
    if (mark && isVoiceOpen(capture)) hub.send({ type: "remark", id: capture.key, phase: "mark", mark });
  }

  /** The picture and the details are taken now, because the page may look different when the AI asks. */
  #portray(key: string, spot: Spot): void {
    const { album, camera } = this.#desk;
    album.add(
      key,
      pause(NUMBER_DRAWN_MS).then(() => camera.shoot(spot.tabId, "if-changed")),
    );
    album.describe(
      key,
      spot.number,
      pause(NUMBER_DRAWN_MS).then(() => detailsOf(this.#desk.frames, spot)),
    );
  }
}

/** Everything the page can say about one mark, with its box in the coordinates of the window. */
export async function detailsOf(frames: Frames, spot: Spot): Promise<Target | undefined> {
  const target = readElement(await askFrame(spot, { type: "element", number: spot.number }));
  return target && { ...target, box: await frames.toWindow(spot, target.box) };
}

const newTextCapture = (): KeptCapture => ({
  mode: "text",
  key: crypto.randomUUID(),
  startedAt: Date.now(),
  marks: [],
  spots: [],
  hearing: false,
});
