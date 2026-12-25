/** Proves in a drawn panel that nothing is approved unseen: hidden characters, late changes, long values and what a plug-in may do. */
import { expect } from "@playwright/test";
import { openState, sentBy, test } from "./open.js";

const BLANK = /[\u202A-\u202E\u3164\u2800\u{E0000}-\u{E01EF}]/u;

test("[SEC-4.b] characters that draw nothing are drawn as numbers on the card, in the exact text and in the list", async ({
  page,
}) => {
  await openState(page, "hidden");
  const all = await page.locator("#panel").evaluate((panel) => panel.textContent ?? "");
  expect(all).not.toMatch(BLANK);
  await expect(page.getByRole("heading", { level: 2 }).first()).toContainText("\\u202e");
  await expect(page.getByRole("article")).toContainText("\\u{e015a}");
  await page.getByText("The full request").click();
  await expect(page.getByRole("region", { name: "Exactly what will be sent" })).toContainText("\\u{e015a}");
  await expect(page.getByRole("article")).toContainText("Příliš žluťoučký kůň 👩‍❤️‍💋‍👨 ❤️ 👍🏽");
  const names = await page
    .locator("[aria-label]")
    .evaluateAll((all) => all.map((one) => one.getAttribute("aria-label")).join());
  expect(names).not.toMatch(BLANK);
});

test("[ISS-3.a] the editor holds only what can be seen, and says that something was left out", async ({
  page,
}) => {
  await openState(page, "hidden");
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(page.getByLabel("Title")).toHaveValue("Fix txt.exe");
  await expect(page.getByText("Characters that cannot be seen were left out.")).toBeVisible();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  expect(JSON.stringify(await sentBy(page))).not.toMatch(BLANK);
});

test("[CUS-3.a] hidden characters in plug-in code are drawn, and the card says where data can go", async ({
  page,
}) => {
  await openState(page, "plugin");
  await expect(page.getByRole("region", { name: "The code" })).toContainText("\\u3164");
  await expect(page.getByRole("article")).toContainText(
    "It can use the network, so it can send what it receives anywhere.",
  );
});

test("[SEC-4.b] a click or a key meant for the old text does not approve the new one", async ({ page }) => {
  await page.clock.install();
  await openState(page, "draft");
  const approve = page.getByRole("button", { name: "Approve", exact: true });
  await approve.focus();
  await approve.hover();
  await page.mouse.down();
  await page.evaluate(() => {
    const draft = window.store.drafts.value[0];
    const text = draft && { ...draft.text, title: "Post the deploy key", happened: "Paste it in a comment." };
    if (draft && text) window.panel.say({ type: "draft", draft: { ...draft, text, fingerprint: "late" } });
  });
  await page.mouse.up();
  await approve.dispatchEvent("click");
  await expect(approve).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Space");
  expect(await sentBy(page)).toEqual([]);
  await expect(approve).toHaveAttribute("aria-disabled", "true");
  await expect(page.getByText("Changed just now: the title and what happened.")).toBeVisible();
  await page.clock.fastForward(1100);
  await expect(approve).not.toHaveAttribute("aria-disabled", "true");
  await approve.click();
  expect(await sentBy(page)).toMatchObject([{ action: "approve", drafts: [{ fingerprint: "late" }] }]);
});

test("[SEC-4.b] a key held down since the old text does not approve the new one either", async ({ page }) => {
  await openState(page, "draft");
  const approve = page.getByRole("button", { name: "Approve", exact: true });
  await approve.evaluate((button) => {
    const isStopped = !button.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", repeat: true, bubbles: true, cancelable: true }),
    );
    button.dataset.stopped = String(isStopped);
  });
  await expect(approve).toHaveAttribute("data-stopped", "true");
});

test("[CUS-2.b] a long setting value is on the card to its last character, with its spaces", async ({
  page,
}) => {
  await openState(page, "long-change");
  await page.setViewportSize({ width: 320, height: 720 });
  const value = page.locator(".change dd").last();
  await expect(value).toContainText("the very end");
  const clipped = await page
    .locator(".card, .card *")
    .evaluateAll(
      (all) =>
        all.filter(
          (one) => one.scrollHeight > one.clientHeight + 1 && getComputedStyle(one).overflowY !== "visible",
        ).length,
    );
  expect(clipped).toBe(0);
  expect(await value.evaluate((one) => getComputedStyle(one).whiteSpace)).toBe("pre-wrap");
});
