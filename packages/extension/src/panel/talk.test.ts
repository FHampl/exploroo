/** Proves that the microphone opens and closes exactly when the person says so. */
import { expect, test } from "vitest";
import { throwAwayTalk, toggleTalk } from "./talk.js";
import { aMark, aQuestion, aSession } from "./testing/test-kit.js";

test("[TLK-7.a] one press keeps listening, the next turns it off", () => {
  const { panel, store } = aSession();
  toggleTalk(store);
  expect(panel.calls).toEqual(["talk", "keep-listening"]);
  toggleTalk(store);
  expect(panel.calls).toEqual(["talk", "keep-listening", "stop-talking send"]);
  expect(store.isLatched.value).toBe(false);
});

test("[TLK-1.a] Esc throws the remark away, once", () => {
  const { panel, store } = aSession();
  toggleTalk(store);
  throwAwayTalk(store);
  throwAwayTalk(store);
  expect(panel.calls).toEqual(["talk", "keep-listening", "stop-talking throw-away"]);
});

test("a refused microphone says so and leaves nothing open", async () => {
  const { store } = aSession({ start: "started", talk: "microphone-refused" });
  toggleTalk(store);
  await Promise.resolve();
  expect(store.notice.value).toContain("nothing was recorded");
  expect(store.isLatched.value).toBe(false);
});

test("[ISS-4.a] a spoken remark answers the open question", () => {
  const { panel, store } = aSession();
  panel.say(aQuestion("q"));
  toggleTalk(store);
  expect(panel.calls).toEqual(['talk {"kind":"ask","id":"q"}', "keep-listening"]);
});

test("[TLK-1.b] marks placed before talking leave the typed text and go with the voice", () => {
  const { panel, store } = aSession();
  panel.capture({ mode: "text", startedAt: 1, marks: [aMark(1)], hearing: false });
  expect(store.typed.value).toBe("[1] ");
  toggleTalk(store);
  expect(store.typed.value).toBe("");
});
