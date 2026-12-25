/** Without any settings of the person's nothing starts and nothing is sent, and the voice model loads only for a session. */
import { expect, test } from "vitest";
import { ALL, Disk, NO_PICTURES, Rig } from "./testing/rig.js";

const BROKEN = '{ "privacy": { "mask": [';

test("[SEC-1.a] a broken settings file with no earlier settings starts no session and sends nothing", async () => {
  const disk = new Disk();
  const before = new Rig(disk);
  await before.on();
  await before.type("the total is wrong");
  const kept = await before.type("the button is cut off");
  const waiting = before.desk.map(({ id, fingerprint }) => ({ id, fingerprint }));
  before.kill();
  disk.settings = BROKEN as never;
  const rig = new Rig(disk);
  expect(rig.book.hasGood).toBe(false);
  await rig.hello();
  await rig.start();
  expect(rig.state.state).toBe("off");
  expect(rig.said).toContain("No earlier settings of yours are kept");
  expect(rig.said).toContain("has a mistake at the file: this is not valid JSON");
  expect(rig.said).toContain("Nothing starts and nothing is sent");
  // Neither the kept remark nor the waiting draft goes anywhere on the built-in settings.
  await rig.decide({ action: "approve", drafts: waiting });
  await rig.decide({ action: "retry", remarkId: kept });
  expect(rig.couriers.sent).toBe(0);
  expect(rig.ai.started).toEqual([]);
  expect(rig.desk.map(({ status }) => status)).toEqual(waiting.map(() => "waiting"));
  // Throwing away needs no settings.
  await rig.decide({ action: "dismiss", draftIds: waiting.map(({ id }) => id) });
  expect(rig.desk.filter(({ status }) => status === "waiting")).toEqual([]);
  // The file is right again: everything works as before.
  rig.book.load(new Disk().settings);
  rig.engine.settingsChanged();
  await rig.start();
  expect(rig.state.state).not.toBe("off");
});

test("[SEC-1.a] a settings file that breaks later leaves the last good settings in force, and says so", () => {
  const rig = new Rig();
  expect(rig.book.hasGood).toBe(true);
  const broken = rig.book.load(BROKEN);
  expect(broken).toMatchObject({ ok: false });
  expect(JSON.stringify(broken)).toContain("The last good settings stay in use.");
  expect(rig.book.hasGood).toBe(true);
  const none = new Rig(Object.assign(new Disk(), { settings: BROKEN })).book.load(BROKEN);
  expect(JSON.stringify(none)).not.toContain("stay in use");
  expect(JSON.stringify(none)).toContain("no session starts until the file is right");
});

test("[TLK-1.a] the voice model is loaded ahead when a session starts on a surface with a microphone, and not before", async () => {
  const rig = new Rig();
  await rig.hello(ALL);
  rig.engine.settingsChanged();
  await rig.time.advance(0);
  expect(rig.speech.prepared).toBe(0);
  await rig.start();
  expect(rig.speech.prepared).toBe(1);
  const deaf = new Rig();
  await deaf.hello({ ...NO_PICTURES, microphone: false });
  await deaf.start();
  expect(deaf.speech.prepared).toBe(0);
});
