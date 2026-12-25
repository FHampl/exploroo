/** Proves that what a person does becomes exactly the right protocol message, once. */
import { FromSurface } from "@exploroo/protocol";
import { afterEach, expect, test, vi } from "vitest";
import {
  approve,
  approveAll,
  change,
  clearTyped,
  correctDraft,
  dismiss,
  edit,
  forget,
  installVoice,
  merge,
  openDraft,
  removeMark,
  retry,
  sayNew,
  sendTyped,
  start,
} from "./actions.js";
import { markSeen } from "./first-look.js";
import { issueChanges } from "./settings/issue-words.js";
import { aDraft, aMark, aQuestion, aReply, aSession, aState } from "./testing/test-kit.js";

afterEach(() => vi.useRealTimers());

test("[SEC-4.b] an approval names the fingerprint that was shown, not a newer one", () => {
  vi.useFakeTimers();
  const { panel, store } = aSession();
  panel.say(aDraft("a"));
  const shown = store.drafts.value;
  panel.say(aDraft("a", { fingerprint: "changed-meanwhile" }));
  vi.advanceTimersByTime(1100);
  approve(store, shown);
  expect(panel.sent).toEqual([
    { type: "decision", action: "approve", drafts: [{ id: "a", fingerprint: "print-a" }] },
  ]);
});

test("[ISS-5.d] a second click before the hub answers sends nothing", () => {
  const { panel, store } = aSession();
  panel.say(aDraft("a"));
  approve(store, store.drafts.value);
  approve(store, store.drafts.value);
  dismiss(store, ["a"]);
  expect(panel.sent).toHaveLength(1);
  panel.say(aDraft("a", { status: "failed" }));
  approve(store, store.drafts.value);
  expect(panel.sent).toHaveLength(2);
});

test("[ISS-5.d] approving all leaves out a draft whose outcome is unknown", () => {
  const { panel, store } = aSession();
  panel.say(
    aDraft("a"),
    aDraft("b", { status: "unknown" }),
    aDraft("c", { status: "failed" }),
    aDraft("d", { status: "sending" }),
  );
  approveAll(store);
  expect(panel.sent[0]).toMatchObject({ drafts: [{ id: "a" }, { id: "c" }] });
});

test("nothing is decided while the connection is lost", () => {
  const { panel, store } = aSession();
  panel.say(aDraft("a"));
  panel.status("lost");
  approve(store, store.drafts.value);
  change(store, [{ path: ["ai"], value: "codex" }]);
  expect(panel.sent).toEqual([]);
  expect(store.selected.value?.id).toBe("a");
});

test("[ISS-5.a] edit and merge send what the protocol accepts, and an unchanged edit sends nothing", () => {
  const { panel, store } = aSession();
  panel.say(aDraft("a"), aDraft("b"));
  const [draft] = store.drafts.value;
  if (!draft) throw new Error("no draft");
  edit(store, draft, { ...draft.text });
  expect(panel.sent).toEqual([]);
  edit(store, draft, { ...draft.text, title: "A better title" });
  panel.say(aDraft("a", { fingerprint: "2" }));
  merge(store, ["a", "b"]);
  expect(panel.sent.map((message) => FromSurface.safeParse(message).success)).toEqual([true, true]);
});

test("[TLK-1.b] [TLK-1.c] a typed remark carries its marks where the caret was", () => {
  const { panel, store } = aSession();
  store.typed.value = "The total is wrong";
  store.caret.at = "The total".length;
  panel.capture({ mode: "text", startedAt: 5, marks: [aMark(1)], hearing: false });
  expect(store.typed.value).toBe("The total [1] is wrong");
  sendTyped(store);
  expect(panel.sent.map((message) => FromSurface.safeParse(message).success)).toEqual([true, true, true]);
  expect(panel.sent.map((message) => message.type === "remark" && message.phase)).toEqual([
    "begin",
    "mark",
    "end",
  ]);
  expect(panel.sent[2]).toMatchObject({ text: "The total [1] is wrong" });
  expect(store.typed.value).toBe("");
  expect(panel.calls).toContain("clear-marks");
});

test("[TLK-1.b] a removed mark leaves the text and the page", () => {
  const { panel, store } = aSession();
  panel.capture({ mode: "text", startedAt: 5, marks: [aMark(1), aMark(2)], hearing: false });
  removeMark(store, 1);
  expect(store.typed.value).toBe("[2] ");
  expect(store.capture.value?.marks.map(({ number }) => number)).toEqual([2]);
  clearTyped(store);
});

const typedAbout = (session: ReturnType<typeof aSession>, text: string) => {
  const { panel, store } = session;
  store.typed.value = text;
  const already = panel.sent.length;
  sendTyped(store);
  const begin = panel.sent[already];
  return begin?.type === "remark" && begin.phase === "begin" ? begin.about : "nothing sent";
};

test("[ISS-5.a] a draft that opened by itself is not corrected by the next remark, one the person opened is, once", () => {
  const session = aSession();
  session.panel.say(aDraft("a"), aDraft("b"));
  expect(session.store.selectedId.value).toBe("a");
  expect(typedAbout(session, "Save is grey")).toBeUndefined();
  openDraft(session.store, "b");
  expect(typedAbout(session, "no, I meant the label")).toEqual({ kind: "draft", id: "b" });
  expect(typedAbout(session, "and the footer is cut off")).toBeUndefined();
});

test("[ISS-5.a] the person switches between correcting the draft and a new remark while typing", () => {
  const session = aSession();
  session.panel.say(aDraft("a"));
  correctDraft(session.store);
  expect(typedAbout(session, "the label")).toEqual({ kind: "draft", id: "a" });
  correctDraft(session.store);
  sayNew(session.store);
  expect(typedAbout(session, "something else")).toBeUndefined();
});

test("[ISS-5.a] looking at a draft halfway through a remark does not make the remark a correction", () => {
  const session = aSession();
  session.panel.say(aDraft("a"), aDraft("b"));
  session.store.typed.value = "The footer is";
  openDraft(session.store, "b");
  expect(typedAbout(session, "The footer is cut off")).toBeUndefined();
});

test("[ISS-5.a] a draft that comes back by itself after an approval is no longer the one to correct", () => {
  const session = aSession();
  session.panel.say(aDraft("a"));
  openDraft(session.store, "a");
  approve(session.store, session.store.drafts.value);
  session.panel.say(aDraft("a", { status: "failed" }));
  expect(session.store.selectedId.value).toBe("a");
  expect(typedAbout(session, "the next thing")).toBeUndefined();
});

test("[ISS-4.a] typed text answers the open question first", () => {
  const { panel, store } = aSession();
  panel.say(aDraft("a"), aQuestion("q"));
  store.typed.value = "the first one";
  sendTyped(store);
  expect(panel.sent[0]).toMatchObject({ about: { kind: "ask", id: "q" } });
});

test("a later draft never takes the place of the one being read, and a failed one comes back when nothing is", () => {
  const { panel, store } = aSession();
  panel.say(aDraft("a"), aDraft("b"));
  expect(store.selectedId.value).toBe("a");
  openDraft(store, "b");
  approve(store, store.drafts.value.slice(1));
  expect(store.selected.value).toBeUndefined();
  panel.say(aDraft("b", { status: "failed", problem: "Refused." }));
  expect(store.selectedId.value).toBe("b");
});

test("a stopped session drops the half-typed remark with it", () => {
  const { panel, store } = aSession();
  panel.say(aReply("1", "Hello"));
  store.typed.value = "half a rem";
  panel.say(aState("off"));
  expect(store.typed.value).toBe("");
});

test("[SEC-1.a] a refused site says that nothing started", async () => {
  const { store } = aSession({ start: "refused", talk: "listening" });
  await start(store);
  expect(store.notice.value).toContain("nothing started");
  expect(store.isStarting.value).toBe(false);
});

test("[SEC-4.a] approving all leaves out the first issue to a place until its exact text was seen", () => {
  vi.useFakeTimers();
  const { panel, store } = aSession();
  panel.say(aDraft("a"), aDraft("first", { firstHere: true, preview: "exact" }));
  approveAll(store);
  expect(panel.sent).toMatchObject([{ drafts: [{ id: "a" }] }]);
  for (const draft of store.drafts.value) markSeen(store, draft);
  panel.say(aDraft("first", { firstHere: true, preview: "other", fingerprint: "edited" }));
  vi.advanceTimersByTime(1100);
  approveAll(store);
  expect(panel.sent).toHaveLength(1);
  for (const draft of store.drafts.value) markSeen(store, draft);
  approveAll(store);
  expect(panel.sent[1]).toMatchObject({ drafts: [{ id: "first", fingerprint: "edited" }] });
});

test("the voice download is asked for once, until the hub answers", () => {
  const { panel, store } = aSession();
  installVoice(store);
  installVoice(store);
  expect(panel.sent).toEqual([{ type: "decision", action: "install-voice" }]);
  panel.say(aState("on"));
  installVoice(store);
  expect(panel.sent).toHaveLength(2);
});

test("[CUS-2.a] settings send only what differs, and emptied labels are removed", () => {
  const now = {
    words: { bug: "bug", improvement: "improvement", question: "question" },
    priority: { bug: "high", improvement: "normal", question: "low" },
    labels: { bug: ["a", "b"], improvement: [], question: [] },
  } as const;
  const form: Record<string, string> = {
    "bug-word": "defect",
    "bug-priority": "high",
    "bug-labels": "",
    "improvement-word": "improvement",
    "improvement-priority": "low",
    "question-word": "",
    "question-priority": "low",
  };
  const defaults = { ...now, labels: { bug: ["a", "b"], improvement: [], question: [] } };
  expect(issueChanges((name) => form[name] ?? "", defaults)).toEqual([
    { path: ["issue", "words", "bug"], value: "defect" },
    { path: ["issue", "labels", "bug"], value: [] },
    { path: ["issue", "priority", "improvement"], value: "low" },
  ]);
});

test("[ISS-5.c] a draft whose approval got only a problem reply can be approved again after a few seconds", () => {
  vi.useFakeTimers();
  const { panel, store } = aSession();
  panel.say(aDraft("a"));
  approve(store, store.drafts.value);
  panel.say(aReply("p", "That draft changed since you saw it.", { problem: true }));
  approve(store, store.drafts.value);
  expect(panel.sent).toHaveLength(1);
  vi.advanceTimersByTime(6000);
  approve(store, store.drafts.value);
  expect(panel.sent).toHaveLength(2);
});

test("[ISS-5.d] an earlier wait does not cut a later one short", () => {
  vi.useFakeTimers();
  const { panel, store } = aSession();
  panel.say(aDraft("a"));
  approve(store, store.drafts.value);
  vi.advanceTimersByTime(4000);
  panel.say(aDraft("a", { status: "failed" }));
  approve(store, store.drafts.value);
  vi.advanceTimersByTime(3000);
  expect(store.busy.value.has("a")).toBe(true);
});

test("[CHO-1.d] a kept remark is thrown away once, and not retried on the way", () => {
  const { panel, store } = aSession();
  panel.say(aReply("p", "Your AI is signed out.", { problem: true, remarkId: "r1" }));
  forget(store, "p", "r1");
  retry(store, "p", "r1");
  expect(panel.sent).toEqual([{ type: "decision", action: "forget", remarkId: "r1" }]);
});
