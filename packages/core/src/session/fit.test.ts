/** No message may be larger than a browser takes, and a draft never loses its text to fit. */
import { type FromHub, LARGEST_TO_BROWSER } from "@exploroo/protocol";
import { expect, test } from "vitest";
import { sampleDraft } from "../delivery/testing/sample-draft.js";
import { fitForSurface } from "./fit.js";

const bytes = (message: FromHub | undefined) => new TextEncoder().encode(JSON.stringify(message)).length;
const thumbnail = `data:image/jpeg;base64,${"A".repeat(59_000)}`;
const place = {
  origin: "https://shop.test",
  address: `https://shop.test/${"a".repeat(900)}`,
  title: "Order",
};

function heavyDraft(pictures: number, steps: number) {
  return sampleDraft({
    pictures: Array.from({ length: pictures }, (_, at) => ({
      id: `p${at}`,
      format: "image/png" as const,
      width: 10,
      height: 10,
      thumbnail,
    })),
    path: Array.from({ length: steps }, (_, at) => ({ at, kind: "click" as const, place })),
    words: Array.from({ length: 40 }, () => ({ text: "w".repeat(8000), spoken: false, marks: [] })),
  });
}

test("[SPD-3.a] a draft that fits is sent as it is", () => {
  const message: FromHub = { type: "draft", draft: heavyDraft(2, 10) };
  expect(fitForSurface(message)).toBe(message);
});

test("[SPD-3.a] a draft too large for the browser gives up thumbnails, the newest first, and nothing else", () => {
  const draft = heavyDraft(10, 200);
  const message: FromHub = { type: "draft", draft };
  expect(bytes(message)).toBeGreaterThan(LARGEST_TO_BROWSER);
  const fitted = fitForSurface(message);
  expect(bytes(fitted)).toBeLessThanOrEqual(LARGEST_TO_BROWSER);
  if (fitted?.type !== "draft") throw new Error("a draft was expected");
  const kept = fitted.draft.pictures.map((picture) => picture.thumbnail !== undefined);
  expect(kept.filter(Boolean).length).toBeGreaterThan(0);
  expect(kept.filter(Boolean).length).toBeLessThan(10);
  // Those that stay are the oldest, and every picture is still named.
  expect(kept.indexOf(false)).toBe(kept.filter(Boolean).length);
  expect(fitted.draft).toEqual({ ...draft, pictures: fitted.draft.pictures });
  expect(fitted.draft.pictures.map(({ id }) => id)).toEqual(draft.pictures.map(({ id }) => id));
});

test("[SPD-3.a] characters that take three bytes are counted as bytes, not as characters", () => {
  const words = [{ text: "€".repeat(8000), spoken: false, marks: [] }];
  const draft = sampleDraft({
    ...heavyDraft(10, 0),
    words: Array.from({ length: 30 }, () => words[0] ?? words[0]!),
  });
  const message: FromHub = { type: "draft", draft };
  expect(JSON.stringify(message).length).toBeLessThan(LARGEST_TO_BROWSER);
  expect(bytes(message)).toBeGreaterThan(LARGEST_TO_BROWSER);
  expect(bytes(fitForSurface(message))).toBeLessThanOrEqual(LARGEST_TO_BROWSER);
});

test("[SPD-3.a] what cannot be made to fit is not sent at all", () => {
  const draft = sampleDraft({
    words: Array.from({ length: 200 }, () => ({ text: "w".repeat(8000), spoken: false, marks: [] })),
  });
  expect(fitForSurface({ type: "draft", draft })).toBeUndefined();
});
