/** The nine tools as the AI calls them: complete drafts, clear refusals, one question, changes and plug-ins. */
import type { Mark, Step } from "@exploroo/protocol";
import { expect, test } from "vitest";
import { acting, SCRIPTS, type Script } from "./testing/fake-ai.js";
import { Disk, Rig, SETTINGS, SHOP } from "./testing/rig.js";

const place = { origin: SHOP, address: `${SHOP}/orders/7`, title: "Order 7" };
const steps: Step[] = [
  { at: 1, kind: "open", place },
  { at: 2, kind: "click", place, target: { role: "button", name: "Save" } },
];
const mark = (number: number, name: string): Mark => ({
  number,
  how: "picked",
  at: 0,
  target: { kind: "element", role: "button", name, box: { x: 1, y: 2, width: 30, height: 10 }, state: [] },
});

/** Calls one tool and says what the hub answered. */
const calls = (name: Parameters<Parameters<Script>[0]["tools"]["call"]>[0], input: unknown): Script =>
  async function* call({ tools }) {
    const answer = await tools.call(name, input);
    yield { type: "text", text: answer.text };
  };

test("[ISS-2.a] a draft is complete: text, the person's words and marks, the page, the path, the errors, the preview", async () => {
  const disk = new Disk();
  const issue = {
    priority: { bug: "high", improvement: "low", question: "low" },
    labels: { bug: ["from-testing"] },
  };
  disk.settings = {
    ...SETTINGS,
    issue: { ...issue, labels: { bug: ["from-testing"], improvement: [], question: [] } },
  };
  const rig = new Rig(disk);
  rig.ai.script = SCRIPTS.drafts({ expected: "150.00", labels: ["checkout"] });
  await rig.on();
  const trouble = { at: rig.time.now() - 5, kind: "request", message: "Server error", status: 500 } as const;
  await rig.receive({ type: "journey", steps, trouble: [trouble] });
  const id = await rig.type("this [1] is wrong", { marks: [mark(1, "Total")] });
  expect(rig.desk).toHaveLength(1);
  expect(rig.desk[0]).toMatchObject({
    remarkIds: [id],
    status: "waiting",
    text: {
      kind: "bug",
      title: `Issue for ${id}`,
      expected: "150.00",
      priority: "high",
      labels: ["from-testing", "checkout"],
      steps: ["Open Order 7", 'Click button "Save"'],
    },
    words: [{ text: "this [1] is wrong", spoken: false, marks: [{ number: 1 }] }],
    place,
    path: steps,
    trouble: [{ message: "Server error", status: 500 }],
    destination: { id: "tracker", label: "Tracker" },
    firstHere: true,
  });
  expect(rig.desk[0]?.preview).toContain("create_issue");
  expect(rig.desk[0]?.fingerprint).not.toBe("");
  expect(rig.ai.answers.at(-1)?.text).toContain("Only their approval sends it");
});

test("[ISS-2.a] steps and priority named by the AI win over the path and the default", async () => {
  const rig = new Rig();
  rig.ai.script = SCRIPTS.drafts({ steps: ["Open the order", "Look at the total"], priority: "urgent" });
  await rig.on();
  await rig.receive({ type: "journey", steps, trouble: [] });
  await rig.type("the total is wrong");
  expect(rig.desk[0]?.text).toMatchObject({
    steps: ["Open the order", "Look at the total"],
    priority: "urgent",
  });
});

test("[ISS-2.b] a draft without a kind or a title is refused and the AI is told what is missing", async () => {
  const rig = new Rig();
  rig.ai.next = [
    acting(({ prompt, tools }) =>
      tools.call("submit_issue_draft", { remarkId: prompt.remarkId, happened: "It broke.", secret: 1 }),
    ),
  ];
  await rig.on();
  await rig.type("the total is wrong");
  const refusal = rig.ai.answers[0];
  expect(refusal?.ok).toBe(false);
  expect(refusal?.text).toMatch(/kind is missing/);
  expect(refusal?.text).toMatch(/title is missing/);
  expect(refusal?.text).toMatch(/no field called secret/);
  // It is asked once more, with the reason, and then drafts it.
  expect(rig.ai.prompts[1]?.card).toContain("your draft was refused");
  expect(rig.ai.prompts[1]?.card).toContain("kind is missing");
  expect(rig.desk).toHaveLength(1);
});

test("[ISS-2.b] a mark the remark does not have is refused with the ones it has", async () => {
  const rig = new Rig();
  rig.ai.next = [SCRIPTS.drafts({ marks: [3] })];
  await rig.on();
  await rig.type("this [1] is wrong", { marks: [mark(1, "Total")] });
  expect(rig.ai.answers[0]).toMatchObject({ ok: false, text: "This remark has only [1]." });
  expect(rig.desk).toHaveLength(1);
});

test("[TLK-5.a] one stream of speech with two problems gives two drafts, each with its own mark", async () => {
  const rig = new Rig();
  const first = SCRIPTS.drafts({ title: "The total is wrong", marks: [1] }, "");
  const second = SCRIPTS.drafts({ title: "The label is cut off", marks: [2] }, "Two drafts.");
  rig.ai.next = [
    async function* both(turn) {
      yield* first(turn);
      yield* second(turn);
    },
  ];
  await rig.on();
  const said = { marks: [mark(1, "Total"), mark(2, "Label")] };
  const id = await rig.speak("The total is wrong, and also this label is cut off", said);
  expect(rig.desk).toMatchObject([
    { remarkIds: [id], text: { title: "The total is wrong" }, words: [{ spoken: true }] },
    { remarkIds: [id], text: { title: "The label is cut off" }, words: [{ spoken: true }] },
  ]);
  const marked = rig.desk.map((draft) =>
    draft.words[0]?.marks.map(({ number, target }) => [number, target.name]),
  );
  expect(marked).toEqual([[[1, "Total"]], [[2, "Label"]]]);
  expect(rig.desk[0]?.words[0]?.text).toContain("The total is wrong, and also this label is cut off");
  expect(rig.state.waiting).toBe(2);
  expect(rig.disk.remarks.disk.size).toBe(0);
});

test("[ISS-5.a] talking about a waiting draft changes that draft and keeps both things said", async () => {
  const rig = new Rig();
  await rig.on();
  const first = await rig.type("the buton is cut off");
  const [draft] = rig.desk;
  if (!draft) throw new Error("no draft");
  rig.ai.script = acting(({ prompt, tools }) => {
    const input = {
      remarkId: prompt.remarkId,
      kind: "bug",
      title: "The label is cut off",
      happened: "The label.",
    };
    return tools.call("submit_issue_draft", { ...input, replaces: draft.id });
  });
  const second = await rig.type("no, I meant the label", { about: { kind: "draft", id: draft.id } });
  expect(rig.ai.prompts[1]?.card).toContain(draft.id);
  expect(rig.desk).toHaveLength(1);
  expect(rig.desk[0]).toMatchObject({
    id: draft.id,
    remarkIds: [first, second],
    text: { title: "The label is cut off" },
    words: [{ text: "the buton is cut off" }, { text: "no, I meant the label" }],
  });
  expect(rig.desk[0]?.fingerprint).not.toBe(draft.fingerprint);
});

test("[ISS-5.d] a draft that is sent or on its way is never replaced", async () => {
  const rig = new Rig();
  await rig.on();
  await rig.type("the button is cut off");
  const [draft] = rig.desk;
  if (!draft) throw new Error("no draft");
  await rig.approve(draft);
  rig.ai.next = [SCRIPTS.drafts({ replaces: draft.id }, ""), SCRIPTS.silent()];
  await rig.type("no, I meant the label");
  expect(rig.ai.answers.at(-1)).toMatchObject({ ok: false });
  expect(rig.ai.answers.at(-1)?.text).toContain("already sent or on its way");
  expect(rig.desk).toMatchObject([{ id: draft.id, status: "logged", text: draft.text }]);
  expect(rig.couriers.sent).toBe(1);
});

test("[ISS-4.a] the AI asks one question, and the answer goes back to the same remark", async () => {
  const rig = new Rig();
  rig.ai.next = [SCRIPTS.asks("Which total do you mean?")];
  await rig.on();
  const id = await rig.type("the total is wrong");
  const [ask] = rig.asks;
  expect(ask).toMatchObject({ kind: "question", title: "Which total do you mean?", remarkId: id });
  expect(rig.state).toMatchObject({ state: "waiting", drafting: 0 });
  expect(rig.disk.remarks.disk.has(id)).toBe(true);
  const answer = await rig.type("the one on the invoice", { about: { kind: "ask", id: ask?.id ?? "" } });
  expect(rig.asks).toEqual([]);
  expect(rig.ai.prompts[1]).toMatchObject({ remarkId: id });
  expect(rig.ai.prompts[1]?.card).toContain("Which total do you mean?");
  expect(rig.ai.prompts[1]?.card).toContain("the one on the invoice");
  expect(rig.desk).toMatchObject([
    { remarkIds: [id], words: [{ text: "the total is wrong" }, { text: "the one on the invoice" }] },
  ]);
  expect(rig.replies("you").map(({ remarkId }) => remarkId)).toEqual([id, id]);
  expect(answer).not.toBe(id);
  expect(rig.disk.remarks.disk.size).toBe(0);
});

test("[ISS-4.a] a second question while one waits is refused, and a spoken remark hears its question", async () => {
  const rig = new Rig();
  rig.ai.next = [SCRIPTS.asks("Which total?"), SCRIPTS.asks("Which button?"), SCRIPTS.drafts()];
  await rig.on();
  await rig.speak("the total is wrong");
  expect(rig.speaker.said).toEqual(["Which total?"]);
  await rig.type("the button is cut off");
  expect(rig.asks).toHaveLength(1);
  expect(rig.ai.answers[1]).toMatchObject({ ok: false });
  expect(rig.ai.answers[1]?.text).toContain("A question is already waiting");
  // Asked once more, it drafts with what it knows.
  expect(rig.desk).toHaveLength(1);
});

test("[ISS-4.a] a remark that names no question is a new remark, and a skipped question is drafted with the doubt", async () => {
  const rig = new Rig();
  rig.ai.next = [SCRIPTS.asks("Which total?")];
  await rig.on();
  const asked = await rig.type("the total is wrong");
  const other = await rig.type("the button is cut off");
  expect(rig.ai.prompts[1]).toMatchObject({ remarkId: other });
  expect(rig.asks).toHaveLength(1);
  await rig.decide({ action: "answer", askId: rig.asks[0]?.id ?? "", allow: false });
  expect(rig.asks).toEqual([]);
  expect(rig.ai.prompts[2]).toMatchObject({ remarkId: asked });
  expect(rig.ai.prompts[2]?.card).toContain("skipped your question");
  expect(rig.desk.map((draft) => draft.remarkIds)).toEqual([[other], [asked]]);
});

test("[CTX-2.b] the reading tools answer from what the hub holds, as data", async () => {
  const rig = new Rig();
  await rig.on();
  const trouble = { at: 3, kind: "console", message: "TypeError: total is undefined" } as const;
  await rig.receive({ type: "journey", steps, trouble: [trouble] });
  rig.ai.next = [calls("get_journey", { from: 0, count: 10 }), calls("get_errors", {})];
  await rig.type("what did I do?");
  await rig.type("and what went wrong?");
  expect(rig.ai.answers[0]?.text).toContain("Save");
  expect(rig.ai.answers[1]?.text).toContain("TypeError: total is undefined");
});

test("[SEC-6.a] a tool the hub does not have, and a hand-in outside a turn, are refused", async () => {
  const rig = new Rig();
  let late: Parameters<Script>[0]["tools"] | undefined;
  rig.ai.next = [
    async function* odd({ tools }) {
      late = tools;
      const answer = await tools.call("delete_everything" as "get_errors", {});
      yield { type: "text", text: answer.text };
    },
  ];
  await rig.on();
  const id = await rig.type("hello");
  expect(rig.said).toContain("There is no such tool");
  const input = { remarkId: id, kind: "bug", title: "Made up later", happened: "Nothing." };
  const answer = await late?.call("submit_issue_draft", input);
  expect(answer).toMatchObject({ ok: false, text: "No remark is open for you now. Wait for the next card." });
  expect(rig.desk).toEqual([]);
});
