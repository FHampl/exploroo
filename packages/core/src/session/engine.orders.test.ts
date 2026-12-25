/** Orders the person speaks: the hub passes them to the panel, and only the panel's answer approves anything. */
import { expect, test } from "vitest";
import { mark, target } from "../context/testing/samples.js";
import { SCRIPTS } from "./testing/fake-ai.js";
import { Rig, SOUND } from "./testing/rig.js";

async function say(rig: Rig, words: string, marked = false): Promise<string> {
  const id = await rig.begin("voice");
  await rig.receive({ type: "remark", id, phase: "listen" });
  await rig.receive({ type: "remark", id, phase: "audio", sequence: 0, samples: SOUND });
  rig.speech.understand(words);
  if (marked)
    await rig.receive({ type: "remark", id, phase: "mark", mark: mark(1, 0, { target: target("30.00") }) });
  await rig.receive({ type: "remark", id, phase: "end", at: rig.time.now() });
  return id;
}

async function withDraft(): Promise<Rig> {
  const rig = new Rig();
  await rig.on();
  await say(rig, "the total is wrong");
  expect(rig.desk).toHaveLength(1);
  return rig;
}

const lastLine = (rig: Rig) => rig.replies("exploroo").at(-1);

test("[TLK-8.a] an order goes to the panel and never to the AI, and by itself approves nothing", async () => {
  const rig = await withDraft();
  const id = await say(rig, "Okay, approve it.");
  expect(rig.of("order")).toEqual([{ type: "order", order: "approve", saidId: `said-${id}` }]);
  expect(rig.ai.prompts).toHaveLength(1);
  expect(rig.desk[0]?.status).toBe("waiting");
  expect(rig.couriers.calls).toEqual([]);
  expect(rig.replies("you").at(-1)).toMatchObject({ remarkId: id, text: "Okay, approve it.", final: true });
  expect(rig.broken).toEqual([]);
});

test("[TLK-8.a] the panel's answer approves the exact text, and the outcome is said aloud", async () => {
  const rig = await withDraft();
  const id = await say(rig, "approve it");
  const [draft] = rig.desk;
  if (!draft) throw new Error("no draft");
  const drafts = [{ id: draft.id, fingerprint: draft.fingerprint }];
  await rig.receive({ type: "decision", action: "approve", drafts, spoken: true });
  expect(rig.couriers.calls).toHaveLength(1);
  expect(lastLine(rig)).toMatchObject({ remarkId: id, aloud: true });
  expect(lastLine(rig)?.text).toMatch(/^Logged\. It is in /);
  expect(rig.speaker.said.at(-1)).toBe(lastLine(rig)?.text);
  await rig.time.advance(5000);
  expect(rig.said).not.toContain("The panel did not answer");
});

test("[TLK-8.d] an order nobody carries out is said to have done nothing", async () => {
  const rig = await withDraft();
  await say(rig, "approve it");
  await rig.time.advance(3000);
  expect(lastLine(rig)?.text).toContain("nothing was approved");
  await say(rig, "approve it");
  await rig.receive({ type: "decision", action: "pass", why: "page-sound" });
  expect(lastLine(rig)?.text).toContain("A page is playing sound");
  expect(rig.couriers.calls).toEqual([]);
});

test("[TLK-8.d] without a draft an order is answered at once and reaches no panel", async () => {
  const rig = new Rig();
  await rig.on();
  await say(rig, "approve it");
  expect(rig.of("order")).toEqual([]);
  expect(lastLine(rig)?.text).toBe("No draft is waiting for you.");
  expect(rig.ai.prompts).toEqual([]);
});

test("[TLK-8.b] the same words about something pointed at, or typed, are a remark", async () => {
  const rig = await withDraft();
  await say(rig, "approve it", true);
  await rig.type("approve it");
  expect(rig.of("order")).toEqual([]);
  expect(rig.ai.prompts).toHaveLength(3);
});

test("[TLK-8.a] an order ends sooner than a remark, so it feels obeyed", async () => {
  const rig = await withDraft();
  const id = await rig.begin("voice");
  await rig.receive({ type: "remark", id, phase: "listen" });
  await rig.receive({ type: "remark", id, phase: "audio", sequence: 0, samples: SOUND });
  rig.speech.understand("approve it");
  await rig.time.advance(1000);
  expect(rig.of("cut").map(({ remarkId }) => remarkId)).toEqual([id]);
});

test("[SEC-7.c] what Exploroo says aloud comes back as nothing, not even when it holds an order", async () => {
  const rig = new Rig();
  rig.ai.script = SCRIPTS.drafts({}, "It is on your desk. Approve it, please.");
  await rig.on();
  await say(rig, "the total is wrong");
  expect(rig.speaker.said).toContain("Approve it, please.");
  await say(rig, "approve it please");
  await say(rig, "is on your desk");
  expect(rig.of("order")).toEqual([]);
  expect(rig.ai.prompts).toHaveLength(1);
  await rig.time.advance(21_000);
  await say(rig, "approve it please");
  expect(rig.of("order")).toHaveLength(1);
});
