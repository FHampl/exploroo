/** Small decisions both sides of the wire must agree on. Pure, so the worker and the tests share them. */
import type { Box } from "@exploroo/protocol";
import type { Measurement } from "./from-page.js";

/** The built files. The worker registers both at `document_start` in all frames, only for the session's sites. */
export const PAGE_FILES = {
  /** World `ISOLATED`, `matchOriginAsFallback`. Stays registered for allowed sites, asleep while the session is off. */
  layer: "page.js",
  /** World `MAIN`. Register it when a session starts, inject it into the open page too, unregister it at the end. */
  errors: "page-errors.js",
} as const;

/** Most marks one remark can carry, as in the protocol. */
export const MOST_MARKS = 20;

export type EscapeMeans = "throw-away" | "undo-mark" | "stop-pointing" | "nothing";

/** Escape takes back the nearest thing: the spoken remark, then the last mark, then pointing itself. */
export function onEscape(now: { talking: boolean; marks: number; pointing: boolean }): EscapeMeans {
  if (now.talking) return "throw-away";
  if (now.marks > 0) return "undo-mark";
  return now.pointing ? "stop-pointing" : "nothing";
}

/** Marks made before the remark began belong to its first word. */
export function sinceStart(at: number, startedAt: number): number {
  return Math.max(0, at - startedAt);
}

const near = (a: number, b: number) => Math.abs(a - b) < 1;
const sameBox = (a: Box, b: Box) =>
  near(a.x, b.x) && near(a.y, b.y) && near(a.width, b.width) && near(a.height, b.height);
const sameBoxes = (a: Box[], b: Box[]) =>
  a.length === b.length && a.every((box, index) => sameBox(box, b[index] as Box));

/**
 * Measure a frame before and after the capture. When this is false the page moved in between, so the masks may miss:
 * throw the picture away and try again. Frame keys are new every time and do not count.
 */
export function hasHeldStill(before: Measurement, after: Measurement): boolean {
  return (
    before.origin === after.origin &&
    near(before.view.width, after.view.width) &&
    near(before.view.height, after.view.height) &&
    before.view.scale === after.view.scale &&
    sameBoxes(before.secrets, after.secrets) &&
    sameBoxes(
      before.frames.map((frame) => frame.box),
      after.frames.map((frame) => frame.box),
    ) &&
    before.marks.map(({ number, shown }) => `${number}${shown}`).join() ===
      after.marks.map(({ number, shown }) => `${number}${shown}`).join() &&
    sameBoxes(
      before.marks.map((mark) => mark.box),
      after.marks.map((mark) => mark.box),
    )
  );
}

/** A box of a frame, in the coordinates of the frame around it. */
export function outOfFrame(box: Box, inner: { x: number; y: number; scale: number }): Box {
  return {
    x: inner.x + box.x * inner.scale,
    y: inner.y + box.y * inner.scale,
    width: box.width * inner.scale,
    height: box.height * inner.scale,
  };
}
