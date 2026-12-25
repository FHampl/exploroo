/** What reaches the hub late or changes behind the AI's back: errors that arrive after their remark, drafts that left. */
import { expect, test } from "vitest";
import { SCRIPTS } from "./testing/fake-ai.js";
import { ALL, Rig } from "./testing/rig.js";

const failed = (at: number, address = "/api/quote") => ({
  at,
  kind: "request" as const,
  method: "POST",
  address,
  status: 500,
  message: "Internal Server Error",
});

const cards = (rig: Rig) => rig.ai.prompts.map(({ card }) => card);

test("[CTX-3.a] an error that happened before a remark but arrives after it is on the next card, and on no card twice", async () => {
  const rig = new Rig();
  let goOn: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    goOn = resolve;
  });
  const drafts = SCRIPTS.drafts();
  rig.ai.next = [
    async function* slow(turn) {
      await held;
      yield* drafts(turn);
    },
  ];
  await rig.on();
  await rig.time.advance(1000);
  const happened = rig.time.now();
  await rig.time.advance(100);
  await rig.type("the total is wrong");
  // The surface sends its journal in batches, so the failed request comes when the AI has the remark already.
  await rig.receive({ type: "journey", steps: [], trouble: [failed(happened)] });
  goOn();
  await rig.time.advance(1000);
  await rig.type("the quote failed");
  await rig.type("and the label is cut off");
  const [first, second, third] = cards(rig);
  expect(first).not.toContain("500");
  expect(second).toContain("/api/quote");
  expect(second).toContain("500");
  expect(third).not.toContain("500");
  // The AI never read it with the first remark, so it is not put under that draft behind its back.
  expect(rig.desk.map(({ trouble }) => trouble.length)).toEqual([0, 1, 0]);
});

test("[CTX-3.a] an error that arrives late joins the remark it came before, as long as the AI has not been given that remark", async () => {
  const rig = new Rig();
  await rig.on(ALL);
  await rig.time.advance(1000);
  const happened = rig.time.now();
  await rig.time.advance(100);
  const id = await rig.type("the total is wrong");
  // No picture comes, so the AI is asked after the short wait. The error comes within it.
  await rig.time.advance(200);
  await rig.receive({
    type: "journey",
    steps: [],
    trouble: [failed(happened), failed(rig.time.now(), "/api/later")],
  });
  expect(rig.ai.prompts).toEqual([]);
  await rig.time.advance(600);
  const [first] = cards(rig);
  expect(first).toContain("/api/quote");
  // What happened after the remark had ended belongs to the next one.
  expect(first).not.toContain("/api/later");
  expect(rig.disk.remarks.disk.size + rig.desk.length).toBeGreaterThan(0);
  expect(rig.desk[0]).toMatchObject({ remarkIds: [id], trouble: [{ address: "/api/quote" }] });
  await rig.time.advance(1000);
  await rig.type("the quote failed");
  await rig.time.advance(800);
  const [, second] = cards(rig);
  expect(second).toContain("/api/later");
  expect(second).not.toContain("/api/quote");
});

test("[ISS-5.a] [ISS-5.b] the next card tells the AI once which of its drafts were dismissed or logged meanwhile", async () => {
  const rig = new Rig();
  await rig.on();
  await rig.type("the total is wrong");
  await rig.type("the button is cut off");
  await rig.type("the label is wrong");
  const [total, button] = rig.desk;
  if (!total || !button) throw new Error("drafts were expected");
  expect(cards(rig)[2]).not.toContain("cannot be changed");
  await rig.decide({ action: "dismiss", draftIds: [total.id] });
  await rig.approve(button);
  await rig.type("the total is wrong again");
  const told = cards(rig)[3] ?? "";
  expect(told).toContain("Left the desk since your last card and cannot be changed:");
  expect(told).toContain(`${total.id} «${total.text.title}» dismissed`);
  expect(told).toContain(`${button.id} «${button.text.title}» logged`);
  // A dismissed draft is not "handled": what the person says now is drafted, also about the same thing.
  expect(told).toContain("Draft what this remark says in full, also where it names the same thing again.");
  // The one that still waits is named as waiting, as before.
  expect(told).toContain("Other drafts waiting:");
  await rig.type("one more thing");
  expect(cards(rig)[4]).not.toContain("Left the desk");
});
