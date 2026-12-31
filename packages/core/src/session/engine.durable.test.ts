/** What is on disk when: before a draft is shown, before "logged" is said, before the person's words count as kept. */
import type { FromSurface } from "@exploroo/protocol";
import { expect, test } from "vitest";
import { SCRIPTS } from "./testing/fake-ai.js";
import { FakeCouriers } from "./testing/fake-couriers.js";
import { ALL, Disk, NO_PICTURES, pictureFor, Rig } from "./testing/rig.js";
import { settle } from "./testing/time.js";

const HELLO: FromSurface = {
  type: "hello",
  version: 1,
  surface: { kind: "test", name: "Test", abilities: NO_PICTURES },
};

/** A promise a test opens when it wants. */
function gate() {
  let open: () => void = () => undefined;
  const closed = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open: () => open(), closed };
}

const echoes = (rig: Rig, id: string) =>
  rig
    .of("reply")
    .filter((reply) => reply.id === `said-${id}`)
    .map(({ text, final, gone }) => ({ text, final, gone }));

test("[SPD-3.c] an approval that comes while a new hub still reads what waits is carried out", async () => {
  const disk = new Disk();
  const before = new Rig(disk);
  await before.on();
  await before.type("the total is wrong");
  await before.type("the button is cut off");
  const drafts = before.desk.map(({ id, fingerprint }) => ({ id, fingerprint }));
  before.kill();
  const reading = gate();
  const all = async () => {
    await reading.closed;
    return disk.drafts.all();
  };
  const slow = { all, put: disk.drafts.put.bind(disk.drafts), remove: disk.drafts.remove.bind(disk.drafts) };
  const rig = new Rig(disk, { drafts: slow });
  await rig.receive(HELLO);
  await rig.receive({ type: "decision", action: "approve", drafts });
  expect(rig.state.state).toBe("off");
  expect(rig.replies()).toEqual([]);
  reading.open();
  await rig.engine.ready;
  await settle();
  expect(rig.desk.map(({ status }) => status)).toEqual(["logged", "logged"]);
  expect(rig.said).not.toContain("not here any more");
});

test("[SPD-3.a] [SPD-3.c] logged means gone from disk, also while the AI still talks, and a hub that dies then offers nothing again", async () => {
  const disk = new Disk();
  const couriers = new FakeCouriers();
  const call = couriers.callConnector.bind(couriers);
  const atCall: number[] = [];
  couriers.callConnector = (made) => {
    atCall.push(disk.remarks.disk.size);
    return call(made);
  };
  const rig = new Rig(disk, { couriers });
  rig.eye = () => undefined;
  rig.ai.script = async function* drafts({ prompt, tools }) {
    const input = { remarkId: prompt.remarkId, kind: "bug", title: "Total is wrong", happened: "It broke." };
    await tools.call("submit_issue_draft", input);
    yield { type: "text", text: "Drafted, and I keep talking" };
    await new Promise(() => undefined);
  };
  await rig.on(ALL);
  await rig.type("the total is wrong");
  await rig.time.advance(800);
  expect(rig.desk).toMatchObject([{ status: "waiting" }]);
  // The AI has not finished its turn, so the remark is still noted beside its draft.
  expect(disk.remarks.disk.size).toBe(1);
  await rig.approve(...rig.desk);
  expect(atCall).toEqual([0]);
  expect(rig.desk).toMatchObject([{ status: "logged" }]);
  expect([disk.remarks.disk.size, disk.drafts.disk.size, disk.evidence.kept.size]).toEqual([0, 0, 0]);
  // The picture comes only now. It must not write the remark down again.
  const [need] = rig.of("need");
  if (!need) throw new Error("no picture was asked for");
  await rig.receive(pictureFor(need));
  expect(disk.remarks.disk.size).toBe(0);
  rig.kill();
  const next = new Rig(disk);
  await next.hello();
  expect(next.desk).toEqual([]);
  expect(JSON.stringify(next.of("reply"))).not.toContain("the total is wrong");
});

test("[SPD-3.c] the person's words are called final only when they are written down, and typed words say that they were typed", async () => {
  const disk = new Disk();
  const writing = gate();
  const put = async (remark: unknown) => {
    await writing.closed;
    return disk.remarks.put(remark as never);
  };
  const slow = {
    put,
    all: disk.remarks.all.bind(disk.remarks),
    remove: disk.remarks.remove.bind(disk.remarks),
  };
  const rig = new Rig(disk, { remarks: slow });
  await rig.on();
  const id = await rig.type("the total is wrong");
  expect(echoes(rig, id)).toEqual([{ text: "the total is wrong", final: false, gone: undefined }]);
  expect(rig.of("reply").find((reply) => reply.id === `said-${id}`)?.typed).toBe(true);
  writing.open();
  await settle();
  expect(echoes(rig, id).at(-1)).toEqual({ text: "the total is wrong", final: true, gone: undefined });
  const spoken = await rig.speak("the label is cut off");
  expect(rig.replies("you").find((reply) => reply.id === `said-${spoken}`)).toMatchObject({ final: true });
  expect(rig.replies("you").find((reply) => reply.id === `said-${spoken}`)?.typed).toBeUndefined();
  // A disk that refuses says so, and the words are final all the same: the surface must not send them for ever.
  disk.remarks.isBroken = true;
  const lost = await rig.type("the button is cut off");
  await rig.time.advance(0);
  expect(echoes(rig, lost).at(-1)).toMatchObject({ final: true });
  expect(rig.replies("exploroo").some(({ text }) => text.includes("could not be noted on disk"))).toBe(true);
});

test("[SPD-3.c] a remark that is sent a second time is taken once, and its end is said again", async () => {
  const rig = new Rig();
  await rig.on();
  const id = await rig.type("the total is wrong");
  await rig.type("the total is wrong", { id });
  expect(rig.ai.prompts).toHaveLength(1);
  expect(rig.desk).toHaveLength(1);
  expect(echoes(rig, id).filter(({ final }) => final)).toHaveLength(2);
  // One the person threw away stays thrown away, though nothing of it is held any more.
  const thrown = await rig.begin("text");
  await rig.receive({ type: "remark", id: thrown, phase: "cancel" });
  await rig.type("the label is wrong", { id: thrown });
  expect(rig.ai.prompts).toHaveLength(1);
  expect(echoes(rig, thrown).every(({ gone }) => gone)).toBe(true);
});

test("[SPD-3.c] after a crash a remark the surface sends again is not drafted twice, whether it waits as a remark or in a draft", async () => {
  const disk = new Disk();
  const before = new Rig(disk);
  before.ai.next = [
    async function* drafts({ prompt, tools }) {
      await tools.call("submit_issue_draft", {
        remarkId: prompt.remarkId,
        kind: "bug",
        title: "T",
        happened: "H",
      });
      yield { type: "text", text: "Drafted." };
    },
    async function* hangs() {
      await new Promise(() => undefined);
      yield { type: "text", text: "" };
    },
  ];
  await before.on();
  const drafted = await before.type("the total is wrong");
  const kept = await before.type("the button is cut off");
  before.kill();
  const rig = new Rig(disk);
  await rig.on();
  // The start tried the kept remark again. From here on nothing new may come of the two.
  const prompts = rig.ai.prompts.length;
  const drafts = rig.desk.length;
  await rig.type("the total is wrong", { id: drafted });
  await rig.type("the button is cut off", { id: kept });
  expect(rig.ai.prompts).toHaveLength(prompts);
  expect(rig.desk).toHaveLength(drafts);
  expect(echoes(rig, drafted).at(-1)).toEqual({ text: "the total is wrong", final: true, gone: undefined });
  expect(
    rig
      .of("reply")
      .filter(({ id }) => id.startsWith("said-"))
      .every(({ typed }) => typed),
  ).toBe(true);
  expect(echoes(rig, kept).at(-1)).toEqual({ text: "the button is cut off", final: true, gone: undefined });
});

test("[SPD-3.c] a remark that is refused, has no voice or no words is ended for the surface too, so it is not sent for ever", async () => {
  const rig = new Rig();
  await rig.hello();
  const refused = await rig.begin("text");
  expect(echoes(rig, refused)).toEqual([{ text: "", final: true, gone: true }]);
  await rig.start();
  rig.speech.isBroken = true;
  const mute = await rig.begin("voice");
  expect(echoes(rig, mute)).toEqual([{ text: "", final: true, gone: true }]);
  rig.speech.isBroken = false;
  const silent = await rig.begin("voice");
  await rig.receive({ type: "remark", id: silent, phase: "end", at: rig.time.now() });
  expect(echoes(rig, silent)).toEqual([{ text: "", final: true, gone: true }]);
});

test("[SPD-3.c] words the person threw away while they were being written down do not come back", async () => {
  const disk = new Disk();
  const writing = gate();
  const put = async (remark: unknown) => {
    await writing.closed;
    return disk.remarks.put(remark as never);
  };
  const slow = {
    put,
    all: disk.remarks.all.bind(disk.remarks),
    remove: disk.remarks.remove.bind(disk.remarks),
  };
  const rig = new Rig(disk, { remarks: slow });
  rig.ai.next = [SCRIPTS.hangs()];
  await rig.on();
  const id = await rig.type("the total is wrong");
  await rig.receive({ type: "session", action: "stop" });
  await rig.decide({ action: "forget", remarkId: id });
  writing.open();
  await settle();
  expect(rig.replies("you")).toEqual([]);
  expect(echoes(rig, id).at(-1)).toEqual({ text: "", final: true, gone: true });
});
