/** Where a mark and its number go: around the thing, inside the window, and not on top of another mark. */
import type { Box, Kind } from "@exploroo/protocol";
import { contains, intersect, isEmpty, middleOf, overlap } from "../dom/boxes.js";
import { reachOf } from "./pen.js";

export const TAG = 22;
const EDGE = 4;

/** The stroke's box around `box`, kept inside the window. */
export function strokeBox(box: Box, kind: Kind | "drawn", view: { width: number; height: number }): Box {
  const reach = kind === "drawn" ? { x: 0, y: 0 } : reachOf(kind, box.width);
  const around = {
    x: box.x - reach.x,
    y: box.y - reach.y,
    width: box.width + reach.x * 2,
    height: box.height + reach.y * 2,
  };
  return intersect(around, {
    x: EDGE,
    y: EDGE,
    width: view.width - EDGE * 2,
    height: view.height - EDGE * 2,
  });
}

/** Beside a corner, upper right first. Inside the stroke only when every corner is taken. */
export function tagSpot(
  stroke: Box,
  taken: Box[],
  view: { width: number; height: number },
): { x: number; y: number } {
  const { x, y, width, height } = stroke;
  const right = x + width - 6;
  const left = x - TAG + 6;
  const above = y - TAG + 8;
  const below = y + height - 8;
  const spots = [
    { x: right, y: above },
    { x: right, y: below },
    { x: left, y: above },
    { x: left, y: below },
  ];
  const free = spots.find((spot) => {
    const isInside =
      spot.x >= 2 && spot.y >= 2 && spot.x + TAG <= view.width - 2 && spot.y + TAG <= view.height - 2;
    return isInside && !taken.some((box) => overlap(box, { ...spot, width: TAG, height: TAG }));
  });
  return free ?? { x: Math.min(x + width, view.width) - TAG - 4, y: Math.max(4, y + 4) };
}

/** A mark shows while the middle of its thing is inside everything that clips it. */
export function isInView(box: Box, clip: Box): boolean {
  const { x, y } = middleOf(box);
  return !isEmpty(box) && !isEmpty(clip) && contains(clip, x, y);
}
