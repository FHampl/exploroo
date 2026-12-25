/** Pointing and marking: what is under the pointer or the keyboard is outlined with its name, and can be marked. */
import type { Kind, Target } from "@exploroo/protocol";
import type { FromPage, MarkAnswer } from "../../wire/from-page.js";
import { detailsOf } from "../describe/details.js";
import { findAgain } from "../describe/selector.js";
import { describe, describeRegion } from "../describe/target.js";
import { boxOf, middleOf } from "../dom/boxes.js";
import { holds } from "../dom/tree.js";
import type { Host } from "../draw/host.js";
import { type Mark, Marks, type NewMark } from "../draw/marks.js";
import { Outline } from "../draw/outline.js";
import { createPen, type Point, smooth } from "../draw/pen.js";
import { anchorOf, boundsOf, partOf } from "../draw/region.js";
import { elementAt } from "./hit.js";
import { Pointer } from "./pointer.js";
import { type Way, walk } from "./walk.js";

type MarkMessage = Extract<FromPage, { type: "mark" }>;

export interface PointingWork {
  /** The pointer or the keyboard has come into this frame. */
  entered(): void;
  /** Something else is pointed at now, or nothing. */
  seen(element: Element | null): void;
  marked(mark: Omit<MarkMessage, "type">): Promise<MarkAnswer>;
  /** Marks or the outline have come or gone. */
  changed(): void;
}

/** The pointer counts as resting after this. */
const RESTS_MS = 300;

/** On a chart or a large picture the person means the point, not the whole of it. */
const SPOT = { width: 72, height: 56 };
const isLarge = (element: Element) => {
  const { width, height } = boxOf(element);
  return element.matches("canvas,img,svg,video") && width > 160 && height > 100;
};

export class Pointing {
  readonly marks: Marks;
  readonly pointer: Pointer;
  readonly #outline: Outline;
  readonly #host: Host;
  readonly #work: PointingWork;
  readonly #sketch = createPen();
  #isLooking = false;
  /** The keyboard has moved the outline away from the pointer. */
  #isByKeys = false;
  /** Runs while the outline is to go as soon as the pointer rests. */
  #retreat = 0;
  #isAway = false;

  constructor(host: Host, work: PointingWork) {
    this.#host = host;
    this.#work = work;
    this.marks = new Marks(host.stage);
    this.#outline = new Outline(host.stage);
    this.pointer = new Pointer({
      move: (x, y) => {
        this.#isByKeys = false;
        this.#isAway = false;
        if (this.#retreat) this.retreat();
        this.#show(elementAt(x, y, host.element));
      },
      pick: (x, y) => this.#pick(elementAt(x, y, host.element), { x, y }),
      draw: (line) => this.#draw(line),
      drawn: (line) => this.#drawn(line),
    });
    this.#sketch.svg.classList.add("sketch");
  }

  get isDrawing(): boolean {
    return this.#outline.element !== null || this.marks.all.length > 0;
  }

  look(isLooking: boolean): void {
    if (isLooking === this.#isLooking) return;
    this.#isLooking = isLooking;
    if (!isLooking) this.#rest();
    else if (this.pointer.at) this.#show(elementAt(this.pointer.at.x, this.pointer.at.y, this.#host.element));
  }

  /** The remark is sent, so outline and name go when the pointer rests, and come back with its next move. */
  retreat(): void {
    clearTimeout(this.#retreat);
    this.#retreat = window.setTimeout(() => {
      this.#retreat = 0;
      if (this.#isByKeys) return;
      this.#isAway = true;
      this.#show(null);
    }, RESTS_MS);
  }

  #stay(): void {
    clearTimeout(this.#retreat);
    this.#retreat = 0;
    this.#isAway = false;
  }

  /** The pointer is in another frame now. */
  leave(): void {
    this.pointer.at = undefined;
    this.#rest();
  }

  go(way: Way): void {
    const from = this.#outline.element ?? document.activeElement;
    const at = from === document.body ? null : from;
    const next = walk(at, way, this.#host.element);
    if (at instanceof HTMLIFrameElement && way === "in") at.focus();
    if (!next && (way === "out" || way === "previous")) parent.focus();
    if (!next) return;
    next.scrollIntoView({ block: "nearest", inline: "nearest" });
    this.#isByKeys = true;
    this.#show(next);
  }

  markCurrent(): void {
    this.#pick(this.#outline.element);
  }

  setKind(number: number, kind: Kind): void {
    this.marks.setKind(number, kind);
  }

  remove(number: number): void {
    this.marks.remove(number);
    this.#work.changed();
  }

  clear(): void {
    this.marks.clear();
    this.#work.changed();
  }

  details(number: number): Target | null {
    const mark = this.marks.find(number);
    return mark ? detailsOf(mark.element) : null;
  }

  follow(): boolean {
    const { at } = this.pointer;
    if (at && this.#isLooking && !this.#isAway && !this.#isByKeys && !this.#sketch.svg.isConnected)
      this.#show(elementAt(at.x, at.y, this.#host.element));
    this.#outline.refresh();
    return this.marks.refresh();
  }

  dimCovered(): void {
    this.marks.dimWhere((mark) => {
      if (mark.part) return false;
      const { x, y } = middleOf(mark.box);
      const top = elementAt(x, y, this.#host.element);
      return top !== null && !holds(top, mark.element) && !holds(mark.element, top);
    });
  }

  #rest(): void {
    this.#stay();
    this.pointer.letGo();
    this.#sketch.svg.remove();
    this.#show(null);
  }

  #show(element: Element | null): void {
    if (!this.#isLooking && element) return;
    if (element && !this.#outline.element) this.#work.entered();
    if (element === this.#outline.element) return;
    this.#outline.show(element);
    this.#work.seen(element);
    this.#work.changed();
  }

  #pick(element: Element | null, point?: { x: number; y: number }): void {
    if (!element) return;
    // Whoever marks something begins the next remark.
    this.#stay();
    const box = point && isLarge(element) ? this.#spot(point) : undefined;
    const target = describe(element, point);
    this.#place({ element, part: box && partOf(box, boxOf(element)) }, target, "picked");
  }

  #spot({ x, y }: { x: number; y: number }) {
    return { x: x - SPOT.width / 2, y: y - SPOT.height / 2, ...SPOT };
  }

  #draw(line: Point[]): void {
    this.#show(null);
    this.#sketch.draw(smooth(line));
    if (!this.#sketch.svg.isConnected) this.#host.stage.append(this.#sketch.svg);
  }

  #drawn(points: Point[]): void {
    this.#sketch.svg.remove();
    const box = boundsOf(points);
    const { x, y } = middleOf(box);
    const inner = elementAt(x, y, this.#host.element) ?? document.body ?? document.documentElement;
    const element = anchorOf(inner, box);
    const line = points.map(([px, py]): Point => [(px - box.x) / box.width, (py - box.y) / box.height]);
    this.#place({ element, part: partOf(box, boxOf(element)), line }, describeRegion(element, box), "drawn");
  }

  #place(made: Omit<NewMark, "find">, target: Target, how: MarkMessage["how"]): void {
    const at = Date.now();
    const mark = this.marks.add({ ...made, find: () => findAgain(target.selector ?? "") });
    this.#work.changed();
    void this.#number(mark, { at, how, target });
  }

  async #number(mark: Mark, message: Omit<MarkMessage, "type">): Promise<void> {
    const { number } = await this.#work.marked(message);
    this.marks.number(mark, number);
    this.#work.changed();
  }
}
