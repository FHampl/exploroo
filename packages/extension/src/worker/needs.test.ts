/** What the hub is given when it asks: never the picture of another moment. */
import { expect, test, vi } from "vitest";
import { Needs } from "./needs.js";
import { deskWith } from "./testing/desk.js";

vi.mock("./paint.js", () => ({
  cut: async ({ picture }: { picture: Blob }) => ({ data: await picture.text(), width: 1, height: 1 }),
}));

const need = { type: "need", id: "n", kind: "picture", longSide: 1000 } as const;

test("[CTX-3.a] a remark without a picture of its own is told so, and the page of now is not sent", async () => {
  const { desk, pictured, sent } = await deskWith();
  await new Needs(desk).answer({ ...need, remarkId: "earlier" });
  expect(sent).toMatchObject([
    { kind: "missing", remarkId: "earlier", reason: expect.stringMatching(/no picture/i) },
  ]);
  expect(pictured).toEqual([]);
});

test("[CTX-3.a] a remark gets the picture taken with it, also after another one", async () => {
  const { desk, sent, album } = await deskWith();
  album.add("first", desk.camera.shoot(1));
  album.add("second", desk.camera.shoot(2));
  await new Needs(desk).answer({ ...need, remarkId: "first" });
  expect(sent).toMatchObject([
    { kind: "picture", remarkId: "first", data: expect.stringContaining("tab 1") },
  ]);
});

test("[CTX-2.b] asked for no remark in particular, the page of now is shown", async () => {
  const { desk, sent } = await deskWith();
  await new Needs(desk).answer(need);
  expect(sent).toMatchObject([{ kind: "picture", data: expect.stringContaining("tab 2") }]);
});
