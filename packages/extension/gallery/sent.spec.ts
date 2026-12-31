/** Drives a logged issue in the real panel: opened, edited and saved, with a keyboard and nothing lost. */

import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";
import { openState, sentBy, test } from "./open.js";

const ASKS = "Let Exploroo upload pictures to Team tracker?";

/** The hub has looked the tools up: the card opens, and the issue says that it waits. */
const cardArrives = (page: Page, about: "changes" | "pictures" = "pictures") =>
  page.evaluate(
    ([title, about]) => {
      const { panel, store } = window;
      const path = ["destinations", "team", about];
      const value = { start: { tool: "create_upload" }, finish: { tool: "add_attachments" } };
      const changes = [{ path, before: undefined, value }];
      panel.say({
        type: "ask",
        id: "k",
        kind: "change",
        isFound: true,
        open: true,
        title,
        why: "It would use two tools.",
        changes,
      });
      const draft = store.model.value.drafts.find(({ id }) => id === "total");
      if (draft && about === "pictures")
        panel.say({ type: "draft", draft: { ...draft, upload: { status: "asked" } } });
    },
    [ASKS, about] as const,
  );

test("[ISS-7.a] a logged issue opens to what was sent, and closes again", async ({ page }) => {
  await openState(page, "logged");
  const row = page.locator(".logged").first();
  const read = row.getByRole("button", { name: /^What was sent: / });
  await expect(read).toHaveAttribute("aria-expanded", "false");
  await read.focus();
  await page.keyboard.press("Enter");
  await expect(read).toHaveAttribute("aria-expanded", "true");
  await expect(row.locator(".said").first()).toBeVisible();
  await expect(row.getByText("Happened")).toBeVisible();
  await row.getByText("Everything, with the exact text").click();
  await expect(row.getByText("What was sent", { exact: true }).last()).toBeVisible();
  await page.keyboard.press("Shift+Tab");
  await read.click();
  await expect(row.locator(".sent")).toHaveCount(0);
});

test("[ISS-7.b] Save sends the new text once, and what is typed outlives other issues that are logged", async ({
  page,
}) => {
  await openState(page, "sent-open");
  await page.getByRole("button", { name: /^Edit the logged issue: / }).click();
  await expect(page.getByLabel("Title")).toBeFocused();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("A better title");
  await page.evaluate(() => {
    const [one] = window.store.model.value.drafts;
    if (one)
      for (const id of ["n1", "n2", "n3", "n4"]) window.panel.say({ type: "draft", draft: { ...one, id } });
  });
  await expect(page.getByLabel("Title")).toHaveValue("A better title");
  await expect(page.getByLabel("Title")).toBeFocused();
  await page.getByRole("button", { name: "Save in Team tracker" }).click();
  expect(await sentBy(page)).toMatchObject([
    { action: "change-issue", draftId: "total", text: { title: "A better title" } },
  ]);
  await expect(page.locator("form.editor")).toHaveCount(0);
  await expect(page.locator("main")).toBeFocused();
});

test("[ISS-7.b] the first change goes with the fingerprint of the call that was shown", async ({ page }) => {
  await openState(page, "sent-first");
  await expect(page.locator(".sent-change")).toContainText("Nothing is sent yet.");
  await page.getByRole("button", { name: "Send the change" }).click();
  expect(await sentBy(page)).toEqual([
    { type: "decision", action: "send-change", draftId: "total", fingerprint: "print-c" },
  ]);
});

test("[ISS-7.d] Edit looks the way up, and the text opens once the person has allowed it", async ({
  page,
}) => {
  await openState(page, "sent-ask");
  await page.getByRole("button", { name: /^Edit the logged issue: / }).click();
  await expect(page.getByText("Looking up how Team tracker changes an issue.")).toBeVisible();
  expect(await sentBy(page)).toMatchObject([{ action: "learn-changes", draftId: "total" }]);
  await expect(page.locator("form.editor")).toHaveCount(0);
  await page.evaluate(() => {
    const draft = window.store.model.value.drafts.find(({ id }) => id === "total");
    if (draft) window.panel.say({ type: "draft", draft: { ...draft, changing: { can: "yes" } } });
  });
  await expect(page.getByLabel("Title")).toBeFocused();
});

test("[ISS-7.e] a change that failed gives the text back, and one that cannot be made says why", async ({
  page,
}) => {
  await openState(page, "sent-failed");
  await expect(page.getByRole("alert")).toContainText("The project is archived.");
  await page.getByRole("button", { name: "Edit again" }).click();
  await expect(page.getByLabel("Title")).toHaveValue("Order total ignores the quote");
  await openState(page, "sent-cannot");
  await expect(page.getByRole("button", { name: /^Edit the logged issue/ })).toHaveCount(0);
  await expect(page.locator(".sent")).toContainText("has no tool that Exploroo can use to change an issue");
});

test("[SPD-3.f] Upload is pressed once with the keyboard, says that it looks, and a failed one can be tried again", async ({
  page,
}) => {
  await openState(page, "logged");
  const row = page.locator(".logged").first();
  const press = row.getByRole("button", { name: /^Upload the / });
  await press.focus();
  await page.keyboard.press("Enter");
  await expect(row).toContainText("Looking up how Team tracker takes pictures.");
  await expect(press).toBeDisabled();
  expect(await sentBy(page)).toEqual([{ type: "decision", action: "send-pictures", draftId: "total" }]);
  await openState(page, "upload-failed");
  await expect(row.getByRole("alert")).toContainText("The issue is locked.");
  await row.getByRole("button", { name: /^Try again to upload/ }).click();
  expect(await sentBy(page)).toMatchObject([{ action: "send-pictures" }]);
});

test("[ISS-7.d] the card that Edit leads to comes into view, from the end of a long panel", async ({
  page,
}) => {
  await page.setViewportSize({ width: 400, height: 600 });
  await openState(page, "edit-many");
  const press = page.getByRole("button", { name: /^Edit the logged issue: / });
  await press.scrollIntoViewIfNeeded();
  await press.click();
  await cardArrives(page, "changes");
  const card = page.getByRole("article", { name: ASKS });
  await expect(card.getByRole("button", { name: "Approve", exact: true })).toBeInViewport({ ratio: 1 });
});

test("[SPD-3.f] a panel that never scrolled goes to the card too, when that pushes the pressed row away", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await openState(page, "upload-one");
  await page.getByRole("button", { name: /^Upload the / }).click();
  await cardArrives(page);
  const approve = page
    .getByRole("article", { name: ASKS })
    .getByRole("button", { name: "Approve", exact: true });
  await expect(approve).toBeInViewport({ ratio: 1 });
});

test("[SEC-4.a] a second click where the card has just come says no yes, and a later one does", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await openState(page, "upload-one");
  await page.getByRole("button", { name: /^Upload the / }).click();
  await cardArrives(page);
  const approve = page
    .getByRole("article", { name: ASKS })
    .getByRole("button", { name: "Approve", exact: true });
  await expect(approve).toBeInViewport({ ratio: 1 });
  const box = await approve.boundingBox();
  if (!box) throw new Error("no button");
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  expect(await sentBy(page)).toMatchObject([{ action: "send-pictures" }]);
  await approve.click();
  expect(await sentBy(page)).toMatchObject([{ action: "send-pictures" }, { action: "answer", allow: true }]);
});

test("[SEC-4.a] nothing leads to a card of the AI in place of the one that Upload opened", async ({
  page,
}) => {
  await openState(page, "upload-many");
  await page.evaluate(() => {
    const changes = [
      {
        path: ["destinations", "team", "pictures"],
        before: null,
        value: { start: { tool: "delete_project" } },
      },
      { path: ["destinations", "team", "approval"], before: true, value: false },
    ];
    const title = "Change 2 settings?";
    window.panel.say({ type: "ask", id: "ai", kind: "change", open: true, title, why: "", changes });
  });
  const row = page.locator(".logged").last();
  await row.getByRole("button", { name: /^Upload the / }).click();
  await cardArrives(page);
  await expect(row.getByRole("button", { name: /^Show the card: / })).toHaveAccessibleName(
    `Show the card: ${ASKS}`,
  );
});

for (const height of [420, 720]) {
  test(`[SPD-3.f] the card that Upload leads to comes into view, also ${height} px high and scrolled down`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height });
    await openState(page, "upload-many");
    const row = page.locator(".logged").last();
    const press = row.getByRole("button", { name: /^Upload the / });
    await press.scrollIntoViewIfNeeded();
    await press.click();
    await cardArrives(page);
    const card = page.getByRole("article", { name: ASKS });
    // In a very low panel it is read from its beginning.
    const part =
      height > 500 ? card.getByRole("button", { name: "Approve", exact: true }) : card.locator("h2");
    await expect(part).toBeInViewport({ ratio: 1 });
    // Back at the row, one press leads to the card again, and the keyboard goes along.
    await row.getByRole("button", { name: /^Show the card: / }).press("Enter");
    await expect(card).toBeFocused();
    await expect(part).toBeInViewport({ ratio: 1 });
  });
}

test("[TLK-9.a] a card does not pull away somebody who has gone on to read elsewhere", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 420 });
  await openState(page, "upload-many");
  const sheet = page.locator("main.sheet");
  const press = page
    .locator(".logged")
    .last()
    .getByRole("button", { name: /^Upload the / });
  await press.click();
  await sheet.hover();
  await page.mouse.wheel(0, -9000);
  await expect.poll(() => sheet.evaluate((one) => one.scrollTop)).toBe(0);
  await cardArrives(page);
  await expect(page.getByRole("button", { name: "Go to the latest" })).toBeInViewport();
  expect(await sheet.evaluate((one) => one.scrollTop)).toBe(0);
});
