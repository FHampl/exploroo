/** The numbered pen marks. Each is tied to its element and redrawn only when what it marks has moved. */
import type { Box, Kind } from "@exploroo/protocol";
import type { Measurement } from "../../wire/from-page.js";
import { boxOf, inkOf, intersect, rounded, viewNow } from "../dom/boxes.js";
import { ancestorsOf, holds } from "../dom/tree.js";
import { coverer, roomAround } from "./cover.js";
import { createPen, type Point, smooth, strokeFor } from "./pen.js";
import { isInside, isInView, type Room, strokeBox, tagSpot } from "./place.js";
import { wholeOf } from "./region.js";

/** Longer than `--drawn`, for a stroke whose end is never reported, such as with reduced motion. */
const DRAWN_MS = 400;

export interface NewMark {
  element: Element;
  /** The part of the element that is meant, for charts and drawn regions. */
  part?: Box | undefined;
  /** The person's own line, as parts of the region. */
  line?: Point[] | undefined;
  /** Finds the element after the page has drawn itself anew. */
  find: () => Element | null;
}

export interface Mark extends NewMark {
  number: number | undefined;
  kind: Kind;
  box: Box;
  isShown: boolean;
  readonly seed: number;
  readonly node: HTMLElement;
  readonly tag: HTMLElement;
  readonly pen: ReturnType<typeof createPen>;
  stroke?: Box;
  tagBox?: Box;
  /** Found once for a size, so that the mark holds still beside its thing while the page scrolls. */
  fit?: { key: string; room: Room | undefined };
  placed: string;
  drawn: string;
}

/** What scroll containers and cut-off boxes leave visible. */
function clipOf(element: Element): Box {
  const { width, height } = viewNow();
  let clip: Box = { x: 0, y: 0, width, height };
  for (const at of ancestorsOf(element)) {
    if (at === document.body || at === document.documentElement) break;
    if (getComputedStyle(at).overflow !== "visible") clip = intersect(clip, boxOf(at));
  }
  return clip;
}

/** As far as a stroke ever reaches, with its own width. */
const FARTHEST = 22;

/** The tag's place after the stroke has moved, or nothing when the stroke has another size now. */
function movedAlong(tag: Box | undefined, from: Box, to: Box): Box | undefined {
  const isSameSize = Math.abs(from.width - to.width) < 1 && Math.abs(from.height - to.height) < 1;
  return tag && isSameSize ? { ...tag, x: tag.x + to.x - from.x, y: tag.y + to.y - from.y } : undefined;
}

const boxFor = ({ part, element }: Mark) => (part ? wholeOf(part, boxOf(element)) : inkOf(element));

export class Marks {
  #marks: Mark[] = [];
  #made = 0;
  readonly #stage: Element;

  constructor(stage: Element) {
    this.#stage = stage;
  }

  get all(): readonly Mark[] {
    return this.#marks;
  }

  add(made: NewMark): Mark {
    this.#made += 1;
    const node = document.createElement("div");
    const tag = document.createElement("div");
    const pen = createPen();
    tag.className = "tag tag-large";
    node.append(pen.svg, tag);
    const mark: Mark = {
      ...made,
      number: undefined,
      kind: "bug",
      box: { x: 0, y: 0, width: 0, height: 0 },
      isShown: false,
      seed: this.#made,
      node,
      tag,
      pen,
      placed: "",
      drawn: "",
    };
    this.#marks.push(mark);
    this.#dress(mark);
    this.#stage.append(node);
    this.#place(mark);
    return mark;
  }

  number(mark: Mark, number: number | null): void {
    if (number === null) this.#drop(mark);
    else {
      mark.number = number;
      mark.tag.textContent = String(number);
    }
  }

  find(number: number): Mark | undefined {
    return this.#marks.find((mark) => mark.number === number);
  }

  remove(number: number): void {
    const mark = this.find(number);
    if (mark) this.#drop(mark);
  }

  clear(): void {
    for (const mark of [...this.#marks]) this.#drop(mark);
  }

  setKind(number: number, kind: Kind): void {
    const mark = this.find(number);
    if (!mark || mark.kind === kind) return;
    mark.kind = kind;
    mark.placed = "";
    mark.drawn = "";
    this.#dress(mark);
    this.#place(mark);
  }

  /** Returns whether something has moved. */
  refresh(): boolean {
    let hasMoved = false;
    for (const mark of this.#marks) {
      if (!mark.element.isConnected) mark.element = mark.find() ?? mark.element;
      hasMoved = this.#place(mark) || hasMoved;
    }
    return hasMoved;
  }

  /** Dims a mark when a sticky header or another layer now covers what it is about. */
  dimWhere(isBehind: (mark: Mark) => boolean): void {
    for (const mark of this.#marks) mark.node.classList.toggle("behind", mark.isShown && isBehind(mark));
  }

  /** Ends every stroke that is still being drawn. */
  finish(): void {
    for (const { node } of this.#marks) node.classList.remove("fresh");
  }

  measured(): Measurement["marks"] {
    return this.#marks.flatMap(({ number, box, isShown, stroke, tagBox }) => {
      if (number === undefined) return [];
      const drawn = stroke && tagBox && { stroke: rounded(stroke), tag: rounded(tagBox) };
      return [{ number, box: rounded(box), shown: isShown, ...(drawn && { drawn }) }];
    });
  }

  #drop(mark: Mark): void {
    mark.node.remove();
    this.#marks = this.#marks.filter((one) => one !== mark);
  }

  /** `fresh` lets the stroke be drawn once. It must go, or showing the layer again would draw it again. */
  #dress({ node, tag, kind }: Mark): void {
    node.className = `mark mark-${kind} fresh`;
    tag.className = `tag tag-large tag-${kind}`;
    const settle = () => node.classList.remove("fresh");
    node.addEventListener("animationend", settle, { once: true });
    setTimeout(settle, DRAWN_MS);
  }

  #place(mark: Mark): boolean {
    const box = boxFor(mark);
    const view = viewNow();
    const isShown = isInView(box, clipOf(mark.element));
    const placed = [box.x, box.y, box.width, box.height, isShown, view.width, view.height].join();
    if (placed === mark.placed) return false;
    Object.assign(mark, { placed, box, isShown });
    mark.node.classList.toggle("away", !isShown);
    if (!isShown) return true;
    const before = mark.stroke;
    const isSame = this.#fit(mark, view);
    const stroke = strokeBox(box, mark.line ? "drawn" : mark.kind, view, mark.fit?.room);
    mark.stroke = stroke;
    mark.node.style.transform = `translate(${stroke.x}px,${stroke.y}px)`;
    this.#draw(mark, stroke);
    const tag = (isSame && before && movedAlong(mark.tagBox, before, stroke)) || undefined;
    mark.tagBox = tag && isInside(tag, view) ? tag : tagSpot(stroke, this.#taken(mark), view, coverer());
    mark.tag.style.transform = `translate(${mark.tagBox.x - stroke.x}px,${mark.tagBox.y - stroke.y}px)`;
    return true;
  }

  /** Returns whether the room found earlier still counts. */
  #fit(mark: Mark, view: { width: number; height: number }): boolean {
    const { box, kind, element, part } = mark;
    const key = [box.width, box.height, view.width, view.height].map(Math.round).join() + kind;
    if (mark.fit?.key === key) return true;
    // A part of a chart or a drawn region is what the person has chosen, whatever lies beside it.
    const isMeant = (one: Element) => holds(element, one);
    mark.fit = { key, room: part ? undefined : roomAround(box, FARTHEST, isMeant) };
    return false;
  }

  #taken(mark: Mark): Box[] {
    const others = this.#marks.filter((one) => one !== mark && one.isShown);
    return others.flatMap((one) => (one.tagBox ? [one.tagBox, one.box] : [one.box]));
  }

  #draw(mark: Mark, { width, height }: Box): void {
    const drawn = `${Math.round(width)}x${Math.round(height)}`;
    if (drawn === mark.drawn) return;
    mark.drawn = drawn;
    const line = mark.line?.map(([x, y]): Point => [x * width, y * height]);
    mark.pen.draw(line ? smooth(line) : strokeFor(mark.kind, { width, height }, mark.seed));
  }
}
