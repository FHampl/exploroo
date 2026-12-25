/** Where the session is, as the hub is told. */
import { expect, test } from "vitest";
import { Session, type SessionParts } from "./session.js";
import { deskWith, placeAt, view } from "./testing/desk.js";

async function rig() {
  const parts = await deskWith();
  return { ...parts, session: new Session(parts.desk as unknown as SessionParts) };
}

test("[CTX-1.a] back in another window, the path says so and ends at that page", async () => {
  const { session, sent, memory } = await rig();
  session.use(1);
  session.use(1);
  session.use(99);
  expect(memory.now.session?.currentTab).toBe(1);
  expect(memory.now.session?.last.place).toEqual(placeAt("orders"));
  expect(sent).toMatchObject([
    { type: "journey", steps: [{ kind: "open", place: placeAt("orders") }], trouble: [] },
  ]);
});

test("[SEC-1.a] another site is told at once, and again when steps of the one before come late", async () => {
  const { session, sent } = await rig();
  const place = { origin: "http://b.test", address: "http://b.test/", title: "B" };
  session.moved({ id: 2, place, view });
  session.toldFrom("http://b.test");
  expect(sent).toMatchObject([{ type: "session", action: "start", place }]);
  session.toldFrom("http://a.test");
  expect(sent).toHaveLength(2);
});

test("[SEC-1.a] a tab in the background that moves does not take the session along", async () => {
  const { session, sent, memory } = await rig();
  session.moved({ id: 1, place: { ...placeAt("x"), origin: "http://b.test" }, view });
  expect(memory.now.session?.last.place).toEqual(placeAt("quotes"));
  expect(sent).toEqual([]);
});
