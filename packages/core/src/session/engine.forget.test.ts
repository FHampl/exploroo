/** What the person throws away is gone: canceled words, a remark that could not be drafted, a draft that left. */
import { expect, test } from "vitest";
import { SCRIPTS } from "./testing/fake-ai.js";
import { ALL, Disk, pictureFor, Rig } from "./testing/rig.js";

/** A remark with a picture that the AI could not draft, so it waits with an offer to try again. */
async function kept(rig: Rig): Promise<string> {
  rig.eye = (need) => pictureFor(need);
  rig.ai.next = [SCRIPTS.fails("The model is overloaded.")];
  await rig.on(ALL);
  const id = await rig.type("the total is wrong");
  expect(rig.replies("exploroo").at(-1)).toMatchObject({ remarkId: id, problem: true });
  expect(rig.disk.evidence.kept.size).toBe(1);
  expect(rig.disk.remarks.disk.size).toBe(1);
  return id;
}

test("[SPD-3.a] [CHO-1.d] a kept remark the person forgets is gone: its note, its picture, its words and its offer", async () => {
  const rig = new Rig();
  const id = await kept(rig);
  const shown = rig.replies().filter(({ remarkId }) => remarkId === id);
  expect(shown.map(({ from }) => from).sort()).toEqual(["exploroo", "you"]);
  await rig.decide({ action: "forget", remarkId: id });
  expect(rig.disk.remarks.disk.size).toBe(0);
  expect(rig.disk.evidence.kept.size).toBe(0);
  expect(rig.replies()).toEqual([]);
  const gone = rig.of("reply").filter((reply) => reply.gone);
  expect(gone.map((reply) => reply.id).sort()).toEqual(shown.map((reply) => reply.id).sort());
  expect(gone.every(({ text, problem, final }) => text === "" && !problem && final)).toBe(true);
  // Nothing of it comes back: not by a retry, not for a surface that connects, not with the next session.
  await rig.decide({ action: "retry", remarkId: id });
  await rig.decide({ action: "forget", remarkId: id });
  await rig.receive({ type: "session", action: "stop" });
  await rig.on(ALL);
  expect(rig.ai.prompts).toHaveLength(1);
  expect(rig.replies()).toEqual([]);
  expect(rig.desk).toEqual([]);
});

test("[SPD-3.c] a remark that came back after a restart can be forgotten, and stays away after the next one", async () => {
  const disk = new Disk();
  const id = await kept(new Rig(disk));
  const rig = new Rig(disk);
  await rig.hello();
  expect(rig.replies().filter(({ remarkId }) => remarkId === id)).toHaveLength(2);
  await rig.decide({ action: "forget", remarkId: id });
  expect(rig.replies()).toEqual([]);
  expect(disk.remarks.disk.size).toBe(0);
  expect(disk.evidence.kept.size).toBe(0);
  const again = new Rig(disk);
  await again.hello();
  expect(again.replies()).toEqual([]);
});

test("[SPD-2.a] forgetting takes nothing that is being drafted, was drafted, or was never there", async () => {
  const rig = new Rig();
  rig.eye = (need) => pictureFor(need);
  rig.ai.next = [SCRIPTS.drafts(), SCRIPTS.hangs()];
  await rig.on(ALL);
  const drafted = await rig.type("the total is wrong");
  const inWork = await rig.type("the button is cut off");
  const before = rig.of("reply").length;
  for (const remarkId of [drafted, inWork, "never-said"]) await rig.decide({ action: "forget", remarkId });
  expect(rig.of("reply")).toHaveLength(before);
  expect(rig.state).toMatchObject({ state: "thinking", drafting: 1, waiting: 1 });
  expect(rig.disk.evidence.kept.size).toBe(2);
  expect(rig.disk.remarks.disk.has(inWork)).toBe(true);
});

test("[ISS-5.a] acting on a draft that left ends the panel's wait: the draft is shown as dismissed once more", async () => {
  const rig = new Rig();
  await rig.on();
  await rig.type("one thing");
  await rig.type("another thing");
  const [first, second] = rig.desk;
  if (!first || !second) throw new Error("two drafts were expected");
  await rig.decide({ action: "dismiss", draftIds: [first.id] });
  const before = rig.of("draft").length;
  // A second panel that did not hear of it still shows the draft, and its person approves it.
  await rig.approve(first);
  expect(rig.of("draft").slice(before)).toMatchObject([
    { draft: { id: first.id, status: "dismissed", pictures: [] } },
  ]);
  expect(rig.said).toBe("This draft is not here any more.");
  expect(rig.couriers.sent).toBe(0);
  await rig.decide({ action: "edit", draftId: first.id, text: { ...first.text, title: "Another title" } });
  expect(rig.of("draft").slice(before)).toHaveLength(2);
  // A draft the hub never had gets words only.
  await rig.decide({ action: "approve", drafts: [{ id: "never-made", fingerprint: "none" }] });
  expect(rig.of("draft").slice(before)).toHaveLength(2);
  expect(rig.desk.map(({ id }) => id)).toEqual([second.id]);
  // With the session, the memory of what left goes too.
  await rig.receive({ type: "session", action: "stop" });
  await rig.approve(first);
  expect(rig.of("draft").slice(before)).toHaveLength(2);
});
