/** Where things lie in a picture. */
import { expect, test } from "vitest";
import { cropAround, marksIn, sizeFor } from "./look.js";
import { nextNumber } from "./marks.js";
import { troubleOfAnswer, troubleOfFailure } from "./requests.js";

const VIEW = { width: 1200, height: 800 };

test("[CTX-3.c] a crop holds every mark, has room around it and stays inside the window", () => {
  const box = { x: 1100, y: 700, width: 80, height: 40 };
  const crop = cropAround([box], VIEW);
  expect(crop).toEqual({ x: 580, y: 460, width: 620, height: 340 });
  expect(cropAround([], VIEW)).toEqual({ x: 0, y: 0, ...VIEW });
  expect(cropAround([box, { x: 0, y: 0, width: 5, height: 5 }], VIEW)).toEqual({ x: 0, y: 0, ...VIEW });
});

test("[CTX-3.c] a picture is never longer than asked and never blown up", () => {
  expect(sizeFor({ x: 0, y: 0, ...VIEW }, 2, 1000)).toEqual({ width: 1000, height: 667 });
  expect(sizeFor({ x: 0, y: 0, width: 600, height: 300 }, 1, 1000)).toEqual({ width: 600, height: 300 });
});

test("[CTX-3.c] a mark comes with the places its page has drawn it in, and with where its frame lies", () => {
  const box = { x: 1, y: 2, width: 3, height: 4 };
  const drawn = { stroke: { ...box, x: 0 }, tag: { ...box, y: 9 } };
  const inner = { x: 100, y: 50, scale: 2 };
  const marks = [
    { number: 1, box, shown: true, drawn },
    { number: 2, box, shown: true },
    { number: 3, box, shown: false, drawn },
  ];
  const measured = { origin: "http://a.test", view: { ...VIEW, scale: 1 }, secrets: [], marks, frames: [] };
  const [first, second, ...others] = marksIn({
    view: measured.view,
    frames: [{ frameId: 4, inner, measured }],
    closed: [],
    scroll: { x: 0, y: 0 },
  });
  expect(first).toEqual({
    number: 1,
    box: { x: 102, y: 54, width: 6, height: 8 },
    drawn: { ...drawn, inner },
  });
  expect(second).not.toHaveProperty("drawn");
  expect(others).toEqual([]);
});

test("[TLK-1.b] the number of a removed mark is not given again", () => {
  expect(nextNumber([])).toBe(1);
  expect(nextNumber([{ number: 1 }, { number: 3 }])).toBe(4);
});

test("[CTX-3.b] only failed requests are trouble, and their address has no query values", () => {
  const asked = { method: "GET", url: "http://a.test/x?token=abc#d", timeStamp: 5.4, tabId: 1 };
  expect(troubleOfAnswer({ ...asked, statusCode: 200 })).toBeUndefined();
  const trouble = troubleOfAnswer({ ...asked, statusCode: 500 });
  expect(trouble).toMatchObject({ at: 5, kind: "request", method: "GET", status: 500 });
  expect(JSON.stringify(trouble)).not.toContain("abc");
  expect(troubleOfFailure({ ...asked, error: "net::ERR_ABORTED" })).toBeUndefined();
  expect(troubleOfFailure({ ...asked, error: "net::ERR_FAILED" })?.message).toContain("ERR_FAILED");
});
