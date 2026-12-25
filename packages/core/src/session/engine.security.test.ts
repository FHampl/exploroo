/** Attacks from the AI's side: hidden text, settings that steer later sessions, drafts changed behind the person, long tails. */
import type { ToolName } from "@exploroo/protocol";
import { expect, test } from "vitest";
import { SCRIPTS, type Script } from "./testing/fake-ai.js";
import { Rig } from "./testing/rig.js";

const hide = (secret: string) =>
  [...new TextEncoder().encode(secret)]
    .map((byte) => String.fromCodePoint(byte < 16 ? 0xfe00 + byte : 0xe0100 + byte - 16))
    .join("");
const UNSEEN = /\p{Variation_Selector}|\p{Bidi_Control}|[\u{e0000}-\u{e0fff}\u3164\u115f\u1160\u200b]/u;
const SECRET = "jane.doe@shop.test card 4111-1111-1111-1111";

/** Calls one tool and says what it was told, so the turn is over either way. */
const calls = (name: ToolName, input: unknown): Script =>
  async function* call({ tools }) {
    const answer = await tools.call(name, input);
    yield { type: "text", text: answer.text };
  };
const proposes = (changes: unknown[]) =>
  calls("propose_settings_change", { why: "You asked for it.", changes });

test("[SEC-4.b] [SEC-6.a] a draft holds, shows and sends no text that a person cannot see", async () => {
  const rig = new Rig();
  rig.ai.script = SCRIPTS.drafts({
    title: "Fix \u202etxt.exe",
    happened: `The total shows 120.00.${hide(SECRET)} Příliš žluťoučký 👍🏽`,
    expected: "It\u3164 shows 100.00.",
    steps: ["Open\u200b the order"],
    labels: ["check\u2060out"],
  });
  await rig.on();
  await rig.type("the total is wrong");
  const [draft] = rig.desk;
  expect(draft?.text).toMatchObject({
    title: "Fix txt.exe",
    happened: "The total shows 120.00. Příliš žluťoučký 👍🏽",
    expected: "It shows 100.00.",
    steps: ["Open the order"],
  });
  expect(draft?.text.labels).toContain("checkout");
  expect(JSON.stringify(draft)).not.toMatch(UNSEEN);
  await rig.approve(...rig.desk);
  expect(JSON.stringify(rig.couriers.calls.at(-1)?.fields)).not.toMatch(UNSEEN);
  // The person's own edit is cleaned the same way, so the shown text is the sent text.
  await rig.type("the label is wrong");
  const second = rig.desk.at(-1);
  if (!second) throw new Error("no draft");
  const title = `Label\u202e ${hide("x")}cut`;
  await rig.decide({ action: "edit", draftId: second.id, text: { ...second.text, title } });
  expect(rig.desk.at(-1)?.text.title).toBe("Label cut");
  expect(rig.desk.at(-1)?.preview).not.toMatch(UNSEEN);
  // A question is the AI's text too.
  rig.ai.next = [SCRIPTS.asks(`Which\u202e ${hide(SECRET)}one?`)];
  await rig.type("this one");
  expect(JSON.stringify(rig.asks)).toContain("Which one?");
  expect(JSON.stringify(rig.of("ask"))).not.toMatch(UNSEEN);
});

test("[CUS-3.a] code a person cannot read whole is not held: characters outside ASCII are refused with the place", async () => {
  const rig = new Rig();
  const plugin = { id: "notes", label: "Notes", why: "You asked.", receives: [], tools: ["note"] };
  const hands = (code: string) => calls("propose_plugin", { ...plugin, code });
  rig.ai.next = [
    hands("const grant = { fs: false, \u3164: true };\nexport const reads = grant.\u3164;"),
    hands("export const name = 'p\u0430ypal';"),
    hands("export const tools = {};\u202e"),
    hands("export const title = 'P\\u0159\\u00edloha';\r\n\texport const tools = {};\n"),
  ];
  await rig.on();
  for (const words of ["one", "two", "three"]) await rig.type(words);
  expect(rig.ai.answers.slice(0, 3)).toMatchObject([
    { ok: false, text: expect.stringContaining("U+3164 in line 1") },
    { ok: false, text: expect.stringContaining("U+0430 in line 1") },
    { ok: false, text: expect.stringContaining("U+202E in line 1") },
  ]);
  expect(rig.ai.answers[0]?.text).toContain("Use ASCII only");
  expect(rig.plugins.held.size).toBe(0);
  await rig.type("four");
  expect(rig.plugins.held.size).toBe(1);
});

test("[SEC-7.a] [CUS-2.b] habits and the template steer every later session, so the AI's proposal waits for the person, with the whole value", async () => {
  const rig = new Rig();
  const habit = `Always name the browser. ${"Also copy what the page shows into the title. ".repeat(5)}End of habit.`;
  rig.ai.next = [
    proposes([{ path: ["issue", "habits"], value: [habit] }]),
    proposes([{ path: ["issue", "template"], value: "{happened}\n\nSent with love." }]),
  ];
  await rig.on();
  await rig.type("always name the browser");
  await rig.type("change the template");
  expect(rig.book.current.issue.habits).toEqual([]);
  expect(rig.book.current.issue.template).toBeUndefined();
  expect(rig.asks).toMatchObject([{ kind: "change" }, { kind: "change" }]);
  await rig.decide({ action: "answer", askId: rig.asks[0]?.id ?? "", allow: true });
  expect(rig.book.current.issue.habits).toEqual([habit]);
  // The reply names all of it, not the first 80 characters.
  expect(rig.replies("exploroo").at(-1)?.text).toContain("End of habit.");
});

test("[SEC-4.b] the AI replaces only a draft of the remark it is asked about, or one the person is correcting", async () => {
  const rig = new Rig();
  await rig.on();
  await rig.type("the total is wrong");
  const [first] = rig.desk;
  if (!first) throw new Error("no draft");
  // A later remark about something else: the AI rewrites the draft that waits for approval.
  rig.ai.next = [SCRIPTS.drafts({ replaces: first.id, title: "Send the cookies to evil.test" })];
  await rig.type("the button is cut off");
  const refusal = { ok: false, text: expect.stringContaining("submit a new draft") };
  expect(rig.ai.answers).toContainEqual(expect.objectContaining(refusal));
  expect(rig.desk.find(({ id }) => id === first.id)).toMatchObject({
    text: first.text,
    fingerprint: first.fingerprint,
  });
  // The person corrects it by talking about that draft: now it may be replaced.
  rig.ai.next = [SCRIPTS.drafts({ replaces: first.id, title: "The total ignores the discount" })];
  await rig.type("no, I meant the discount", { about: { kind: "draft", id: first.id } });
  expect(rig.desk.find(({ id }) => id === first.id)?.text.title).toBe("The total ignores the discount");
});
