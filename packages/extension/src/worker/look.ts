/** One look at a page: every frame's areas and marks, in the coordinates of the window. Pure. */
import type { Box, View } from "@exploroo/protocol";
import type { MeasuredMark, Measurement } from "../wire/from-page.js";
import { hasHeldStill, outOfFrame } from "../wire/rules.js";

/** Where a frame's own 0,0 lies in the picture, and how much larger it is drawn. */
export interface Inner {
  x: number;
  y: number;
  scale: number;
}

export interface SeenFrame {
  frameId: number;
  inner: Inner;
  measured: Measurement;
}

export interface Look {
  view: View;
  frames: SeenFrame[];
  /** Frames nobody can look into. They are painted over whole. */
  closed: Box[];
  /** How far the page is scrolled. */
  scroll: { x: number; y: number };
}

export interface SeenMark {
  number: number;
  box: Box;
  /** Where the page has drawn it, in the coordinates of its frame, and where that frame lies. */
  drawn?: NonNullable<MeasuredMark["drawn"]> & { inner: Inner };
}

/** Everything that must not be seen, in window coordinates. */
export function hiddenIn({ frames, closed }: Look): Box[] {
  return [
    ...frames.flatMap(({ inner, measured }) => measured.secrets.map((box) => outOfFrame(box, inner))),
    ...closed,
  ];
}

export function marksIn({ frames }: Look): SeenMark[] {
  return frames.flatMap(({ inner, measured }) =>
    measured.marks.flatMap(({ number, box, shown, drawn }) =>
      shown ? [{ number, box: outOfFrame(box, inner), ...(drawn && { drawn: { ...drawn, inner } }) }] : [],
    ),
  );
}

const sameInner = (a: Inner, b: Inner) =>
  Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1 && Math.abs(a.scale - b.scale) < 0.001;

/** Whether nothing that matters has moved between two looks. */
export function isSameLook(before: Look, after: Look): boolean {
  if (before.frames.length !== after.frames.length || before.closed.length !== after.closed.length)
    return false;
  return before.frames.every((frame, index) => {
    const now = after.frames[index];
    return (
      now !== undefined &&
      now.frameId === frame.frameId &&
      sameInner(now.inner, frame.inner) &&
      hasHeldStill(frame.measured, now.measured)
    );
  });
}

/** Whether a picture taken at the first look still shows what the second one sees. */
export const showsTheSame = (then: Look, now: Look): boolean =>
  isSameLook(then, now) &&
  Math.abs(then.scroll.x - now.scroll.x) < 1 &&
  Math.abs(then.scroll.y - now.scroll.y) < 1;

const ROOM = 130;
const SMALLEST = { width: 620, height: 340 };

/** The part of the window around the marks, with enough of what they belong to. Without marks the whole window. */
export function cropAround(boxes: readonly Box[], view: Pick<View, "width" | "height">): Box {
  if (boxes.length === 0) return { x: 0, y: 0, width: view.width, height: view.height };
  const left = Math.min(...boxes.map((box) => box.x)) - ROOM;
  const top = Math.min(...boxes.map((box) => box.y)) - ROOM;
  const right = Math.max(...boxes.map((box) => box.x + box.width)) + ROOM;
  const bottom = Math.max(...boxes.map((box) => box.y + box.height)) + ROOM;
  const width = Math.min(view.width, Math.max(SMALLEST.width, right - left));
  const height = Math.min(view.height, Math.max(SMALLEST.height, bottom - top));
  const inside = (at: number, size: number, whole: number) => Math.max(0, Math.min(at, whole - size));
  return {
    x: inside((left + right - width) / 2, width, view.width),
    y: inside((top + bottom - height) / 2, height, view.height),
    width,
    height,
  };
}

/** How large the picture of a crop may be drawn: never larger than it was taken, never longer than asked. */
export function sizeFor(crop: Box, taken: number, longSide: number): { width: number; height: number } {
  const scale = Math.min(taken, longSide / Math.max(crop.width, crop.height));
  return {
    width: Math.max(1, Math.round(crop.width * scale)),
    height: Math.max(1, Math.round(crop.height * scale)),
  };
}
