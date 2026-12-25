/** Proves where the panel lets you capture, and which page a typed remark is sent with. */
import { expect, test } from "vitest";
import { addSite, sendTyped } from "./actions.js";
import { isAllowed } from "./coverage.js";
import { pressTalk, toggleTalk } from "./talk.js";
import { aSession, aState } from "./testing/test-kit.js";

const pageOn = (origin: string) => ({
  place: { origin, address: `${origin}/x`, title: "Elsewhere" },
  view: { width: 800, height: 600, scale: 1 },
});

test.each(["addable", "needs-icon", "nothing"] as const)(
  "[SEC-1.a] on a page that is %s, no key or button opens the microphone",
  (reach) => {
    const { panel, store } = aSession();
    // The site is allowed. The tab is not in the session, so nothing would be heard there.
    panel.page(reach === "addable" ? store.page.value : undefined, reach);
    pressTalk(store, 0);
    toggleTalk(store);
    expect(panel.calls).toEqual([]);
    expect(store.news.value).toContain("Nothing is captured here");
    panel.say(aState("off"));
    expect(store.isOutside.value).toBe(false);
  },
);

test("an allowed site is known however it is written", () => {
  const state = aState("on");
  if (state.type !== "state") throw new Error("not a state");
  const overview = { ...state.overview, sites: ["https://Shop.test/"] };
  expect(isAllowed(overview, "https://shop.test")).toBe(true);
  expect(isAllowed(overview, "https://shop.test.evil")).toBe(false);
});

test("[SEC-1.a] a correction typed on another site carries the last page of the session, never the other one", () => {
  const { panel, store } = aSession();
  panel.page(pageOn("https://mail.example.com"), "addable");
  store.typed.value = "Call it a question.";
  sendTyped(store);
  expect(panel.sent[0]).toMatchObject({ phase: "begin", place: { origin: "http://localhost:3000" } });
});

test("a site that could not be added says so in the words of a running session", async () => {
  const { store } = aSession({ start: "refused", talk: "listening" });
  await addSite(store);
  expect(store.notice.value).toContain("was not added");
});
