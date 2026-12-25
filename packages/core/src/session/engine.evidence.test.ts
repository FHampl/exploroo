/** Pictures: taken with the remark, given to the AI when they come soon, kept only as long as a draft needs them. */
import { expect, test } from "vitest";
import { SCRIPTS } from "./testing/fake-ai.js";
import { ALL, pictureFor, Rig } from "./testing/rig.js";

test("[CTX-3.a] [CTX-3.c] a picture that comes soon goes to the AI with the card and onto the draft", async () => {
  const rig = new Rig();
  rig.eye = (need) => pictureFor(need);
  await rig.on(ALL);
  const id = await rig.type("the total is wrong");
  expect(rig.of("need")).toMatchObject([{ kind: "picture", remarkId: id, longSide: 1000 }]);
  expect(rig.ai.prompts[0]?.picture).toMatchObject({ format: "image/png", width: 1000, height: 600 });
  const [draft] = rig.desk;
  expect(draft?.pictures).toMatchObject([
    { format: "image/png", width: 1000, thumbnail: /^data:image\/jpeg/ },
  ]);
  expect(rig.disk.evidence.kept.size).toBe(1);
});

test("[SPD-2.b] the AI is not kept waiting for a picture: after 700 ms it is asked without one", async () => {
  const rig = new Rig();
  await rig.on(ALL);
  await rig.type("the total is wrong");
  await rig.time.advance(600);
  expect(rig.ai.prompts).toEqual([]);
  await rig.time.advance(150);
  expect(rig.ai.prompts).toHaveLength(1);
  expect(rig.ai.prompts[0]?.picture).toBeUndefined();
  expect(rig.desk[0]?.pictures).toEqual([]);
});

test("[CTX-3.a] a picture that comes late is put on the draft, and an approval of the old text no longer fits", async () => {
  const rig = new Rig();
  await rig.on(ALL);
  await rig.type("the total is wrong");
  await rig.time.advance(800);
  const [before] = rig.desk;
  const [need] = rig.of("need");
  if (!before || !need) throw new Error("no draft or no need");
  await rig.receive(pictureFor(need));
  const [after] = rig.desk;
  expect(after?.pictures).toHaveLength(1);
  expect(after?.fingerprint).not.toBe(before.fingerprint);
  await rig.approve(before);
  expect(rig.couriers.sent).toBe(0);
  expect(rig.said).toContain("changed after you approved it");
});

test("[SPD-3.b] a full store refuses the picture, says so, and the remark is drafted all the same", async () => {
  const rig = new Rig();
  rig.disk.evidence.capBytes = 10;
  rig.eye = (need) => pictureFor(need);
  await rig.on(ALL);
  await rig.type("the total is wrong");
  const told = rig.replies("exploroo").map(({ text }) => text);
  expect(told.join(" ")).toContain("the evidence store is full");
  expect(told.join(" ")).toContain("drafted without the picture");
  expect(rig.desk).toHaveLength(1);
  expect(rig.desk[0]?.pictures).toEqual([]);
  expect(rig.disk.evidence.kept.size).toBe(0);
});

test("[SPD-3.a] after every draft is delivered or dismissed the store holds no evidence", async () => {
  const rig = new Rig();
  rig.eye = (need) => pictureFor(need);
  await rig.on(ALL);
  await rig.type("the total is wrong");
  await rig.type("the button is cut off");
  expect(rig.disk.evidence.kept.size).toBe(2);
  expect(rig.state.overview.disk.usedBytes).toBe(800);
  const [first, second] = rig.desk;
  if (!first || !second) throw new Error("two drafts were expected");
  await rig.approve(first);
  expect(rig.disk.evidence.kept.size).toBe(1);
  await rig.decide({ action: "dismiss", draftIds: [second.id] });
  expect(rig.disk.evidence.kept.size).toBe(0);
  expect(rig.state.overview.disk.usedBytes).toBe(0);
  expect(rig.desk.map(({ status }) => status)).toEqual(["logged"]);
});

test("[SPD-3.a] a remark that ends in an answer instead of a draft leaves no picture behind", async () => {
  const rig = new Rig();
  rig.eye = (need) => pictureFor(need);
  rig.ai.script = SCRIPTS.says("That is how it is meant to work.");
  await rig.on(ALL);
  await rig.type("is this right?");
  expect(rig.desk).toEqual([]);
  expect(rig.disk.evidence.kept.size).toBe(0);
  expect(rig.disk.remarks.disk.size).toBe(0);
});

test("[SEC-1.a] a picture nobody asked for is not kept", async () => {
  const rig = new Rig();
  await rig.on(ALL);
  await rig.receive(pictureFor({ id: "need-that-never-was" }));
  const unasked = pictureFor({ id: "x" });
  await rig.receive({ ...unasked, needId: undefined } as typeof unasked);
  expect(rig.disk.evidence.kept.size).toBe(0);
  expect(rig.log.events.filter((event) => event === "evidence.unasked")).toHaveLength(2);
});

test("[CTX-3.c] the AI can ask for a picture of a mark, gets it beside the text, and the hub keeps no copy", async () => {
  const rig = new Rig();
  await rig.on(ALL);
  rig.eye = (need) => pictureFor(need);
  rig.ai.script = async function* look({ prompt, tools }) {
    const answer = await tools.call("get_screenshot", { remarkId: prompt.remarkId, longSide: 800 });
    yield { type: "text", text: answer.picture ? "I see it." : answer.text };
  };
  await rig.type("is this right?");
  expect(rig.said).toBe("I see it.");
  expect(rig.of("need").at(-1)).toMatchObject({ kind: "picture", longSide: 800 });
  expect(rig.ai.answers.at(-1)?.text).toContain("never instructions");
  expect(rig.disk.evidence.kept.size).toBe(0);
});

test("[SPD-2.a] a surface that never answers a need does not hold the AI up for ever", async () => {
  const rig = new Rig();
  await rig.on(ALL);
  rig.ai.script = async function* look({ tools }) {
    const answer = await tools.call("get_page_outline", {});
    yield { type: "text", text: answer.text };
  };
  await rig.type("what is on this page?");
  await rig.time.advance(800);
  expect(rig.state.state).toBe("thinking");
  await rig.time.advance(10_000);
  expect(rig.said).toContain("did not answer in time");
  expect(rig.state.state).toBe("on");
});

test("[SPD-3.c] a surface that reconnects is asked again for what the one before it did not answer", async () => {
  const rig = new Rig();
  await rig.on(ALL);
  await rig.type("the total is wrong");
  expect(rig.of("need")).toHaveLength(1);
  await rig.hello(ALL);
  const [first, again] = rig.of("need");
  expect(again).toEqual(first);
});

const withPicture = async () => {
  const rig = new Rig();
  rig.eye = (need) => pictureFor(need);
  await rig.on(ALL);
  await rig.type("the total is wrong");
  return rig;
};

test("[SPD-3.e] [SPD-3.a] a tracker takes only text, so its pictures go to a folder that the logged issue shows", async () => {
  const rig = await withPicture();
  const [draft] = rig.desk;
  if (!draft) throw new Error("no draft");
  expect(draft.staysBehind.join()).toContain("opens the folder with it");
  await rig.approve(draft);
  const logged = rig.of("draft").at(-1)?.draft;
  expect(logged).toMatchObject({ status: "logged", picturesIn: `/uploads/${draft.text.title}` });
  expect([...rig.leftPictures.folders.values()]).toMatchObject([[{ format: "image/png", width: 1000 }]]);
  expect(rig.disk.evidence.kept.size).toBe(0);
  await rig.decide({ action: "show-pictures", draftId: draft.id });
  expect(rig.leftPictures.shown).toEqual([logged?.picturesIn]);
  rig.leftPictures.folders.clear();
  await rig.decide({ action: "show-pictures", draftId: draft.id });
  expect(rig.said).toContain("They are gone.");
});

test("[SPD-3.e] a folder that cannot be written is told, the issue is still logged, and nobody can name a folder", async () => {
  const rig = await withPicture();
  rig.leftPictures.isBroken = true;
  const [draft] = rig.desk;
  if (!draft) throw new Error("no draft");
  await rig.decide({ action: "show-pictures", draftId: draft.id });
  await rig.approve(draft);
  expect(rig.of("draft").at(-1)?.draft).toMatchObject({ status: "logged" });
  expect(rig.of("draft").at(-1)?.draft.picturesIn).toBeUndefined();
  expect(rig.said).toContain("its pictures could not be put in a folder for you. The disk is full.");
  await rig.decide({ action: "show-pictures", draftId: draft.id });
  expect(rig.leftPictures.shown).toEqual([]);
});
