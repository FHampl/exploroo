/** One click, one card: an approval never counts for a later attempt, whatever crashed or failed in between. */
import type { Draft } from "@exploroo/protocol";
import { expect, test } from "vitest";
import { seeded } from "../context/testing/samples.js";
import type { CallOutcome } from "../ports.js";
import {
  type ApprovalRecord,
  Approvals,
  DeliveryDesk,
  type DeskOptions,
  type JournalEntry,
} from "./index.js";
import { countingClock, plainFingerprint, sampleDraft } from "./testing/sample-draft.js";

type Disk = Map<string, JournalEntry>;
type Answer = CallOutcome | "hang";

const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const NEVER = new Promise<CallOutcome>(() => undefined);

/** A hub on a disk. A new one on the same disk is the hub after a crash. */
function hub(disk: Disk, answers: Answer[], used: ApprovalRecord[]) {
  const options: DeskOptions = {
    journal: {
      put: async (entry) => void disk.set(entry.draft.id, copy(entry)),
      all: async () => [...disk.values()].map(copy),
      remove: async (id) => void disk.delete(id),
    },
    courier: {
      send: (_draft, _fields, approval) => {
        used.push(approval);
        const answer = answers.shift() ?? "hang";
        return answer === "hang" ? NEVER : Promise.resolve(answer);
      },
    },
    approvals: new Approvals({ fingerprint: plainFingerprint, clock: countingClock() }),
    fingerprint: plainFingerprint,
    prepare: () => ({ ok: true, value: { preview: "", fields: {} } }),
    needsApproval: () => true,
  };
  return new DeliveryDesk(options);
}

/** Lets a click run until its call has left or it was refused. */
async function click(desk: DeliveryDesk, fingerprint: string, used: ApprovalRecord[]): Promise<void> {
  const calls = used.length;
  let isOver = false;
  void desk.approve("d1", fingerprint).then(() => {
    isOver = true;
  });
  const isBusy = () => !isOver && used.length === calls;
  for (let turn = 0; turn < 2000 && isBusy(); turn++) await Promise.resolve();
  if (isBusy()) throw new Error("The click neither ended nor left.");
}

/** A late or repeated click: on the newest card, or on any card the person has ever seen. */
function pick(random: (below: number) => number, cards: readonly string[]): string {
  const any = random(2) === 0 ? cards.length - 1 : random(cards.length);
  return cards[any] ?? "";
}

async function restored(disk: Disk, answers: Answer[], used: ApprovalRecord[]) {
  const desk = hub(disk, answers, used);
  const [draft] = await desk.restore();
  return { desk, draft };
}

test("[ISS-5.d] after a crash during a second attempt, the click on the earlier card sends nothing more", async () => {
  const disk: Disk = new Map();
  const used: ApprovalRecord[] = [];
  const first = hub(disk, [], used);
  const put = await first.put(sampleDraft());
  if (!put.ok) throw new Error(put.problem);
  await click(first, put.value.fingerprint, used);
  // The hub died during the first call. The card now asks, and the person sends again. The hub dies again.
  const second = await restored(disk, [], used);
  const asked = second.draft as Draft;
  expect(asked).toMatchObject({ status: "unknown" });
  await click(second.desk, asked.fingerprint, used);
  expect(used).toHaveLength(2);
  const third = await restored(disk, [{ status: "done", says: "" }], used);
  const again = third.draft as Draft;
  expect(again).toMatchObject({ status: "unknown", problem: expect.stringContaining("This was attempt 2.") });
  expect(again.fingerprint).not.toBe(asked.fingerprint);
  // A surface that never heard how its click ended sends it once more.
  expect(await third.desk.approve("d1", asked.fingerprint)).toMatchObject({ ok: false });
  expect(await third.desk.approve("d1", put.value.fingerprint)).toMatchObject({ ok: false });
  expect(used).toHaveLength(2);
  expect(await third.desk.approve("d1", again.fingerprint)).toMatchObject({ ok: true });
  expect(used).toHaveLength(3);
});

test("[ISS-5.c] a failed draft kept by an older version comes back with a fingerprint that can be approved", async () => {
  const kept = sampleDraft({
    status: "failed",
    problem: "No such team.",
    fingerprint: "from an older version",
  });
  const disk: Disk = new Map([["d1", { draft: kept, attempts: 1 }]]);
  const used: ApprovalRecord[] = [];
  const { desk, draft } = await restored(disk, [{ status: "done", says: "" }], used);
  expect(draft?.fingerprint).not.toBe("from an older version");
  expect(disk.get("d1")?.draft.fingerprint).toBe(draft?.fingerprint);
  expect(await desk.approve("d1", "from an older version")).toMatchObject({ ok: false });
  expect(await desk.approve("d1", draft?.fingerprint ?? "")).toMatchObject({ ok: true });
  expect(used).toHaveLength(1);
});

test("[ISS-5.d] [SEC-4.a] whatever fails, crashes or is clicked again, no card's approval lets two calls leave", async () => {
  const random = seeded(11);
  const outcomes: Answer[] = [
    "hang",
    {
      status: "unknown",
      problem: "The call left, but no answer came back. Check your tracker before sending again.",
    },
    { status: "refused", problem: "No such team." },
    { status: "refused", problem: "No such team. This was attempt 2." },
    { status: "refused", problem: "No such team. This was attempt 3." },
  ];
  for (let run = 0; run < 300; run++) {
    const disk: Disk = new Map();
    const used: ApprovalRecord[] = [];
    const answers: Answer[] = [];
    const cards: string[] = [];
    let desk = hub(disk, answers, used);
    await desk.put(sampleDraft());
    for (let step = 0; step < 12 && desk.get("d1"); step++) {
      const shown = desk.get("d1")?.fingerprint ?? "";
      if (!cards.includes(shown)) cards.push(shown);
      if (random(4) === 0) {
        desk = (await restored(disk, answers, used)).desk;
        continue;
      }
      answers.push(outcomes[random(outcomes.length)] ?? "hang");
      await click(desk, pick(random, cards), used);
      answers.length = 0;
    }
    const under = used.map(({ fingerprint }) => fingerprint);
    expect(new Set(under).size, `run ${run}: ${under.join(" | ")}`).toBe(under.length);
  }
});
