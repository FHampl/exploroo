/** A click the hub may not have heard: carried out once, or told plainly, and never twice. */
import type { Decision, Draft, DraftStatus, FromHub, ReplyMessage } from "@exploroo/protocol";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Decisions } from "./decisions.js";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const draft = (id: string, fingerprint: string, status: DraftStatus = "waiting"): FromHub => ({
  type: "draft",
  draft: { id, fingerprint, status } as Draft,
});
const question = (title: string, open = true) =>
  ({ type: "ask", id: "q", kind: "change", title, why: "", open, changes: [] }) as unknown as FromHub;
const approve = (...ids: string[]): Decision => ({
  type: "decision",
  action: "approve",
  drafts: ids.map((id) => ({ id, fingerprint: "f1" })),
});

/** Two drafts and a question are on the desk of a hub that is connected. */
function rig() {
  const sent: Decision[] = [];
  const told: ReplyMessage[] = [];
  const decisions = new Decisions({
    send: (decision) => void sent.push(decision),
    tell: (reply) => void told.push(reply),
  });
  decisions.connected();
  for (const message of [draft("a", "f1"), draft("b", "f1"), question("Q")]) decisions.heard(message);
  const again = (...messages: FromHub[]) => {
    decisions.lost();
    decisions.connected();
    for (const message of messages) decisions.heard(message);
  };
  return { decisions, sent, told, again };
}

test("[ISS-5.d][SPD-3.c] an approval the hub never answered is sent once more, and no third time", () => {
  const { decisions, sent, told, again } = rig();
  decisions.made(approve("a", "b"));
  again(draft("a", "f1"), draft("b", "f1"));
  again(draft("a", "f1"));
  expect(sent).toEqual([approve("a"), approve("b")]);
  expect(told).toMatchObject([{ text: expect.stringMatching(/not carried out.*waiting/) }]);
});

test("[ISS-5.d] sent once more and then on its way when the hub died again: nothing false is said", () => {
  const { decisions, sent, told, again } = rig();
  decisions.made(approve("a"));
  again(draft("a", "f1"));
  again(draft("a", "f1", "unknown"));
  vi.advanceTimersByTime(60_000);
  expect(sent).toHaveLength(1);
  expect(told).toEqual([]);
});

test("[SEC-4.b] an approval of a draft that is another one by now is not sent, and that is said", () => {
  const { decisions, sent, told, again } = rig();
  decisions.made(approve("a"));
  again(draft("a", "f2"));
  expect(sent).toEqual([]);
  expect(told).toMatchObject([{ from: "exploroo", problem: true }]);
});

test.each<DraftStatus>(["unknown", "logged"])(
  "[ISS-5.d] a draft that comes back as %s has been on its way, so its approval is never sent again",
  (status) => {
    const { decisions, sent, told, again } = rig();
    decisions.made(approve("a"));
    // The same fingerprint: a crash in a second attempt gives the draft back exactly as it was before.
    again(draft("a", "f1", status));
    again(draft("a", "f1"));
    vi.advanceTimersByTime(60_000);
    expect([sent, told]).toEqual([[], []]);
  },
);

test("[ISS-5.d][SPD-3.c] on its way and then waiting again after a crash: the call never left, so it is made", () => {
  const { decisions, sent, told, again } = rig();
  decisions.made(approve("a"));
  decisions.heard(draft("a", "f1", "sending"));
  again(draft("a", "f1"));
  expect([sent, told]).toEqual([[approve("a")], []]);
});

test("[ISS-5.d] a dead line that nobody notices for a minute does not hide that the approval was lost", () => {
  const { decisions, sent, told, again } = rig();
  decisions.made(approve("a"));
  vi.advanceTimersByTime(60_000);
  again(draft("a", "f1"));
  expect(sent).toEqual([]);
  expect(told).toHaveLength(1);
});

test.each<Decision>([approve("a"), { type: "decision", action: "dismiss", draftIds: ["a"] }])(
  "[ISS-5.d][SPD-3.c] a picture added to the draft just as the person clicked $action is not the hub's answer",
  (decision) => {
    const { decisions, sent, told, again } = rig();
    decisions.made(decision);
    decisions.heard(draft("a", "f2"));
    again(draft("a", "f2"));
    expect(sent).toEqual([]);
    expect(told).toHaveLength(1);
    // Here the same hub refuses it: it shows the draft once more as it is. That has been told already.
    const refused = rig();
    refused.decisions.made(decision);
    refused.decisions.heard(draft("a", "f2"));
    refused.decisions.heard(draft("a", "f2"));
    refused.again(draft("a", "f2"));
    expect([refused.sent, refused.told]).toEqual([[], []]);
  },
);

test("[ISS-5.d] what the hub has answered is not sent to the next one", () => {
  const { decisions, sent, told, again } = rig();
  decisions.made(approve("a"));
  decisions.heard(draft("a", "f1", "sending"));
  decisions.heard(draft("a", "f2", "failed"));
  decisions.made(approve("b"));
  // Refused: the hub shows it again as it was.
  decisions.heard(draft("b", "f1"));
  again(draft("a", "f1"), draft("b", "f1"));
  expect([sent, told]).toEqual([[], []]);
});

test("[ISS-5.d] half a minute after the click it is too late", () => {
  const { decisions, sent, told } = rig();
  decisions.made(approve("a"));
  decisions.lost();
  vi.advanceTimersByTime(90_000);
  expect(told).toEqual([]);
  decisions.connected();
  decisions.heard(draft("a", "f1"));
  expect(sent).toEqual([]);
  expect(told).toMatchObject([{ text: expect.stringMatching(/waiting/) }]);
  // Nothing was lost here, so nothing is said.
  const calm = rig();
  calm.decisions.made(approve("a"));
  vi.advanceTimersByTime(60_000);
  expect(calm.told).toEqual([]);
});

test("[ISS-5.d] a draft that is gone after the start may have been sent, and the person is told to look", () => {
  const { decisions, told, again } = rig();
  decisions.made(approve("a"));
  again(draft("b", "f1"));
  vi.advanceTimersByTime(41_000);
  expect(told).toMatchObject([{ text: expect.stringMatching(/Check/) }]);
});

test("[SEC-7.a] an answer is given again only to exactly the same open question", () => {
  const yes: Decision = { type: "decision", action: "answer", askId: "q", allow: true };
  const same = rig();
  same.decisions.made(yes);
  same.again(question("Q"));
  expect(same.sent).toEqual([yes]);
  const other = rig();
  other.decisions.made(yes);
  other.again(question("Another one"));
  expect(other.sent).toEqual([]);
  expect(other.told).toHaveLength(1);
});

test("[SPD-3.c] an edit, a merge and a dismissal are made again only on the drafts they were made for", () => {
  const merge: Decision = { type: "decision", action: "merge", draftIds: ["a", "b"] };
  const { decisions, sent, again } = rig();
  decisions.made(merge);
  again(draft("a", "f1"));
  expect(sent).toEqual([]);
  decisions.heard(draft("b", "f1"));
  expect(sent).toEqual([merge]);
  const changed = rig();
  changed.decisions.made({ type: "decision", action: "dismiss", draftIds: ["a"] });
  changed.again(draft("a", "f2"));
  expect(changed.sent).toEqual([]);
});
