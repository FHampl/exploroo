/** The conversation: all of it open, the newest in view, your words beside the microphone, and a voice you can stop. */
import { expect } from "@playwright/test";
import { callsBy, openState, sentBy, test } from "./open.js";

const main = "main.sheet";

test("[TLK-9.a] everything said stays open, and the newest is in view without a press", async ({ page }) => {
  await openState(page, "conversing");
  await expect(page.getByText("Okay, let me look at this order.")).toBeVisible();
  await expect(page.locator("main details", { hasText: "let me look" })).toHaveCount(0);
  await expect(page.locator(".card")).toBeInViewport();
  await page.evaluate(() => {
    const line = { type: "reply", final: true, aloud: false, problem: false } as const;
    window.panel.say({ ...line, id: "n1", from: "you", text: "And one more thing.", remarkId: "r-n" });
    window.panel.say({ ...line, id: "n2", from: "exploroo", text: "Go on.", remarkId: "r-n" });
  });
  await expect(page.locator(".answer", { hasText: "Go on." })).toBeInViewport();
});

test("[TLK-9.a] while an answer grows line by line, what stands below it stays where it is", async ({
  page,
}) => {
  await openState(page, "conversing");
  const places = await page.evaluate(async () => {
    const { panel, store } = window;
    const line = { type: "reply", final: false, aloud: false, problem: false, remarkId: "r-n" } as const;
    const { state, drafts } = store.model.value;
    // With no draft the end of the conversation is in view.
    for (const draft of drafts) panel.say({ type: "draft", draft: { ...draft, status: "dismissed" } });
    if (state) panel.say({ ...state, state: "thinking", drafting: 1 });
    const grow = (lines: number) =>
      panel.say({ ...line, id: "n2", from: "exploroo", text: "One more line.\n".repeat(lines) });
    grow(1);
    await new Promise((resolve) => setTimeout(resolve, 900));
    const seen: number[] = [];
    // Few enough lines that the whole answer still fits.
    for (let frame = 0; frame < 30; frame += 1) {
      if (frame % 5 === 0) grow(2 + frame / 5);
      await new Promise(requestAnimationFrame);
      seen.push(document.querySelector(".thinking")?.getBoundingClientRect().top ?? 0);
    }
    return seen;
  });
  expect(Math.max(...places) - Math.min(...places)).toBeLessThan(2);
});

test("[TLK-9.a] scrolled back to read, nothing pulls the person away, and one press returns", async ({
  page,
}) => {
  await openState(page, "conversing");
  await expect(page.locator(".card")).toBeInViewport();
  await page.locator(main).hover();
  await page.mouse.wheel(0, -5000);
  await expect.poll(() => page.locator(main).evaluate((sheet) => sheet.scrollTop)).toBe(0);
  await page.evaluate(() => {
    const line = { type: "reply", final: true, aloud: false, problem: false } as const;
    window.panel.say({ ...line, id: "n2", from: "exploroo", text: "Go on.", remarkId: "r-n" });
  });
  const back = page.getByRole("button", { name: "Go to the latest" });
  await expect(back).toBeInViewport();
  expect(await page.locator(main).evaluate((sheet) => sheet.scrollTop)).toBe(0);
  await back.click();
  await expect(page.locator(".answer", { hasText: "Go on." })).toBeInViewport();
  await expect(back).toHaveCount(0);
});

test("[TLK-9.b] words being said appear beside the microphone and move nothing above", async ({ page }) => {
  await openState(page, "conversing");
  await page.waitForTimeout(600);
  const card = page.locator(".card");
  const before = await card.boundingBox();
  await page.evaluate(() =>
    window.panel.say({
      type: "reply",
      id: "said-live",
      from: "you",
      text: `${"and this is a much longer thing to say ".repeat(6)} approve it`,
      remarkId: "live",
      final: false,
      aloud: false,
      problem: false,
    }),
  );
  await expect(page.locator(".presence .said")).toContainText("approve it");
  await expect(page.locator("main")).not.toContainText("much longer thing");
  expect(await card.boundingBox()).toEqual(before);
});

test("[TLK-7.c] the sentence being said is underlined where it stands, and Skip stops the voice", async ({
  page,
}) => {
  await openState(page, "speaking");
  await expect(page.locator(".saying")).toHaveCount(1);
  await expect(page.getByText("Exploroo is talking. Speak up to interrupt it.")).toBeVisible();
  await page.getByRole("button", { name: "Skip" }).click();
  expect(await callsBy(page)).toContain("hush");
  await expect(page.locator(".saying")).toHaveCount(0);
});

test("[TLK-8.a] an order approves the draft on the desk, and the next one opens", async ({ page }) => {
  await openState(page, "conversing");
  await expect(page.locator(".card")).toContainText("Or say “approve it”");
  await page.waitForTimeout(1100);
  const title = await page.locator(".card-title").textContent();
  await page.evaluate(() => window.panel.say({ type: "order", order: "approve", saidId: "said-live" }));
  expect(await sentBy(page)).toMatchObject([{ action: "approve", drafts: [{ id: "total" }], spoken: true }]);
  await expect(page.locator(".card-title")).not.toHaveText(title ?? "");
  await page.evaluate(() => {
    const line = { type: "reply", final: true, aloud: true, problem: false, remarkId: "r-o" } as const;
    window.panel.say({ ...line, id: "o1", from: "you", text: "approve it" });
    window.panel.say({ ...line, id: "o2", from: "exploroo", text: "Logged. It is in Team tracker." });
  });
});
