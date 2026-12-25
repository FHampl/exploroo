/** Talking and typing: words while you speak, a spoken answer to a spoken remark, and capture that never waits. */
import type { Mark } from "@exploroo/protocol";
import { expect, test } from "vitest";
import { SCRIPTS } from "./testing/fake-ai.js";
import { Rig } from "./testing/rig.js";

const mark = (number: number, name: string): Mark => ({
  number,
  how: "picked",
  at: 0,
  target: { kind: "element", role: "button", name, box: { x: 1, y: 2, width: 30, height: 10 }, state: [] },
});

test("[TLK-3.b] words appear while the person still speaks, and the final words are sent once", async () => {
  const rig = new Rig();
  await rig.on();
  const id = await rig.begin("voice");
  rig.speech.understand("the total");
  rig.speech.understand("the total is wrong");
  const live = rig.of("reply").filter(({ from }) => from === "you");
  expect(live.map(({ text, final }) => [text, final])).toEqual([
    ["the total", false],
    ["the total is wrong", false],
  ]);
  await rig.receive({ type: "remark", id, phase: "end", at: rig.time.now() });
  expect(rig.replies("you")).toMatchObject([{ text: "the total is wrong", final: true, remarkId: id }]);
  expect(rig.ai.prompts[0]?.card).toContain("the total is wrong");
});

test("[TLK-3.d] sound goes to the speech engine and to nothing else", async () => {
  const rig = new Rig();
  await rig.on();
  const id = await rig.begin("voice");
  const samples = "AQACAAMABAA=";
  await rig.receive({ type: "remark", id, phase: "audio", sequence: 0, samples });
  await rig.receive({ type: "remark", id, phase: "audio", sequence: 0, samples });
  rig.speech.understand("the total is wrong");
  await rig.receive({ type: "remark", id, phase: "end", at: rig.time.now() });
  // Four samples, once: a piece that comes twice is heard once.
  expect(rig.speech.samples).toBe(4);
  const everything = JSON.stringify([rig.sent, rig.ai.prompts, [...rig.disk.remarks.disk.values()], rig.log]);
  expect(everything).not.toContain(samples);
});

test("[TLK-2.a] [TLK-2.d] the reply to a spoken remark is said aloud, two sentences at most", async () => {
  const rig = new Rig();
  rig.ai.script = SCRIPTS.says("Got it. The total ", "ignores the fee. I drafted it. And more. And more.");
  await rig.on();
  await rig.speak("the total is wrong");
  expect(rig.speaker.said).toEqual(["Got it.", "The total ignores the fee."]);
  const reply = rig.replies("exploroo").at(-1);
  expect(reply).toMatchObject({ aloud: true, final: true });
  expect(reply?.text).toBe("Got it. The total ignores the fee. I drafted it. And more. And more.");
});

test("[TLK-2.b] the reply to a typed remark makes no sound", async () => {
  const rig = new Rig();
  rig.ai.script = SCRIPTS.says("Got it. I drafted it.");
  await rig.on();
  await rig.type("the total is wrong");
  expect(rig.speaker.said).toEqual([]);
  expect(rig.replies("exploroo").at(-1)).toMatchObject({ aloud: false, text: "Got it. I drafted it." });
});

test("[TLK-2.b] a spoken reply stays silent when the person switched the voice off", async () => {
  const rig = new Rig();
  rig.ai.script = SCRIPTS.says("Got it.");
  await rig.on();
  await rig.decide({ action: "change", changes: [{ path: ["reply", "aloud"], value: false }] });
  await rig.speak("the total is wrong");
  expect(rig.speaker.said).toEqual([]);
});

test("[TLK-2.c] starting to talk stops a reply that is playing, and nothing more of it is said", async () => {
  const rig = new Rig();
  rig.ai.script = SCRIPTS.hangs("First sentence. Second ");
  await rig.on();
  await rig.speak("the total is wrong");
  expect(rig.speaker.said).toEqual(["First sentence."]);
  const hushes = rig.speaker.hushes;
  await rig.begin("voice");
  expect(rig.speaker.hushes).toBe(hushes + 1);
});

test("[TLK-3.a] a spoken remark without words says so plainly and costs no AI call", async () => {
  const rig = new Rig();
  await rig.on();
  const id = await rig.begin("voice");
  await rig.receive({ type: "remark", id, phase: "end", at: rig.time.now() });
  expect(rig.said).toContain("I did not hear any words");
  expect(rig.ai.prompts).toEqual([]);
  expect(rig.state).toMatchObject({ state: "on", drafting: 0 });
  expect(rig.disk.remarks.disk.size).toBe(0);
});

test("[TLK-1.a] a canceled remark is thrown away: no prompt, no draft, and its words leave the panel", async () => {
  const rig = new Rig();
  await rig.on();
  const id = await rig.begin("voice");
  rig.speech.understand("the total is");
  await rig.receive({ type: "remark", id, phase: "cancel" });
  expect(rig.speech.canceled).toBe(1);
  expect(rig.state.state).toBe("on");
  expect(rig.of("reply").map(({ text, gone }) => [text, gone])).toEqual([
    ["the total is", undefined],
    ["", true],
  ]);
  expect(rig.replies()).toEqual([]);
  await rig.receive({ type: "remark", id, phase: "end", at: rig.time.now(), text: "too late" });
  expect(rig.ai.prompts).toEqual([]);
  expect(rig.desk).toEqual([]);
  // A surface that connects now is not told about words that were taken back.
  const before = rig.of("reply").length;
  await rig.hello();
  expect(rig.of("reply")).toHaveLength(before);
});

test("[TLK-1.c] a typed remark with marks and a spoken one with marks both become drafts", async () => {
  const rig = new Rig();
  await rig.on();
  await rig.type("this [1] is cut off", { marks: [mark(1, "Save")] });
  const id = await rig.begin("voice", { marks: [mark(1, "Total")] });
  rig.speech.understand("this is wrong");
  await rig.receive({ type: "remark", id, phase: "end", at: rig.time.now() });
  const [typed, spoken] = rig.desk;
  expect(typed?.words[0]).toMatchObject({ text: "this [1] is cut off", spoken: false });
  expect(typed?.words[0]?.marks[0]?.target.name).toBe("Save");
  expect(spoken?.words[0]).toMatchObject({ spoken: true });
  expect(spoken?.words[0]?.text).toContain("[1]");
  expect(rig.ai.prompts[1]?.card).toContain("Total");
});

test("[SPD-2.a] a second remark is taken while the first is drafted, and both arrive in order", async () => {
  const rig = new Rig();
  rig.ai.next = [SCRIPTS.hangs()];
  await rig.on();
  const first = await rig.type("the total is wrong");
  const second = await rig.type("the button is cut off");
  expect(rig.state).toMatchObject({ state: "thinking", drafting: 2 });
  expect(rig.ai.prompts.map(({ remarkId }) => remarkId)).toEqual([first]);
  expect(rig.disk.remarks.disk.size).toBe(2);
  // The first AI call ends late. The second remark was captured long before.
  await rig.time.advance(130_000);
  expect(rig.ai.prompts.map(({ remarkId }) => remarkId)).toEqual([first, second]);
  expect(rig.desk.map((draft) => draft.remarkIds)).toEqual([[second]]);
  expect(rig.state).toMatchObject({ state: "waiting", drafting: 0, waiting: 1 });
});

test("[SPD-2.a] the state counts every remark that is being drafted and every draft that waits", async () => {
  const rig = new Rig();
  await rig.on();
  for (const words of ["one thing", "another thing", "a third thing"]) await rig.type(words);
  expect(rig.state).toMatchObject({ state: "waiting", drafting: 0, waiting: 3 });
  expect(rig.ai.prompts).toHaveLength(3);
});

test("[SEC-1.a] a remark made while no session is on is refused, and the reply says so", async () => {
  const rig = new Rig();
  await rig.hello();
  await rig.type("the total is wrong");
  expect(rig.said).toContain("No session is on");
  expect(rig.ai.prompts).toEqual([]);
});

test("[SEC-1.b] a remark from a site the session does not cover is refused", async () => {
  const rig = new Rig();
  await rig.on();
  await rig.type("the balance is wrong", { origin: "https://bank.test" });
  expect(rig.said).toContain("https://bank.test is not one of your sites");
  expect(rig.ai.prompts).toEqual([]);
  expect(rig.disk.remarks.disk.size).toBe(0);
});

test("[SPD-4.a] a remark that never ends is ended with what was heard, so the state never hangs", async () => {
  const rig = new Rig();
  await rig.on();
  await rig.begin("voice");
  rig.speech.understand("the total is wrong");
  expect(rig.state.state).toBe("listening");
  await rig.time.advance(21_000);
  expect(rig.ai.prompts[0]?.card).toContain("the total is wrong");
  expect(rig.state.state).toBe("waiting");
});

test("[TLK-3.a] a speech engine that does not start says so, and typing still works", async () => {
  const rig = new Rig();
  rig.speech.isBroken = true;
  await rig.on();
  await rig.begin("voice");
  expect(rig.said).toContain("did not start");
  expect(rig.state.state).toBe("on");
  await rig.type("the total is wrong");
  expect(rig.desk).toHaveLength(1);
});

test("[SEC-5.c] a key or a card number in the person's own words is masked before the AI, the disk and the draft", async () => {
  const rig = new Rig();
  await rig.on();
  const key = "sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789";
  const card = "4111 1111 1111 1111";
  await rig.type(`paying with card ${card} and key ${key} fails`);
  const id = await rig.begin("voice");
  rig.speech.understand(`the key ${key} is shown`);
  await rig.receive({ type: "remark", id, phase: "end", at: rig.time.now() });
  await rig.approve(...rig.desk);
  const disk = [[...rig.disk.remarks.disk.values()], [...rig.disk.drafts.disk.values()], rig.couriers.calls];
  const everything = JSON.stringify([rig.sent, rig.ai.prompts, disk, rig.log]);
  expect(everything).not.toContain(key);
  expect(everything).not.toContain(card);
  expect(rig.desk[0]?.words[0]?.text).toBe("paying with card [masked] and key [masked] fails");
  expect(rig.replies("you")[0]?.text).toBe("paying with card [masked] and key [masked] fails");
});

test("[SEC-5.c] a key that a page showed in a marked element is masked before it is kept or sent on", async () => {
  const rig = new Rig();
  await rig.on();
  const secret = "sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789";
  await rig.type("this [1] looks odd", { marks: [mark(1, `Key ${secret}`)] });
  const everything = JSON.stringify([rig.sent, rig.ai.prompts, [...rig.disk.remarks.disk.values()]]);
  expect(everything).not.toContain(secret);
  expect(rig.desk[0]?.words[0]?.marks[0]?.target.name).toContain("[masked]");
});
