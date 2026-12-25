/** Slow, silent and broken speech: nothing a person said is lost, and the order of remarks holds. */
import { expect, test } from "vitest";
import { mark, target } from "../context/testing/samples.js";
import { Rig } from "./testing/rig.js";

const MARK = mark(1, 0, { target: target("30.00") });

/** A spoken remark that has ended, while the speech engine has not given its last words yet. */
async function spoken(rig: Rig, live?: string, marked = false): Promise<string> {
  rig.speech.ending = "held";
  const id = await rig.begin("voice");
  await rig.receive({ type: "remark", id, phase: "audio", sequence: 0, samples: "AAAAAAAA" });
  if (live !== undefined) rig.speech.understand(live);
  if (marked) await rig.receive({ type: "remark", id, phase: "mark", mark: MARK });
  await rig.receive({ type: "remark", id, phase: "end", at: rig.time.now() });
  return id;
}

const texts = (rig: Rig, from: "you" | "exploroo") => rig.replies(from).map(({ text }) => text);

test("[TLK-3.a] last words that take six seconds are waited for, and the panel shows that they are being written down", async () => {
  const rig = new Rig();
  await rig.on();
  const id = await spoken(rig);
  await rig.time.advance(1000);
  expect(rig.replies()).toEqual([]);
  await rig.time.advance(5000);
  expect(rig.ai.prompts).toEqual([]);
  expect(rig.said).not.toContain("I did not hear any words");
  expect(rig.replies("exploroo")).toMatchObject([
    { remarkId: id, text: "Still writing down your words.", final: false },
  ]);
  expect(rig.speech.canceled).toBe(0);
  rig.speech.release("the total is wrong");
  await rig.time.advance(0);
  expect(texts(rig, "you")).toEqual(["the total is wrong"]);
  expect(rig.replies("exploroo").map(({ text }) => text)).not.toContain("Still writing down your words.");
  expect(rig.ai.prompts).toMatchObject([{ remarkId: id }]);
  expect(rig.desk).toHaveLength(1);
});

test("[SPD-2.a] the next remark is taken while the one before is still written down, and both arrive in the order they were made", async () => {
  const rig = new Rig();
  await rig.on();
  const first = await spoken(rig, "the total");
  const second = await rig.type("the button is cut off");
  const third = await spoken(rig, "the label");
  // The typed words are shown at once, though the remark waits for its turn.
  expect(rig.of("reply").filter(({ remarkId }) => remarkId === second)).toMatchObject([
    { from: "you", text: "the button is cut off", final: false },
  ]);
  expect(rig.ai.prompts).toEqual([]);
  // The last words of the third come first. It still waits for the two before it.
  rig.speech.release("the total is wrong");
  rig.speech.release("the label is wrong");
  await rig.time.advance(0);
  expect(rig.ai.prompts.map(({ remarkId }) => remarkId)).toEqual([first, second, third]);
  expect(texts(rig, "you")).toEqual(["the total is wrong", "the button is cut off", "the label is wrong"]);
  expect(rig.replies("you").every(({ final }) => final)).toBe(true);
  expect(rig.desk).toHaveLength(3);
});

test("[TLK-3.a] [SPD-3.c] last words that never come cost a minute at most, and the words that were heard are kept", async () => {
  const rig = new Rig();
  await rig.on();
  const id = await spoken(rig, "the total is");
  await rig.time.advance(59_000);
  expect(rig.ai.prompts).toEqual([]);
  await rig.time.advance(1500);
  expect(rig.speech.canceled).toBe(1);
  expect(texts(rig, "you")).toEqual(["the total is"]);
  expect(texts(rig, "exploroo")[0]).toBe(
    "The speech on this device did not finish this remark, so its last words may be missing. What is written here went to your AI.",
  );
  expect(rig.ai.prompts).toMatchObject([{ remarkId: id }]);
  expect(rig.ai.prompts[0]?.card).toContain("last words may be missing");
  expect(rig.desk).toHaveLength(1);
});

test("[TLK-3.a] [SPD-3.c] a speech process that dies leaves the marks and the page of the remark, and says so at once", async () => {
  const rig = new Rig();
  rig.ai.script = async function* asks({ prompt, tools }) {
    await tools.call("ask_user", { remarkId: prompt.remarkId, question: "What did you say?" });
    yield { type: "text", text: "" };
  };
  await rig.on();
  const id = await spoken(rig, undefined, true);
  rig.speech.crash();
  await rig.time.advance(0);
  expect(texts(rig, "exploroo")[0]).toBe(
    "The speech on this device could not write down this remark. What you pointed at and the page as it was are kept. Your AI is told to ask you what you said.",
  );
  expect(rig.said).not.toContain("I did not hear any words");
  expect(rig.ai.prompts).toMatchObject([{ remarkId: id }]);
  expect(rig.ai.prompts[0]?.card).toContain("[1] cell «30.00»");
  expect(rig.ai.prompts[0]?.card).toContain("the words could not be written down. Do not guess them");
  // The answer joins the remark, with its mark.
  expect(rig.asks).toMatchObject([{ kind: "question" }]);
});

test("[SPD-3.c] a session that stops while words are still written down keeps the remark with what was heard", async () => {
  const rig = new Rig();
  await rig.on();
  const id = await spoken(rig, "the total is");
  await rig.receive({ type: "session", action: "stop" });
  expect(rig.speech.canceled).toBe(1);
  expect([...rig.disk.remarks.disk.keys()]).toEqual([id]);
  expect(texts(rig, "you")).toContain("the total is");
});
