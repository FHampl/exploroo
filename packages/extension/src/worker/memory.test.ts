/** What survives a stopped worker. */
import { expect, test } from "vitest";
import { Memory } from "./memory.js";
import { fakeStore, twoTabs } from "./testing/desk.js";

const capture = { mode: "text", key: "r", startedAt: 1, marks: [], spots: [], hearing: false } as const;

test("[SPD-3.c] the session and the open remark are there again, and only a fresh start counts as new", async () => {
  const store = fakeStore();
  const first = new Memory(store as never, () => undefined);
  await first.ready;
  expect(first.isNew).toBe(true);
  first.change({ session: twoTabs(), capture: { ...capture, marks: [], spots: [] } });
  // A late answer about a remark that is over changes nothing.
  first.changeCapture("another", { hearing: true });
  const second = new Memory(store as never, () => undefined);
  await second.ready;
  expect(second.isNew).toBe(false);
  expect(second.now.session).toEqual(twoTabs());
  expect(second.now.capture).toMatchObject({ key: "r", hearing: false });
});
