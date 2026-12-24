/** Boxes that are tied to an element, so that a drawn region moves and grows with what it covers. */
import type { Box } from "@exploroo/protocol";
import { boxOf, contains } from "../dom/boxes.js";
import { ancestorsOf } from "../dom/tree.js";
import type { Point } from "./pen.js";

export function boundsOf(points: Point[]): Box {
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(1, Math.max(...xs) - x), height: Math.max(1, Math.max(...ys) - y) };
}

/** The smallest element that holds the whole box. */
export function anchorOf(element: Element, box: Box): Element {
  const holdsAll = (at: Element) => {
    const outer = boxOf(at);
    return contains(outer, box.x, box.y) && contains(outer, box.x + box.width, box.y + box.height);
  };
  return [element, ...ancestorsOf(element)].find(holdsAll) ?? document.documentElement;
}

/** `box` as parts of `outer`, and back. */
export const partOf = (box: Box, outer: Box): Box => ({
  x: (box.x - outer.x) / outer.width,
  y: (box.y - outer.y) / outer.height,
  width: box.width / outer.width,
  height: box.height / outer.height,
});
export const wholeOf = (part: Box, outer: Box): Box => ({
  x: outer.x + part.x * outer.width,
  y: outer.y + part.y * outer.height,
  width: part.width * outer.width,
  height: part.height * outer.height,
});
