/** Proves that the microphone opens and closes exactly when the person says so. */
import { expect, test } from "vitest";
import { pressTalk, releaseTalk, throwAwayTalk, toggleTalk } from "./talk.js";
import { aMark, aQuestion, aSession } from "./testing/test-kit.js";

test("[TLK-1.a] holding records and releasing sends", () => {
  const { panel, store } = aSession();
  pressTalk(store, 0);
  releaseTalk(store, 2000);
  expect(panel.calls).toEqual(["talk", "stop-talking send"]);
});

test("[TLK-1.a] Esc throws the remark away, and the release after it sends nothing", () => {
  const { panel, store } = aSession();
  pressTalk(store, 0);
  throwAwayTalk(store);
  releaseTalk(store, 2000);
  expect(panel.calls).toEqual(["talk", "stop-talking throw-away"]);
  throwAwayTalk(store);
  expect(panel.calls).toHaveLength(2);
});

test("[TLK-7.a] a short tap keeps listening until the next press", () => {
  const { panel, store } = aSession();
  pressTalk(store, 0);
  releaseTalk(store, 100);
  expect(panel.calls).toEqual(["talk", "keep-listening"]);
  pressTalk(store, 3000);
  releaseTalk(store, 3100);
  expect(panel.calls).toEqual(["talk", "keep-listening", "stop-talking send"]);
  expect(store.isLatched.value).toBe(false);
});

test("a click from assistive technology starts and then sends", () => {
  const { panel, store } = aSession();
  toggleTalk(store);
  toggleTalk(store);
  expect(panel.calls).toEqual(["talk", "keep-listening", "stop-talking send"]);
});

test("a refused microphone says so and leaves nothing open", async () => {
  const { store } = aSession({ start: "started", talk: "microphone-refused" });
  pressTalk(store, 0);
  await Promise.resolve();
  expect(store.notice.value).toContain("nothing was recorded");
  expect(store.press.at).toBeUndefined();
});

test("[ISS-4.a] a spoken remark answers the open question", () => {
  const { panel, store } = aSession();
  panel.say(aQuestion("q"));
  pressTalk(store, 0);
  expect(panel.calls).toEqual(['talk {"kind":"ask","id":"q"}']);
});

test("[TLK-1.b] marks placed before talking leave the typed text and go with the voice", () => {
  const { panel, store } = aSession();
  panel.capture({ mode: "text", startedAt: 1, marks: [aMark(1)], hearing: false });
  expect(store.typed.value).toBe("[1] ");
  pressTalk(store, 0);
  expect(store.typed.value).toBe("");
});
