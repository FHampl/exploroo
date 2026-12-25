/** The order of things at the desk: what is on disk before the person is told, and what is off it before "logged". */
import { expect, test } from "vitest";
import { Approvals, DeliveryDesk, type DeskOptions, type JournalEntry } from "./index.js";
import { countingClock, plainFingerprint, sampleDraft } from "./testing/sample-draft.js";

/** A desk whose every step is written down in the order it happened. */
function setup(changes: Partial<DeskOptions> = {}, disk = new Map<string, JournalEntry>()) {
  const events: string[] = [];
  let release = () => undefined as undefined;
  let isHeld = false;
  const held = () =>
    new Promise<void>((resolve) => {
      release = () => void resolve();
    });
  const options: DeskOptions = {
    journal: {
      put: async (entry) => {
        if (isHeld) await held();
        disk.set(entry.draft.id, JSON.parse(JSON.stringify(entry)) as JournalEntry);
        events.push(`disk has ${entry.draft.id} ${entry.draft.status}`);
      },
      all: async () => [...disk.values()],
      remove: async (id) => {
        disk.delete(id);
        events.push(`disk lost ${id}`);
      },
    },
    courier: {
      send: async (draft) => {
        events.push(`call ${draft.id}`);
        return { status: "done", says: "ok" };
      },
    },
    approvals: new Approvals({ fingerprint: plainFingerprint, clock: countingClock() }),
    fingerprint: plainFingerprint,
    prepare: () => ({ ok: true, value: { preview: "", fields: {} } }),
    needsApproval: () => true,
    changed: (draft) => void events.push(`told ${draft.id} ${draft.status}`),
    ...changes,
  };
  const hold = (on: boolean) => {
    isHeld = on;
    if (!on) release();
  };
  return { desk: new DeliveryDesk(options), events, disk, hold };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

test("[SPD-3.c] a new or edited draft is shown only when the disk has it, so no one approves a draft a crash would take", async () => {
  const { desk, events, hold } = setup();
  hold(true);
  const putting = desk.put(sampleDraft({ id: "d1" }));
  await tick();
  expect(events).toEqual([]);
  // It is known to the desk meanwhile, so a second hand-in does not make a second one.
  expect(desk.get("d1")).toBeDefined();
  hold(false);
  await putting;
  expect(events).toEqual(["disk has d1 waiting", "told d1 waiting"]);
});

test("[SPD-3.c] a draft the disk refuses is still shown, with the problem said to whoever put it", async () => {
  const refusing = {
    put: () => Promise.reject(new Error("disk full")),
    all: async () => [],
    remove: async () => undefined,
  };
  const { desk, events } = setup({ journal: refusing });
  const put = await desk.put(sampleDraft({ id: "d1" }));
  expect(put).toMatchObject({ ok: false, problem: expect.stringContaining("could not be stored") });
  expect(events).toEqual(["told d1 waiting"]);
});

test("[SPD-3.a] [SPD-3.c] logged is said only when the draft, its remarks and its pictures are off the disk", async () => {
  const events: string[] = [];
  const note = (event: string) => async () => void events.push(event);
  const hooks = { beforeCall: note("remarks off the disk"), beforeLogged: note("pictures off the disk") };
  const made = setup(hooks);
  const draft = await made.desk.put(sampleDraft({ id: "d1" }));
  if (!draft.ok) throw new Error(draft.problem);
  made.events.length = 0;
  const all = () => [...made.events, ...events];
  await made.desk.approve("d1", draft.value.fingerprint);
  expect(made.events).toEqual([
    "told d1 sending",
    "disk has d1 sending",
    "call d1",
    "disk lost d1",
    "told d1 logged",
  ]);
  expect(events).toEqual(["remarks off the disk", "pictures off the disk"]);
  expect(all()).toHaveLength(7);
});

test("[SPD-3.a] a hook that fails or hangs for ever does not hold a logged draft back from the person", async () => {
  const hooks = {
    beforeCall: () => Promise.reject(new Error("no")),
    beforeLogged: () => Promise.reject(new Error("no")),
  };
  const { desk, events } = setup(hooks);
  const draft = await desk.put(sampleDraft({ id: "d1" }));
  if (!draft.ok) throw new Error(draft.problem);
  expect(await desk.approve("d1", draft.value.fingerprint)).toMatchObject({ ok: true });
  expect(events.at(-1)).toBe("told d1 logged");
});

test("[SPD-3.a] [SPD-3.c] what an earlier run logged or dismissed is taken off the disk at the start, and is on no list", async () => {
  const disk = new Map<string, JournalEntry>();
  for (const status of ["logged", "dismissed", "waiting"] as const) {
    disk.set(status, { draft: sampleDraft({ id: status, status }), attempts: 1 });
  }
  const { desk, events } = setup({}, disk);
  expect((await desk.restore()).map(({ id }) => id)).toEqual(["waiting"]);
  expect([...disk.keys()]).toEqual(["waiting"]);
  expect(events).not.toContain("told logged logged");
  expect(events).not.toContain("told dismissed dismissed");
});

test("[SPD-3.c] every draft an earlier run left is known before the first is written again, so an early approval finds it", async () => {
  const disk = new Map<string, JournalEntry>();
  for (const id of ["d1", "d2", "d3"]) disk.set(id, { draft: sampleDraft({ id }), attempts: 0 });
  const { desk, hold } = setup({}, disk);
  hold(true);
  const restoring = desk.restore();
  await tick();
  expect(desk.drafts.map(({ id }) => id)).toEqual(["d1", "d2", "d3"]);
  hold(false);
  await tick();
  hold(false);
  await tick();
  hold(false);
  await restoring;
});
