/** What the page shows under an area, so that nothing of the layer lies over words the person may be talking about. */
import type { Box } from "@exploroo/protocol";
import { boxOf, intersect, isEmpty, overlap } from "../dom/boxes.js";
import { shadowOf } from "../dom/tree.js";
import type { Cost, Room } from "./place.js";

/** Lower than a line and narrower than most words. A shorter word is found through the element around it. */
const STEP = { x: 16, y: 10 };
/** Longer than this a text counts as filling its element. Measuring every line of it would cost the app time. */
const LONGEST = 3000;
const PICTURES = "img,svg,canvas,video,iframe,input,select,textarea";
/** The box of a line is higher than its letters. */
const AIR = 0.12;

/** Neighbouring points mostly hit the same element, and only a new one is looked into. */
function deepestAt(x: number, y: number, known: ReadonlySet<Element>): Element | null {
  let found = document.elementFromPoint(x, y);
  if (found && known.has(found)) return null;
  for (let root = found && shadowOf(found); root; root = found && shadowOf(found)) {
    const inner = root.elementFromPoint(x, y);
    if (!inner || inner === found || inner.getRootNode() !== root) break;
    found = inner;
  }
  return found instanceof SVGElement ? (found.ownerSVGElement ?? found) : found;
}

function linesOf(text: Text): Box[] {
  const range = document.createRange();
  range.selectNodeContents(text);
  return Array.from(range.getClientRects(), ({ x, y, width, height }) => ({
    x,
    y: y + height * AIR,
    width,
    height: height * (1 - 2 * AIR),
  }));
}

/** The words and pictures of an element itself, without those of its children. */
function contentOf(element: Element): Box[] {
  if (element.matches(PICTURES)) return [boxOf(element)];
  const texts = Array.from(element.childNodes).filter(
    (node): node is Text => node instanceof Text && node.data.trim() !== "",
  );
  const size = texts.reduce((sum, { data }) => sum + data.length, 0);
  return size > LONGEST ? [boxOf(element)] : texts.flatMap(linesOf);
}

const steps = (from: number, size: number, step: number) => {
  const count = Math.max(1, Math.ceil(size / step));
  return Array.from({ length: count + 1 }, (_, index) => from + (index / count) * size);
};

function elementsUnder(area: Box): Set<Element> {
  const found = new Set<Element>();
  for (const y of steps(area.y, area.height, STEP.y))
    for (const x of steps(area.x, area.width, STEP.x)) {
      const element = deepestAt(x, y, found);
      if (element) found.add(element);
    }
  return found;
}

/** Answers how much of the page's content an area would cover. For one decision only, because the page changes. */
export function coverer(): Cost {
  const known = new Map<Element, Box[]>();
  const content = (element: Element) => {
    const boxes = known.get(element) ?? contentOf(element);
    known.set(element, boxes);
    return boxes;
  };
  const coveredBy = (elements: Iterable<Element>, area: Box) => {
    let covered = 0;
    for (const element of elements)
      for (const box of content(element)) {
        const { width, height } = intersect(box, area);
        covered += width * height;
      }
    return covered;
  };
  // What is known from an earlier spot may already be too much, and then the page is not asked again.
  return (area, enough = Number.POSITIVE_INFINITY) => {
    const already = coveredBy(known.keys(), area);
    return already >= enough ? already : coveredBy(elementsUnder(area), area);
  };
}

const endOf = ({ x, y, width, height }: Box) => ({ right: x + width, bottom: y + height });

/** On which side of `box` the other one lies, and how far away. A corner is free, because a circle is round. */
function besides(box: Box, other: Box): { side: keyof Room; gap: number } | undefined {
  const [here, there] = [endOf(box), endOf(other)];
  if (other.y < here.bottom && there.bottom > box.y)
    return other.x < box.x
      ? { side: "left", gap: box.x - there.right }
      : { side: "right", gap: other.x - here.right };
  if (other.x >= here.right || there.right <= box.x) return undefined;
  return other.y < box.y
    ? { side: "top", gap: box.y - there.bottom }
    : { side: "bottom", gap: other.y - here.bottom };
}

/** How far a stroke may go from `box` on each side before it meets words that are not meant. */
export function roomAround(box: Box, most: number, isMeant: (element: Element) => boolean): Room {
  const room = { left: most, right: most, top: most, bottom: most };
  const size = { width: box.width + 2 * most, height: box.height + 2 * most };
  const others = [...elementsUnder({ x: box.x - most, y: box.y - most, ...size })]
    .filter((element) => !isMeant(element))
    .flatMap(contentOf);
  for (const other of others) {
    const found = isEmpty(other) || overlap(other, box) ? undefined : besides(box, other);
    if (found) room[found.side] = Math.min(room[found.side], found.gap);
  }
  return room;
}
