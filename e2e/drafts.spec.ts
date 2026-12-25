/** What a person does with drafts: several at once, approve, edit, correct, merge, dismiss, answer a question. */
import { expect, test } from "./kit/test.js";

const TITLE = (said: string) => `Seen: ${said}`;

test("[SPD-2.a][ISS-5.b][SPD-3.a] a second remark while the first is drafted: both arrive, one approval logs all", async ({
  desk,
}) => {
  const { home } = desk;
  await home.play([
    { when: "slow one", moves: [{ until: "go" }, { draft: {} }, { say: "Late, but here." }] },
  ]);
  const tester = await desk.start();
  await tester.say("The slow one");
  await expect(tester.panel.getByText("Your AI is reading the remark")).toBeVisible();
  await tester.say("The second one");
  await tester.say("The third one");
  await expect(tester.panel.getByText("Your AI is reading 3 remarks")).toBeVisible();
  await home.let("go");
  await expect(tester.panel.getByText("Late, but here.").first()).toBeAttached();
  // The first issue to a place shows its exact text, so it is approved by itself.
  await expect(tester.card(TITLE("The slow one"))).toBeVisible();
  await tester.approve(TITLE("The slow one"));
  await tester.logged(TITLE("The slow one"));
  await tester.button("Approve both").click();
  await tester.logged(TITLE("The third one"));
  await tester.logged(TITLE("The second one"));
  for (const said of ["slow one", "second one", "third one"]) {
    expect(home.issues().split(`## Seen: The ${said}`)).toHaveLength(2);
  }
  await expect.poll(() => home.evidenceBytes()).toBe(0);
  await tester.button("Stop").click();
  await expect(tester.panel.getByText("nothing on disk")).toBeVisible();
});

test("[ISS-5.a][ISS-3.a] an edit by hand changes the issue and never the person's words", async ({
  desk,
}) => {
  const tester = await desk.start();
  await tester.say("The colour is odd");
  await tester.card(TITLE("The colour is odd")).getByRole("button", { name: "Edit" }).click();
  await tester.panel.getByRole("textbox", { name: "Title" }).fill("Status colour is unreadable");
  await tester.panel.getByRole("textbox", { name: "Expected" }).fill("A darker grey");
  await tester.panel.getByRole("combobox", { name: "Priority" }).selectOption("high");
  await tester.button("Save").click();
  const card = tester.card("Status colour is unreadable");
  await expect(card.getByText("A darker grey").first()).toBeVisible();
  await expect(tester.panel.getByText("The colour is odd").first()).toBeVisible();
  await tester.approve("Status colour is unreadable");
  await tester.logged("Status colour is unreadable");
  const file = desk.home.issues();
  for (const part of [
    "Status colour is unreadable",
    "A darker grey",
    "high priority",
    "> The colour is odd",
  ]) {
    expect(file).toContain(part);
  }
});

test("[ISS-5.a] two remarks in a row make two drafts, though the first one is still open", async ({
  desk,
}) => {
  const tester = await desk.start();
  await tester.say("The total is wrong");
  await expect(tester.card(TITLE("The total is wrong"))).toBeVisible();
  await tester.say("The status is unreadable");
  await expect(tester.panel.getByText(", 2 drafts")).toBeAttached();
  expect(desk.home.noted("prompt").at(-1)?.text).not.toContain("about waiting draft");
});

test("[ISS-5.a][TLK-1.b] a second remark with a mark corrects the open draft", async ({ desk }) => {
  const tester = await desk.start("new-order.html");
  await tester.say("This ", { mark: "#total" }, " is cut off");
  await expect(tester.card(TITLE("This is cut off"))).toBeVisible();
  await tester.compose(["no, I meant the label ", { mark: "#instructions-label" }]);
  await tester.button("Correct the draft instead").click();
  await expect(tester.panel.getByText("Corrects the draft")).toBeVisible();
  await tester.field.press("Enter");
  await expect(tester.card(TITLE("no, I meant the label"))).toBeVisible();
  await expect(tester.panel.getByText("draft 1 of 1")).toBeVisible();
  const prompt = desk.home.noted("prompt").at(-1)?.text;
  expect(prompt).toContain("#instructions-label");
  expect(prompt).toContain("about waiting draft");
});

test("[ISS-5.a] two drafts become one, and one is dropped", async ({ desk }) => {
  const { home } = desk;
  const tester = await desk.start();
  await tester.say("First half");
  await expect(tester.card(TITLE("First half"))).toBeVisible();
  await tester.newRemark("Second half");
  await tester.newRemark("Not needed");
  await expect(tester.panel.getByText(", 3 drafts")).toBeAttached();
  await tester.button("Choose several").click();
  await tester.choose("Not needed");
  await tester.button("Dismiss 1").click();
  await expect(tester.panel.getByText(", 2 drafts")).toBeAttached();
  await tester.button("Choose several").click();
  await tester.choose("First half");
  await tester.choose("Second half");
  await tester.button("Merge into one").click();
  await tester.openOnly();
  await expect(tester.panel.getByText("draft 1 of 1")).toBeVisible();
  await tester.cards.getByRole("button", { name: "Approve", exact: true }).click();
  await expect.poll(() => home.issues()).toContain("> Second half");
  expect(home.issues()).toContain("> First half");
  expect(home.issues()).not.toContain("Not needed");
  await expect.poll(() => home.evidenceBytes()).toBe(0);
});

test("[ISS-4.a] the AI asks one question, and the answer reaches the same remark", async ({ desk }) => {
  await desk.home.play([
    { when: "colour", moves: [{ ask: "Which colour do you expect?" }] },
    { when: "dark green", moves: [{ draft: { title: "Status should be dark green" } }, { say: "Thanks." }] },
  ]);
  const tester = await desk.start();
  await tester.say("The colour is wrong");
  await expect(tester.panel.getByRole("heading", { name: "Which colour do you expect?" })).toBeVisible();
  await tester.say("Dark green");
  await expect(tester.card("Status should be dark green")).toBeVisible();
  const [asked, answered] = desk.home
    .noted("prompt")
    .map(({ text }) => /^Remark (\S+?)[,: ]/m.exec(text)?.[1]);
  expect(answered).toBe(asked);
});

test("[ISS-2.b] a draft without a kind or a title is refused, and the AI is told what is missing", async ({
  desk,
}) => {
  const { home } = desk;
  const halves = [
    { happened: "It broke.", title: "No kind" },
    { happened: "It broke.", kind: "bug" },
  ].map((half) => ({ tool: "submit_issue_draft" as const, input: { remarkId: "", ...half } }));
  await home.play([{ when: ".", moves: [...halves, { draft: {} }] }]);
  const tester = await desk.start();
  await tester.say("The total is wrong");
  await expect(tester.card(TITLE("The total is wrong"))).toBeVisible();
  const [noKind, noTitle, whole] = home.noted("answer");
  expect(noKind).toMatchObject({ ok: false, text: expect.stringContaining("kind is missing") });
  expect(noTitle).toMatchObject({ ok: false, text: expect.stringContaining("title is missing") });
  expect(whole).toMatchObject({ ok: true });
  await expect(tester.panel.getByText("draft 1 of 1")).toBeVisible();
});
