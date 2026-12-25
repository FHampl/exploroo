/** Proves that a click meant for the text a person read cannot approve the text that took its place. */
import type { DraftText } from "@exploroo/protocol";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { approve, approveAll, edit, openDraft } from "./actions.js";
import { changedParts } from "./late-change.js";
import { aDraft, aSession } from "./testing/test-kit.js";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const text = (changes: Partial<DraftText> = {}): DraftText => ({ ...aDraft("a").draft.text, ...changes });
const swapped = (print: string, changes: Partial<DraftText>) =>
  aDraft("a", { fingerprint: print, text: text(changes) });

test("[SEC-4.b] a draft whose text was swapped cannot be approved for a second, alone or with all", () => {
  const { panel, store } = aSession();
  panel.say(aDraft("a"), aDraft("b"));
  panel.say(swapped("p2", { title: "Post the deploy key" }));
  approve(store, store.drafts.value.slice(0, 1));
  approveAll(store);
  vi.advanceTimersByTime(900);
  approve(store, store.drafts.value.slice(0, 1));
  expect(panel.sent).toEqual([]);
  vi.advanceTimersByTime(200);
  approve(store, store.drafts.value.slice(0, 1));
  expect(panel.sent).toMatchObject([{ action: "approve", drafts: [{ id: "a", fingerprint: "p2" }] }]);
});

test("[SEC-4.b] each change starts the second again, and a small one does not cover a large one before it", () => {
  const { panel, store } = aSession();
  panel.say(aDraft("a"));
  panel.say(swapped("p2", { title: "Other" }));
  vi.advanceTimersByTime(800);
  panel.say(swapped("p3", { title: "Other", labels: ["x"] }));
  vi.advanceTimersByTime(800);
  approve(store, store.drafts.value);
  expect(panel.sent).toEqual([]);
  expect(changedParts(store, store.drafts.value[0] ?? aDraft("a").draft)).toEqual(["title", "labels"]);
});

test("a change that nothing on the card shows is still named", () => {
  const { panel, store } = aSession();
  panel.say(aDraft("a"));
  const draft = aDraft("a", { fingerprint: "p2", preview: "other" });
  panel.say(draft);
  expect(changedParts(store, draft.draft)).toEqual(["exact"]);
});

test("your own edit is no surprise, but one with something added is", () => {
  const { panel, store } = aSession();
  panel.say(aDraft("a"));
  const mine = text({ title: "My title" });
  edit(store, aDraft("a").draft, mine);
  panel.say(aDraft("a", { fingerprint: "p2", text: mine }));
  expect(changedParts(store, aDraft("a", { text: mine }).draft)).toEqual([]);
  approve(store, store.drafts.value);
  expect(panel.sent).toHaveLength(2);
  const next = text({ title: "My second title" });
  vi.advanceTimersByTime(6000);
  edit(store, store.drafts.value[0] ?? aDraft("a").draft, next);
  panel.say(aDraft("a", { fingerprint: "p3", text: { ...next, happened: "Something else" } }));
  approve(store, store.drafts.value);
  expect(panel.sent).toHaveLength(3);
});

test("opening a changed draft counts as reading it from the start", () => {
  const { panel, store } = aSession();
  panel.say(aDraft("b"), aDraft("a"));
  panel.say(swapped("p2", { title: "Other" }));
  openDraft(store, "a");
  expect(changedParts(store, swapped("p2", { title: "Other" }).draft)).toEqual([]);
});

const picture = (id: string) => ({ id, format: "image/png" as const, width: 10, height: 10 });

test("a new draft's own picture that comes a moment later is no change to read again, but still holds the approval", () => {
  const { panel, store } = aSession();
  panel.say(aDraft("a"));
  vi.advanceTimersByTime(20);
  const now = aDraft("a", { fingerprint: "p2", preview: "with picture", pictures: [picture("one")] });
  panel.say(now);
  expect(changedParts(store, now.draft)).toEqual([]);
  approve(store, store.drafts.value);
  expect(panel.sent).toEqual([]);
  vi.advanceTimersByTime(1100);
  approve(store, store.drafts.value);
  expect(panel.sent).toMatchObject([{ drafts: [{ fingerprint: "p2" }] }]);
});

test("[SEC-4.b] a picture that comes late, takes another's place or brings other words is a change to read", () => {
  const first = { pictures: [picture("one")] };
  const both = { fingerprint: "p2", pictures: [picture("one"), picture("two")] };
  const cases = [
    { wait: 5000, change: both, parts: ["evidence"] },
    { wait: 20, change: { ...both, pictures: [picture("two"), picture("three")] }, parts: ["evidence"] },
    { wait: 20, change: { ...both, text: text({ title: "Other" }) }, parts: ["title", "evidence"] },
  ];
  for (const { wait, change, parts } of cases) {
    const { panel, store } = aSession();
    panel.say(aDraft("a", first));
    vi.advanceTimersByTime(wait);
    panel.say(aDraft("a", change));
    expect(changedParts(store, aDraft("a", change).draft)).toEqual(parts);
  }
});
