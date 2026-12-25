/** A typed remark belongs to the window its panel stands in. */
import { expect, test } from "vitest";
import { Afterwards } from "./after.js";
import type { MarkKeeper } from "./marks.js";
import { deskWith, placeAt, view } from "./testing/desk.js";

const remark = { type: "remark", id: "r" } as const;
const begin = (name: string) =>
  ({ ...remark, phase: "begin", mode: "text", at: 1, place: placeAt(name), view }) as const;
const end = { ...remark, phase: "end", at: 2, text: "Odd" } as const;

test("[CTX-3.a][CTX-1.a] the picture is of the tab beside the panel, not of the one used last", async () => {
  const { desk, pictured } = await deskWith();
  const after = new Afterwards(desk, {} as MarkKeeper);
  after.typed(begin("orders"), 1);
  after.typed(end, 1);
  expect(pictured).toEqual([1]);
});

test("[CTX-3.a] typed beside a page outside the session, no picture of another page is taken", async () => {
  const { desk, pictured, album } = await deskWith();
  const after = new Afterwards(desk, {} as MarkKeeper);
  after.typed(begin("gone"), 7);
  after.typed(end, 7);
  await album.settled("r");
  expect(pictured).toEqual([]);
  expect(album.reason("r")).toMatch(/not in front/);
});
