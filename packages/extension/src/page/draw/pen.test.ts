/** Tests for the strokes and for where a mark and its number may stand. */
import { describe, expect, test } from "vitest";
import { strokeFor } from "./pen.js";
import { isInView, strokeBox, TAG, tagSpot } from "./place.js";
import { boundsOf, partOf, wholeOf } from "./region.js";

const view = { width: 800, height: 600 };
const box = { x: 100, y: 100, width: 60, height: 20 };

function reach(path: string) {
  const numbers = path.match(/-?\d+\.\d/g)?.map(Number) ?? [];
  const xs = numbers.filter((_, index) => index % 2 === 0);
  const ys = numbers.filter((_, index) => index % 2 === 1);
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
}

describe("strokes", () => {
  test("[DSN-1.a] each kind has a shape of its own", () => {
    const size = { width: 120, height: 40 };
    const [bug, improvement, question] = (["bug", "improvement", "question"] as const).map((kind) =>
      reach(strokeFor(kind, size, 1)),
    );
    expect(bug?.top).toBeLessThan(4);
    expect(bug?.bottom).toBeGreaterThan(36);
    expect(improvement?.top).toBeGreaterThan(28);
    expect(question?.top).toBeGreaterThan(28);
    expect(strokeFor("improvement", size, 1).match(/M/g)).toHaveLength(2);
    expect(strokeFor("question", size, 1).match(/M/g)).toHaveLength(1);
  });

  test("[DSN-1.c] the same mark is always the same stroke, and two marks are not", () => {
    expect(strokeFor("bug", box, 1)).toBe(strokeFor("bug", box, 1));
    expect(strokeFor("bug", box, 1)).not.toBe(strokeFor("bug", box, 2));
  });
});

describe("places", () => {
  test("[CTX-3.c] a mark at the edge stays inside the window with its number", () => {
    const stroke = strokeBox({ x: 760, y: 0, width: 40, height: 20 }, "bug", view);
    expect(stroke.x + stroke.width).toBeLessThanOrEqual(796);
    expect(stroke.y).toBe(4);
    const tag = tagSpot(stroke, [], view);
    expect(tag.x + TAG).toBeLessThanOrEqual(view.width);
    expect(tag.y).toBeGreaterThanOrEqual(2);
  });

  test("[DSN-1.a] a circle stays within 6 px of an icon button and leaves words more room", () => {
    const icon = strokeBox({ x: 100, y: 100, width: 30, height: 30 }, "bug", view);
    expect(icon).toEqual({ x: 94, y: 94, width: 42, height: 42 });
    expect(strokeBox({ x: 100, y: 100, width: 70, height: 20 }, "bug", view)).toEqual({
      x: 84,
      y: 92,
      width: 102,
      height: 36,
    });
  });

  test("[CTX-3.c] a number does not cover the number of a neighbour", () => {
    const stroke = strokeBox(box, "bug", view);
    const first = tagSpot(stroke, [], view);
    const second = tagSpot(stroke, [{ ...first, width: TAG, height: TAG }], view);
    expect(second).not.toEqual(first);
  });

  test("[CTX-3.c] a mark shows only while the middle of its thing does", () => {
    expect(isInView(box, { x: 0, y: 0, width: 800, height: 111 })).toBe(true);
    expect(isInView(box, { x: 0, y: 0, width: 800, height: 109 })).toBe(false);
    expect(isInView({ ...box, width: 0 }, { x: 0, y: 0, ...view })).toBe(false);
  });

  test("[TLK-1.b] a drawn region grows with what it covers", () => {
    const region = boundsOf([
      [120, 110],
      [180, 140],
    ]);
    const outer = { x: 100, y: 100, width: 100, height: 50 };
    const part = partOf(region, outer);
    expect(wholeOf(part, outer)).toEqual(region);
    expect(wholeOf(part, { ...outer, width: 200 })).toEqual({ ...region, x: 140, width: 120 });
  });
});
