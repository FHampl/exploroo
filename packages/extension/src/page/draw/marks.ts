/** The numbered pen marks. Each is tied to its element and redrawn only when what it marks has moved. */
import type { Box, Kind } from "@exploroo/protocol";
import type { Measurement } from "../../wire/from-page.js";
import { boxOf, inkOf, intersect, rounded, viewNow } from "../dom/boxes.js";
import { ancestorsOf } from "../dom/tree.js";
import { createPen, type Point, smooth, strokeFor } from "./pen.js";
import { isInView, strokeBox, TAG, tagSpot } from "./place.js";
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
  tagBox?: Box;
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
    return this.#marks.flatMap(({ number, box, isShown }) =>
      number === undefined ? [] : [{ number, box: rounded(box), shown: isShown }],
    );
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
    const stroke = strokeBox(box, mark.line ? "drawn" : mark.kind, view);
    mark.node.style.transform = `translate(${stroke.x}px,${stroke.y}px)`;
    this.#draw(mark, stroke);
    const others = this.#marks.filter((one) => one !== mark && one.isShown);
    const taken = others.flatMap((one) => (one.tagBox ? [one.tagBox, one.box] : [one.box]));
    const spot = tagSpot(stroke, taken, view);
    mark.tagBox = { ...spot, width: TAG, height: TAG };
    mark.tag.style.transform = `translate(${spot.x - stroke.x}px,${spot.y - stroke.y}px)`;
    return true;
  }

  #draw(mark: Mark, { width, height }: Box): void {
    const drawn = `${Math.round(width)}x${Math.round(height)}`;
    if (drawn === mark.drawn) return;
    mark.drawn = drawn;
    const line = mark.line?.map(([x, y]): Point => [x * width, y * height]);
    mark.pen.draw(line ? smooth(line) : strokeFor(mark.kind, { width, height }, mark.seed));
  }
}
