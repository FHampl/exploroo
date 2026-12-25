/** Listening that stays on: where one remark ends, what is not said aloud, and what leaves nothing behind. */
import { expect, test } from "vitest";
import { Rig } from "./testing/rig.js";

async function listening(rig: Rig): Promise<string> {
  const id = await rig.begin("voice");
  await rig.receive({ type: "remark", id, phase: "listen" });
  await rig.receive({ type: "remark", id, phase: "audio", sequence: 0, samples: "AAAAAAAA" });
  return id;
}

const cuts = (rig: Rig) => rig.of("cut").map(({ remarkId }) => remarkId);
const end = (rig: Rig, id: string) => rig.receive({ type: "remark", id, phase: "end", at: rig.time.now() });

test("[TLK-7.a] a pause after the last new word cuts the remark, and words that repeat are silence", async () => {
  const rig = new Rig();
  await rig.on();
  const id = await listening(rig);
  rig.speech.understand("the total");
  await rig.time.advance(1500);
  rig.speech.understand("the total is wrong");
  await rig.time.advance(1500);
  rig.speech.understand("the total is wrong");
  expect(cuts(rig)).toEqual([]);
  await rig.time.advance(500);
  expect(cuts(rig)).toEqual([id]);
  await end(rig, id);
  expect(rig.desk).toHaveLength(1);
});

test("[TLK-7.a] a held remark is never cut", async () => {
  const rig = new Rig();
  await rig.on();
  await rig.begin("voice");
  rig.speech.understand("the total");
  await rig.time.advance(10_000);
  expect(cuts(rig)).toEqual([]);
});

test("[TLK-7.c][TLK-7.e] what was heard while listening is answered in writing, and the AI is told it may be mere talk", async () => {
  const rig = new Rig();
  await rig.on();
  const id = await listening(rig);
  rig.speech.understand("the total is wrong");
  await end(rig, id);
  expect(rig.replies("exploroo").map(({ aloud }) => aloud)).not.toContain(true);
  expect(rig.speaker.said).toEqual([]);
  expect(rig.ai.prompts[0]?.card).toContain("microphone left open");
});

test("[TLK-7.d] a quiet stretch is cut and leaves nothing: no words, no draft, no AI", async () => {
  const rig = new Rig();
  await rig.on();
  const id = await listening(rig);
  await rig.time.advance(15_000);
  expect(cuts(rig)).toEqual([id]);
  await end(rig, id);
  expect(rig.replies("exploroo")).toEqual([]);
  expect(rig.replies("you").filter(({ gone }) => !gone)).toEqual([]);
  expect(rig.ai.prompts).toEqual([]);
});

test("[TLK-7.d] on another page a stretch without words starts over, and one with words goes on", async () => {
  const rig = new Rig();
  await rig.on();
  const quiet = await listening(rig);
  const step = { kind: "navigate" as const, at: rig.time.now(), place: rig.place() };
  await rig.receive({ type: "journey", steps: [step], trouble: [] });
  expect(cuts(rig)).toEqual([quiet]);
  await end(rig, quiet);
  const talking = await listening(rig);
  rig.speech.understand("this page");
  await rig.receive({ type: "journey", steps: [step], trouble: [] });
  expect(cuts(rig)).toEqual([quiet]);
  await end(rig, talking);
});

test("[TLK-7.d] a lone oh or hmm is not a remark", async () => {
  const rig = new Rig();
  await rig.on();
  const id = await listening(rig);
  rig.speech.understand("Oh. Hmm,");
  await end(rig, id);
  expect(rig.ai.prompts).toEqual([]);
  expect(rig.replies("you").filter(({ gone }) => !gone)).toEqual([]);
});

test.each([
  ["A", 0],
  ["42", 1],
])("[TLK-7.d] the stray letter a quiet room gives is not a remark, a number is: %s", async (words, asked) => {
  const rig = new Rig();
  await rig.on();
  const id = await listening(rig);
  rig.speech.understand(words);
  await end(rig, id);
  expect(rig.ai.prompts).toHaveLength(asked);
});
