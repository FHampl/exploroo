/** Proves how each message from the hub changes what the panel shows. */
import { expect, test } from "vitest";
import { EMPTY, type Model, receive } from "./model.js";
import { exchanges, newsOf, openDrafts } from "./reading.js";
import { aDraft, aQuestion, aReply, aState } from "./testing/test-kit.js";

const after = (...messages: Parameters<typeof receive>[1][]): Model => messages.reduce(receive, EMPTY);

test("[TLK-3.b] words still arriving replace the earlier ones and are not announced", () => {
  const first = aReply("w", "This tot", { from: "you", final: false });
  const model = after(first, aReply("w", "This total", { from: "you", final: false }));
  expect(model.replies.map(({ text }) => text)).toEqual(["This total"]);
  expect(newsOf(EMPTY, model, first)).toBe("");
});

test("a changed draft keeps its place in the list", () => {
  const model = after(aDraft("a"), aDraft("b"), aDraft("a", { fingerprint: "new" }));
  expect(model.drafts.map(({ id, fingerprint }) => [id, fingerprint])).toEqual([
    ["a", "new"],
    ["b", "print-b"],
  ]);
});

test("a dismissed draft leaves", () => {
  expect(after(aDraft("a"), aDraft("a", { status: "dismissed" })).drafts).toEqual([]);
});

test("[ISS-5.c] a stopped session forgets the talk and the logged issues, and keeps every draft that is not logged", () => {
  const model = after(
    aState("on"),
    aReply("1", "Hello"),
    aQuestion("q"),
    aDraft("waits"),
    aDraft("failed", { status: "failed", problem: "No." }),
    aDraft("unknown", { status: "unknown" }),
    aDraft("done", { status: "logged" }),
    aState("off"),
  );
  expect(model.replies).toEqual([]);
  expect(model.asks).toEqual([]);
  expect(model.drafts.map(({ id }) => id)).toEqual(["waits", "failed", "unknown"]);
});

test("a change made while off stays visible when the hub repeats that it is off", () => {
  expect(after(aState("off"), aReply("1", "Renamed."), aState("off")).replies).toHaveLength(1);
});

test("[ISS-4.a] a question closes when the hub says it is no longer open", () => {
  expect(after(aQuestion("q"), aQuestion("q", false)).asks).toEqual([]);
});

test("[SPD-2.a] answers to two remarks stay with their own remark, in any order of arrival", () => {
  const { replies } = after(
    aReply("w1", "one", { from: "you", remarkId: "r1" }),
    aReply("w2", "two", { from: "you", remarkId: "r2" }),
    aReply("a1", "about one", { remarkId: "r1" }),
  );
  expect(exchanges(replies).map(({ you, exploroo }) => [you[0]?.text, exploroo[0]?.text])).toEqual([
    ["one", "about one"],
    ["two", undefined],
  ]);
});

test("[SPD-4.a] a new draft, a failure and a new state are announced once, with what matters", () => {
  const waiting = after(aDraft("a"));
  expect(newsOf(EMPTY, waiting, aDraft("a"))).toBe("New draft, bug: Title a. 1 draft waiting for you.");
  expect(newsOf(waiting, waiting, aDraft("a"))).toBe("");
  const failed = aDraft("a", { status: "failed", problem: "The tracker is read-only." });
  expect(newsOf(waiting, receive(waiting, failed), failed)).toContain(
    "The tracker is read-only. The draft is safe here.",
  );
  expect(newsOf(after(aState("on")), after(aState("thinking")), aState("thinking"))).toBe("thinking");
  expect(openDrafts(waiting)).toHaveLength(1);
});

test("[TLK-1.a] the live words of a remark that was thrown away leave the panel, unannounced", () => {
  const words = aReply("w", "This tot", { from: "you", final: false });
  const gone = aReply("w", "", { gone: true });
  const model = after(words, aReply("other", "Stays"), gone);
  expect(model.replies.map(({ id }) => id)).toEqual(["other"]);
  expect(newsOf(after(words), model, gone)).toBe("");
});

test("[SPD-3.a] only the latest 300 replies are kept, and one still arriving stays in its place", () => {
  const many = Array.from({ length: 305 }, (_, at) => aReply(`r${at}`, "Fine."));
  const model = after(...many, aReply("r304", "Changed."));
  expect(model.replies).toHaveLength(300);
  expect(model.replies[0]?.id).toBe("r5");
  expect(model.replies.at(-1)?.text).toBe("Changed.");
});
