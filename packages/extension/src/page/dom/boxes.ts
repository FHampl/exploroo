/** Boxes in the frame's own CSS pixels. */
import type { Box, View } from "@exploroo/protocol";
import { hasOwnText } from "./tree.js";

export const boxFrom = ({ x, y, width, height }: DOMRectReadOnly | Box): Box => ({ x, y, width, height });
export const boxOf = (element: Element): Box => boxFrom(element.getBoundingClientRect());
export const viewNow = (): View => ({ width: innerWidth, height: innerHeight, scale: devicePixelRatio });

export const contains = (box: Box, x: number, y: number) =>
  x >= box.x && y >= box.y && x <= box.x + box.width && y <= box.y + box.height;

export const overlap = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

export const middleOf = (box: Box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });

/** The common part of two boxes. Without one, a box of no size. */
export function intersect(a: Box, b: Box): Box {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const width = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - x);
  const height = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - y);
  return { x, y, width, height };
}

export const isEmpty = (box: Box) => box.width <= 0 || box.height <= 0;

const tenth = (value: number) => Math.round(value * 10) / 10;
export const rounded = (box: Box): Box => ({
  x: tenth(box.x),
  y: tenth(box.y),
  width: tenth(box.width),
  height: tenth(box.height),
});

const BOXED = "button,input,select,textarea,img,svg,canvas,video,iframe,a,label";

/** Where the words are. A paragraph is as wide as its column, but a pen circles the text. */
export function inkOf(element: Element): Box {
  const box = boxOf(element);
  if (element.matches(BOXED) || !hasOwnText(element)) return box;
  const range = document.createRange();
  range.selectNodeContents(element);
  const ink = intersect(box, boxFrom(range.getBoundingClientRect()));
  return isEmpty(ink) ? box : ink;
}
