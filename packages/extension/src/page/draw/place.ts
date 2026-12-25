/** Where a mark and its number go: around the thing, inside the window, and not on top of another mark. */
import type { Box, Kind } from "@exploroo/protocol";
import { contains, intersect, isEmpty, middleOf, overlap } from "../dom/boxes.js";
import { reachOf } from "./pen.js";

export const TAG = 22;
const EDGE = 4;

interface Size {
  width: number;
  height: number;
}

/** Free space on each side of a thing. */
export interface Room {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** The stroke is not a thin line and does not run quite straight. */
const STROKE = 5;
/** Closer than this it would lie on the thing itself. */
const CLOSEST = 2;

/** The stroke's box around `box`, kept inside the window and, where there is little room, off its neighbours. */
export function strokeBox(box: Box, kind: Kind | "drawn", view: Size, room?: Room): Box {
  const reach = kind === "drawn" ? { x: 0, y: 0 } : reachOf(kind, box.width);
  const upTo = (wanted: number, free = Number.POSITIVE_INFINITY) =>
    Math.min(wanted, Math.max(CLOSEST, free - STROKE));
  const left = upTo(reach.x, room?.left);
  const top = upTo(reach.y, room?.top);
  const around = {
    x: box.x - left,
    y: box.y - top,
    width: box.width + left + upTo(reach.x, room?.right),
    height: box.height + top + upTo(reach.y, room?.bottom),
  };
  return intersect(around, {
    x: EDGE,
    y: EDGE,
    width: view.width - EDGE * 2,
    height: view.height - EDGE * 2,
  });
}

export const isInside = ({ x, y, width, height }: Box, view: Size) =>
  x >= 2 && y >= 2 && x + width <= view.width - 2 && y + height <= view.height - 2;

/** How much an area would cover. Need not be exact once it is `enough` to rule the area out. */
export type Cost = (area: Box, enough?: number) => number;

/** The first spot that covers nothing, or else the one that covers least. */
export function leastCovering(spots: Box[], cost: Cost): Box | undefined {
  let best: Box | undefined;
  let least = Number.POSITIVE_INFINITY;
  for (const spot of spots) {
    const covered = cost(spot, least);
    if (covered >= least) continue;
    best = spot;
    least = covered;
    if (covered === 0) break;
  }
  return best;
}

/** Beside a corner, upper right first, or beside a side. Inside the stroke only when all of them are taken. */
export function tagSpot(stroke: Box, taken: Box[], view: Size, cost: Cost = () => 0): Box {
  const { x, y, width, height } = stroke;
  const [right, left] = [x + width - 6, x - TAG + 6];
  const [above, below] = [y - TAG + 8, y + height - 8];
  const [center, middle] = [x + (width - TAG) / 2, y + (height - TAG) / 2];
  const spots = [
    [right, above],
    [right, below],
    [left, above],
    [left, below],
    [x + width + 2, middle],
    [x - TAG - 2, middle],
    [center, y - TAG - 1],
    [center, y + height + 1],
  ].map(([at = 0, down = 0]) => ({ x: at, y: down, width: TAG, height: TAG }));
  const free = spots.filter((spot) => isInside(spot, view) && !taken.some((box) => overlap(box, spot)));
  const inside = { x: Math.min(x + width, view.width) - TAG - 4, y: Math.max(4, y + 4) };
  return leastCovering(free, cost) ?? { ...inside, width: TAG, height: TAG };
}

/** Where a name of this size may stand beside an outline, the usual place first. */
export function nameSpot(outline: Box, size: Size, view: Size, cost: Cost): Box {
  const { x, y, width, height } = outline;
  const within = (at: number) => Math.max(2, Math.min(at, view.width - size.width - 2));
  const [below, above] = [y + height + 3, y - 3 - size.height];
  const [end, middle] = [x + width - size.width, y + (height - size.height) / 2];
  const spots = [
    [within(x), below],
    [within(x), above],
    [within(end), below],
    [within(end), above],
    [x + width + 3, middle],
    [x - 3 - size.width, middle],
  ].map(([at = 0, down = 0]) => ({ x: at, y: down, ...size }));
  const possible = spots.filter((spot) => isInside(spot, view));
  // Inside only when there is no room outside, or it would lie on the very thing it names.
  const inside = { x: within(x + 3), y: Math.max(2, Math.min(y + height, view.height) - size.height - 3) };
  return leastCovering(possible, cost) ?? { ...inside, ...size };
}

/** A mark shows while the middle of its thing is inside everything that clips it. */
export function isInView(box: Box, clip: Box): boolean {
  const { x, y } = middleOf(box);
  return !isEmpty(box) && !isEmpty(clip) && contains(clip, x, y);
}
