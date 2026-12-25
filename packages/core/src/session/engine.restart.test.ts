/** A crash or a closed browser loses nothing: drafts and unfinished remarks come back, and nothing is sent twice. */
import { expect, test } from "vitest";
import { SCRIPTS } from "./testing/fake-ai.js";
import { ALL, Disk, NO_PICTURES, pictureFor, Rig } from "./testing/rig.js";
import { settle } from "./testing/time.js";

/** One draft that waits and one remark the AI never finished, then the hub is gone. */
async function crashed(disk: Disk): Promise<{ drafted: string; unfinished: string }> {
  const rig = new Rig(disk);
  rig.eye = (need) => pictureFor(need);
  rig.ai.next = [SCRIPTS.drafts(), SCRIPTS.hangs()];
  await rig.on(ALL);
  const drafted = await rig.type("the total is wrong");
  const unfinished = await rig.type("the button is cut off");
  return { drafted, unfinished };
}

test("[SPD-3.c] after a crash the waiting draft and the unfinished remark are back, with their pictures", async () => {
  const disk = new Disk();
  const { drafted, unfinished } = await crashed(disk);
  // A picture of a remark that no longer exists was left behind by the crash.
  await disk.evidence.keep("gone-remark", { format: "image/png", data: "AAAA", width: 1, height: 1 });
  const rig = new Rig(disk);
  await rig.hello();
  expect(rig.state).toMatchObject({ state: "off", waiting: 1 });
  expect(rig.desk).toMatchObject([{ remarkIds: [drafted], status: "waiting" }]);
  expect(rig.replies("you")).toMatchObject([{ text: "the button is cut off", remarkId: unfinished }]);
  const offer = rig.replies("exploroo").at(-1);
  expect(offer).toMatchObject({ remarkId: unfinished, problem: true });
  expect(offer?.text).toBe(
    "Exploroo closed before this remark was drafted. It is kept. Try again when you are ready.",
  );
  expect([...disk.evidence.kept.values()].map(({ remarkId }) => remarkId).sort()).toEqual(
    [drafted, unfinished].sort(),
  );
});

test("[SPD-3.c] [CHO-1.d] a remark that came back is drafted on retry, with the picture it had, without a session", async () => {
  const disk = new Disk();
  const { unfinished } = await crashed(disk);
  const rig = new Rig(disk);
  await rig.hello();
  await rig.decide({ action: "retry", remarkId: unfinished });
  expect(rig.ai.prompts).toMatchObject([{ remarkId: unfinished, picture: { format: "image/png" } }]);
  expect(rig.ai.prompts[0]?.card).toContain("the button is cut off");
  expect(rig.desk.map((draft) => draft.remarkIds)).toEqual([[expect.any(String)], [unfinished]]);
  expect(rig.desk[1]?.pictures).toHaveLength(1);
  expect(disk.remarks.disk.size).toBe(0);
  // The AI was started for this one remark and is stopped again, because no session is on.
  expect(rig.ai.stops).toBe(1);
  expect(rig.engine.isOn).toBe(false);
});

test("[ISS-5.d] a draft that was on its way when the hub died is not sent again by itself", async () => {
  const disk = new Disk();
  const first = new Rig(disk);
  first.couriers.outcomes = ["hang"];
  await first.on();
  await first.type("the total is wrong");
  await first.approve(...first.desk);
  expect(disk.drafts.disk.values().next().value?.draft.status).toBe("sending");
  const rig = new Rig(disk);
  await rig.hello();
  await rig.time.advance(600_000);
  expect(rig.desk).toMatchObject([{ status: "unknown" }]);
  expect(rig.desk[0]?.problem).toContain("Check your tracker before sending again");
  expect(rig.couriers.sent).toBe(0);
  expect(rig.state.waiting).toBe(1);
});

test("[SPD-3.c] a remark that was drafted just before the crash comes back as its draft only", async () => {
  const disk = new Disk();
  const { drafted } = await crashed(disk);
  // The note that the remark was done did not reach the disk.
  disk.remarks.disk.set(drafted, { ...(disk.remarks.disk.values().next().value as object), id: drafted });
  const rig = new Rig(disk);
  await rig.hello();
  expect(rig.replies("exploroo").filter(({ problem }) => problem)).toHaveLength(1);
  expect(disk.remarks.disk.has(drafted)).toBe(false);
});

test("[SPD-3.c] an entry the journal can no longer read is passed over, and the rest comes back", async () => {
  const disk = new Disk();
  const { unfinished } = await crashed(disk);
  disk.remarks.disk.set("broken", { id: "broken", said: "not a list" });
  const rig = new Rig(disk);
  await rig.hello();
  expect(rig.replies("exploroo").filter(({ problem }) => problem)).toMatchObject([{ remarkId: unfinished }]);
  expect(rig.log.events).toContain("remark.unreadable");
});

test("[SPD-4.a] a surface that says hello before the old drafts are read gets the state at once, and the drafts after", async () => {
  const disk = new Disk();
  await crashed(disk);
  const rig = new Rig(disk);
  rig.engine.receive({ type: "hello", version: 1, surface: { kind: "test", name: "Test", abilities: ALL } });
  expect(rig.sent).toMatchObject([{ type: "state", state: "off" }]);
  await settle();
  expect(rig.desk).toHaveLength(1);
  expect(rig.state.waiting).toBe(1);
});

test("[SPD-3.c] a disk that does not answer at the start delays nothing for ever and deletes no picture", async () => {
  const disk = new Disk();
  await crashed(disk);
  const never = () => new Promise<never>(() => undefined);
  const rig = new Rig(disk, { drafts: { ...disk.drafts, all: never, put: never, remove: never } });
  rig.engine.receive({ type: "hello", version: 1, surface: { kind: "test", name: "Test", abilities: ALL } });
  await rig.time.advance(16_000);
  await rig.engine.ready;
  // Which pictures are still needed is not known, so none is thrown away.
  expect(disk.evidence.kept.size).toBe(2);
  expect(rig.replies("exploroo").filter(({ problem }) => problem)).toHaveLength(1);
  expect(rig.state.state).toBe("off");
});

test("[ISS-5.d] after a crash during a second attempt, the click on the earlier card arrives again and sends nothing", async () => {
  const disk = new Disk();
  const first = new Rig(disk);
  first.couriers.outcomes = ["hang"];
  await first.on();
  await first.type("the total is wrong");
  await first.approve(...first.desk);
  first.kill();
  // The card asks, the person sends again, and the hub dies during that call too.
  const second = new Rig(disk);
  second.couriers.outcomes = ["hang"];
  await second.hello();
  const [asked] = second.desk;
  if (!asked) throw new Error("the draft did not come back");
  expect(asked.status).toBe("unknown");
  await second.approve(asked);
  expect(second.couriers.sent).toBe(1);
  second.kill();
  // The surface never heard how its click ended, so it sends it once more while the new hub starts.
  const rig = new Rig(disk);
  await rig.receive({
    type: "hello",
    version: 1,
    surface: { kind: "test", name: "Test", abilities: NO_PICTURES },
  });
  await rig.decide({ action: "approve", drafts: [{ id: asked.id, fingerprint: asked.fingerprint }] });
  await rig.engine.ready;
  await settle();
  expect(rig.couriers.sent).toBe(0);
  expect(rig.desk).toMatchObject([{ status: "unknown" }]);
  expect(rig.desk[0]?.fingerprint).not.toBe(asked.fingerprint);
  expect(rig.desk[0]?.problem).toContain("This was attempt 2.");
  // On the card as it is now, the person can still send.
  await rig.approve(...rig.desk);
  expect(rig.couriers.sent).toBe(1);
});
