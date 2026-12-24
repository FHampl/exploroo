/** Proves where the panel lets you capture, and which page a typed remark is sent with. */
import { expect, test } from "vitest";
import { addSite, sendTyped } from "./actions.js";
import { pressTalk, toggleTalk } from "./talk.js";
import { aSession, aState } from "./test-kit.js";

const pageOn = (origin: string) => ({
  place: { origin, address: `${origin}/x`, title: "Elsewhere" },
  view: { width: 800, height: 600, scale: 1 },
});

test("[SEC-1.a] on another site or a page the browser hides, no key or button opens the microphone", () => {
  const { panel, store } = aSession();
  for (const page of [undefined, pageOn("https://mail.example.com")]) {
    panel.page(page);
    expect(store.isOutside.value).toBe(true);
    pressTalk(store, 0);
    toggleTalk(store);
  }
  expect(panel.calls).toEqual([]);
  expect(store.news.value).toContain("Nothing is captured here");
});

test("[SEC-1.a] an allowed site is inside however it is written, and nothing is outside while off", () => {
  const { panel, store } = aSession();
  const state = aState("on");
  if (state.type !== "state") throw new Error("not a state");
  panel.say({ ...state, overview: { ...state.overview, sites: ["https://Shop.test/"] } });
  panel.page(pageOn("https://shop.test"));
  expect(store.isOutside.value).toBe(false);
  panel.page(undefined);
  panel.say(aState("off"));
  expect(store.isOutside.value).toBe(false);
});

test("[SEC-1.a] a correction typed on another site carries the last page of the session, never the other one", () => {
  const { panel, store } = aSession();
  panel.page(pageOn("https://mail.example.com"));
  store.typed.value = "Call it a question.";
  sendTyped(store);
  expect(panel.sent[0]).toMatchObject({ phase: "begin", place: { origin: "http://localhost:3000" } });
});

test("a site that could not be added says so in the words of a running session", async () => {
  const { store } = aSession({ start: "refused", talk: "listening" });
  await addSite(store);
  expect(store.notice.value).toContain("was not added");
});
