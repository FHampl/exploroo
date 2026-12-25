/** Attacks the delivery desk with crashes, double clicks and broken edges, and counts the issues made. */
import type { Draft } from "@exploroo/protocol";
import { expect, test } from "vitest";
import type { CallOutcome } from "../ports.js";
import { Approvals, DeliveryDesk, type DeskOptions, type JournalEntry } from "./index.js";
import { countingClock, plainFingerprint, sampleDraft } from "./testing/sample-draft.js";

function setup(changes: Partial<DeskOptions> = {}, disk = new Map<string, JournalEntry>()) {
  const sent: string[] = [];
  const seen: string[] = [];
  const outcomes: (CallOutcome | Error)[] = [];
  const options: DeskOptions = {
    journal: {
      put: async (entry) => void disk.set(entry.draft.id, structuredCloneJson(entry)),
      all: async () => [...disk.values()],
      remove: async (id) => void disk.delete(id),
    },
    courier: {
      send: async (draft) => {
        sent.push(draft.id);
        expect(disk.get(draft.id)?.draft.status).toBe("sending");
        const outcome = outcomes.shift() ?? { status: "done", link: "https://t.test/1", says: "ok" };
        if (outcome instanceof Error) throw outcome;
        return outcome;
      },
    },
    approvals: new Approvals({ fingerprint: plainFingerprint, clock: countingClock() }),
    fingerprint: plainFingerprint,
    prepare: () => ({ ok: true, value: { preview: "", fields: {} } }),
    needsApproval: () => true,
    changed: (draft) => void seen.push(`${draft.id} ${draft.status}`),
    ...changes,
  };
  return { desk: new DeliveryDesk(options), sent, seen, outcomes, disk };
}

const structuredCloneJson = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

async function add(desk: DeliveryDesk, id = "d1"): Promise<Draft> {
  const result = await desk.put(sampleDraft({ id }));
  if (!result.ok) throw new Error(result.problem);
  return result.value;
}

test("[ISS-5.b] [SPD-3.a] an approved draft is noted, sent, shows its link and leaves the disk", async () => {
  const { desk, sent, seen, disk } = setup();
  const draft = await add(desk);
  expect(disk.size).toBe(1);
  const result = await desk.approve("d1", draft.fingerprint);
  expect(result).toMatchObject({ ok: true, value: { status: "logged", link: "https://t.test/1" } });
  expect(sent).toEqual(["d1"]);
  expect(seen).toEqual(["d1 waiting", "d1 sending", "d1 logged"]);
  expect(disk.size).toBe(0);
});

test("[ISS-5.d] a double click and a late click make one issue", async () => {
  const { desk, sent } = setup();
  const { fingerprint } = await add(desk);
  const clicks = await Promise.all([desk.approve("d1", fingerprint), desk.approve("d1", fingerprint)]);
  expect(clicks.map(({ ok }) => ok)).toEqual([true, false]);
  expect((await desk.approve("d1", fingerprint)).ok).toBe(false);
  expect(sent).toHaveLength(1);
});

test("[ISS-5.d] a crash between the call and the answer leaves a question, never a second call", async () => {
  const hang = () => new Promise<CallOutcome>(() => undefined);
  const first = setup({ courier: { send: hang } });
  const { fingerprint } = await add(first.desk);
  void first.desk.approve("d1", fingerprint);
  while (first.disk.get("d1")?.draft.status !== "sending") await Promise.resolve();

  const second = setup({}, first.disk);
  const [restored] = await second.desk.restore();
  expect(restored).toMatchObject({
    status: "unknown",
    problem: "The call left, but no answer came back. Check your tracker before sending again.",
  });
  expect(second.sent).toEqual([]);
  expect((await second.desk.approve("d1", fingerprint)).ok).toBe(false);
  expect((await second.desk.approve("d1", restored?.fingerprint ?? "")).ok).toBe(true);
  expect(second.sent).toEqual(["d1"]);
});

test("[ISS-5.c] [ISS-5.d] a failure keeps the draft with its reason, and each retry needs a new approval", async () => {
  const { desk, sent, outcomes } = setup();
  outcomes.push(
    { status: "refused", problem: "No such team." },
    { status: "refused", problem: "No such team." },
  );
  const first = await add(desk);
  expect(await desk.approve("d1", first.fingerprint)).toEqual({ ok: false, problem: "No such team." });
  const failed = desk.get("d1");
  expect(failed).toMatchObject({ status: "failed", problem: "No such team." });
  expect((await desk.approve("d1", first.fingerprint)).ok).toBe(false);
  await desk.approve("d1", failed?.fingerprint ?? "");
  expect(desk.get("d1")?.problem).toBe("No such team. This was attempt 2.");
  expect((await desk.approve("d1", failed?.fingerprint ?? "")).ok).toBe(false);
  expect(sent).toHaveLength(2);
});

test("[ISS-5.d] a courier that breaks counts as unknown, because the call may have left", async () => {
  const { desk, outcomes } = setup();
  outcomes.push(new Error("socket closed"));
  const { fingerprint } = await add(desk);
  await desk.approve("d1", fingerprint);
  expect(desk.get("d1")).toMatchObject({
    status: "unknown",
    problem: expect.stringContaining("Check your tracker"),
  });
});

test("[ISS-5.b] one failing draft among many does not hold up the others", async () => {
  const { desk, sent, outcomes, disk } = setup();
  outcomes.push(
    { status: "done", says: "" },
    { status: "refused", problem: "No." },
    { status: "done", says: "" },
  );
  const drafts = [await add(desk, "a"), await add(desk, "b"), await add(desk, "c")];
  const results = await desk.approveAll([...drafts, { id: "gone", fingerprint: "x" }]);
  expect(results.map(({ ok }) => ok)).toEqual([true, false, true, false]);
  expect(sent).toEqual(["a", "b", "c"]);
  expect([...disk.keys()]).toEqual(["b"]);
});

test("[SEC-4.b] an edit after the approval was read is not sent under it", async () => {
  const { desk, sent } = setup();
  const { fingerprint } = await add(desk);
  await desk.put(sampleDraft({}, { title: "Edited meanwhile" }));
  expect((await desk.approve("d1", fingerprint)).ok).toBe(false);
  expect(sent).toEqual([]);
});

test("[SEC-4.b] a layout that changed after the preview was shown stops the call", async () => {
  const { desk, sent } = setup({ prepare: () => ({ ok: true, value: { preview: "new", fields: {} } }) });
  const added = await desk.put(sampleDraft({ preview: "old" }));
  await desk.approve("d1", added.ok ? added.value.fingerprint : "");
  expect(sent).toEqual([]);
  expect(desk.get("d1")).toMatchObject({ status: "failed", preview: "new" });
  expect((await desk.approve("d1", desk.get("d1")?.fingerprint ?? "")).ok).toBe(true);
});

test("[ISS-1.b] a draft that cannot be filled, and a disk that refuses, send nothing", async () => {
  const unfit = setup({ prepare: () => ({ ok: false, problem: "The field team is required." }) });
  const draft = await add(unfit.desk);
  await unfit.desk.approve("d1", draft.fingerprint);
  expect(unfit.desk.get("d1")?.problem).toBe("Nothing was sent. The field team is required.");
  expect(unfit.sent).toEqual([]);

  const put = async () => Promise.reject(new Error("disk full"));
  const full = setup({ journal: { put, all: async () => [], remove: async () => undefined } });
  expect((await full.desk.put(sampleDraft())).ok).toBe(false);
  await full.desk.approve("d1", full.desk.get("d1")?.fingerprint ?? "");
  expect(full.sent).toEqual([]);
  expect(full.desk.get("d1")?.status).toBe("failed");
});

test("[ISS-5.d] a slow older write never lands on top of the note that the call left", async () => {
  const states: string[] = [];
  const put = async ({ draft }: JournalEntry) => {
    const { status } = draft;
    if (status === "waiting")
      await new Promise((done) => void Promise.resolve().then(() => Promise.resolve().then(done)));
    states.push(status);
  };
  const send = async (): Promise<CallOutcome> => ({ status: "unknown", problem: "Too slow." });
  const { desk } = setup({
    journal: { put, all: async () => [], remove: async () => undefined },
    courier: { send },
  });
  const adding = desk.put(sampleDraft());
  await desk.approve("d1", desk.get("d1")?.fingerprint ?? "");
  await adding;
  expect(states).toEqual(["waiting", "sending", "unknown"]);
});

test("[ISS-5.a] a draft on its way can be neither edited nor dismissed, a waiting one can", async () => {
  const { desk, disk } = setup();
  const { fingerprint } = await add(desk);
  const sending = desk.approve("d1", fingerprint);
  expect((await desk.dismiss("d1")).ok).toBe(false);
  expect((await desk.put(sampleDraft())).ok).toBe(false);
  await sending;
  await add(desk, "d2");
  expect((await desk.dismiss("d2")).ok).toBe(true);
  expect(disk.size).toBe(0);
});

test("[SEC-4.a] sending without a click works only where approval is switched off, and only once", async () => {
  const strict = setup();
  await add(strict.desk);
  expect((await strict.desk.sendWithoutApproval("d1")).ok).toBe(false);
  const open = setup({ needsApproval: () => false });
  open.outcomes.push({ status: "unknown", problem: "Too slow." });
  await add(open.desk);
  await open.desk.sendWithoutApproval("d1");
  expect((await open.desk.sendWithoutApproval("d1")).ok).toBe(false);
  expect(open.sent).toHaveLength(1);
});
