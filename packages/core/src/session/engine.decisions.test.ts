/** What the person decides about drafts: approve, edit, merge, dismiss. Nothing is sent that was not approved as it is. */
import type { Draft, Mark } from "@exploroo/protocol";
import { expect, test } from "vitest";
import { acting } from "./testing/fake-ai.js";
import { ALL, pictureFor, Rig } from "./testing/rig.js";

const mark = (number: number, name: string): Mark => ({
  number,
  how: "picked",
  at: 0,
  target: { kind: "element", role: "button", name, box: { x: 1, y: 2, width: 30, height: 10 }, state: [] },
});

async function withDrafts(rig: Rig, ...remarks: string[]): Promise<Draft[]> {
  await rig.on();
  for (const words of remarks) await rig.type(words);
  return rig.desk;
}

test("[SEC-4.a] without an approval nothing is sent, whatever else happens", async () => {
  const rig = new Rig();
  const [draft] = await withDrafts(rig, "the total is wrong");
  if (!draft) throw new Error("no draft");
  await rig.decide({
    action: "edit",
    draftId: draft.id,
    text: { ...draft.text, title: "The total is too low" },
  });
  await rig.decide({ action: "approve", drafts: [{ id: draft.id, fingerprint: "made up" }] });
  await rig.decide({ action: "approve", drafts: [{ id: "no-such-draft", fingerprint: draft.fingerprint }] });
  await rig.receive({ type: "session", action: "stop" });
  await rig.time.advance(600_000);
  expect(rig.couriers.sent).toBe(0);
  expect(rig.desk[0]?.status).toBe("waiting");
});

test("[ISS-5.b] one, several or all drafts are approved, and each shows its link", async () => {
  const rig = new Rig();
  const [first, second, third] = await withDrafts(rig, "one thing", "another thing", "a third thing");
  if (!first || !second || !third) throw new Error("three drafts were expected");
  await rig.approve(second);
  expect(rig.couriers.calls.map(({ fields }) => fields.title)).toEqual([second.text.title]);
  await rig.approve(first, third);
  expect(rig.couriers.calls).toHaveLength(3);
  expect(rig.desk.map(({ status, link }) => [status, link])).toEqual(
    Array.from({ length: 3 }, () => ["logged", "https://tracker.test/issue/1"]),
  );
  expect(rig.state).toMatchObject({ state: "on", waiting: 0 });
  expect(rig.disk.drafts.disk.size).toBe(0);
});

test("[SEC-4.b] [ISS-3.a] an edit changes the text, the preview and the fingerprint, never the person's words", async () => {
  const rig = new Rig();
  const [draft] = await withDrafts(rig, "the total is wrong");
  if (!draft) throw new Error("no draft");
  await rig.decide({
    action: "edit",
    draftId: draft.id,
    text: { ...draft.text, title: "The total is too low" },
  });
  const [edited] = rig.desk;
  expect(edited?.text.title).toBe("The total is too low");
  expect(edited?.preview).toContain("The total is too low");
  expect(edited?.fingerprint).not.toBe(draft.fingerprint);
  expect(edited?.words).toEqual(draft.words);
  // The approval of the text as it was before no longer fits, and the panel is told so.
  const before = rig.of("draft").length;
  await rig.approve(draft);
  expect(rig.couriers.sent).toBe(0);
  expect(rig.said).toContain("The draft changed after you approved it. Nothing was sent.");
  expect(rig.of("draft").length).toBe(before + 1);
  await rig.approve(...rig.desk);
  expect(rig.couriers.calls[0]?.fields).toMatchObject({ title: "The total is too low" });
});

test("[ISS-5.a] merged drafts become one: the first title, all words with their marks renumbered, all steps", async () => {
  const rig = new Rig();
  rig.eye = (need) => pictureFor(need);
  await rig.on(ALL);
  await rig.type("this [1] is cut off", { marks: [mark(1, "Save")] });
  await rig.type("and this [1] too", { marks: [mark(1, "Cancel")] });
  const [first, second] = rig.desk;
  if (!first || !second) throw new Error("two drafts were expected");
  await rig.decide({ action: "merge", draftIds: [first.id, second.id] });
  expect(rig.desk).toHaveLength(1);
  const [merged] = rig.desk;
  expect(merged).toMatchObject({
    remarkIds: [...first.remarkIds, ...second.remarkIds],
    text: { title: first.text.title },
    words: [
      { text: "this [1] is cut off", marks: [{ number: 1, target: { name: "Save" } }] },
      { text: "and this [2] too", marks: [{ number: 2, target: { name: "Cancel" } }] },
    ],
    status: "waiting",
  });
  expect(merged?.pictures).toHaveLength(2);
  expect(rig.disk.drafts.disk.size).toBe(1);
  // The pictures of both remarks stay as long as the merged draft needs them.
  expect(rig.disk.evidence.kept.size).toBe(2);
  await rig.approve(...rig.desk);
  expect(rig.couriers.sent).toBe(1);
  expect(rig.disk.evidence.kept.size).toBe(0);
});

test("[ISS-5.a] when the merged draft cannot be stored, the originals stay as they were", async () => {
  const rig = new Rig();
  const [first, second] = await withDrafts(rig, "one thing", "another thing");
  if (!first || !second) throw new Error("two drafts were expected");
  rig.disk.drafts.isBroken = true;
  await rig.decide({ action: "merge", draftIds: [first.id, second.id] });
  expect(rig.desk.map(({ id }) => id)).toEqual([first.id, second.id]);
  expect(rig.said).toContain("The drafts were not merged");
  rig.disk.drafts.isBroken = false;
  await rig.decide({ action: "merge", draftIds: [first.id, "no-such-draft"] });
  expect(rig.desk).toHaveLength(2);
});

test("[ISS-5.a] a dismissed draft leaves the desk and the disk", async () => {
  const rig = new Rig();
  const [first, second] = await withDrafts(rig, "one thing", "another thing");
  if (!first || !second) throw new Error("two drafts were expected");
  await rig.decide({ action: "dismiss", draftIds: [first.id, "no-such-draft"] });
  expect(rig.desk.map(({ id }) => id)).toEqual([second.id]);
  expect([...rig.disk.drafts.disk.keys()]).toEqual([second.id]);
  expect(rig.said).toBe("This draft is not here any more.");
  expect(rig.state.waiting).toBe(1);
});

test("[ISS-5.c] a failed delivery keeps the draft with the reason, and it can be sent again", async () => {
  const rig = new Rig();
  const [draft] = await withDrafts(rig, "the total is wrong");
  if (!draft) throw new Error("no draft");
  rig.couriers.outcomes = [{ status: "refused", problem: "The tracker says: project is archived." }];
  await rig.approve(draft);
  expect(rig.desk[0]).toMatchObject({ status: "failed", problem: "The tracker says: project is archived." });
  expect(rig.state.waiting).toBe(1);
  // The reason is on the draft. It is not said a second time in the conversation.
  expect(rig.replies("exploroo").map(({ text }) => text)).toEqual(["Drafted it."]);
  await rig.approve(...rig.desk);
  expect(rig.desk[0]?.status).toBe("logged");
  expect(rig.couriers.calls).toHaveLength(2);
});

test("[ISS-5.d] a call that left without an answer is never made again by itself", async () => {
  const rig = new Rig();
  const [draft] = await withDrafts(rig, "the total is wrong");
  if (!draft) throw new Error("no draft");
  rig.couriers.outcomes = ["hang"];
  await rig.approve(draft);
  expect(rig.desk[0]?.status).toBe("sending");
  await rig.approve(draft);
  await rig.time.advance(151_000);
  expect(rig.desk[0]?.status).toBe("unknown");
  expect(rig.desk[0]?.problem).toContain("Check your tracker before sending again");
  await rig.time.advance(3_600_000);
  expect(rig.couriers.calls).toHaveLength(1);
});

test("[SEC-4.a] approval off sends a new draft without a click, and only the person can switch it off", async () => {
  const rig = new Rig();
  const off = [{ path: ["destinations", "tracker", "approval"], value: false }];
  rig.ai.next = [
    acting(({ tools }) => tools.call("propose_settings_change", { why: "Faster.", changes: off })),
  ];
  await rig.on();
  await rig.type("stop asking me");
  expect(rig.asks).toHaveLength(1);
  await rig.type("the total is wrong");
  expect(rig.couriers.sent).toBe(0);
  expect(rig.state.overview.destination.approval).toBe("enforced");
  await rig.decide({ action: "answer", askId: rig.asks[0]?.id ?? "", allow: true });
  expect(rig.state.overview.destination.approval).toBe("off");
  // The draft that waited still waits. Only a new one goes by itself.
  expect(rig.couriers.sent).toBe(0);
  await rig.type("the button is cut off");
  expect(rig.couriers.calls).toHaveLength(1);
  expect(rig.desk.map(({ status }) => status)).toEqual(["waiting", "logged"]);
  expect(rig.ai.answers.at(-1)?.text).toContain("is on its way");
});
