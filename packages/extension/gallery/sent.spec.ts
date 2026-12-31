/** Drives a logged issue in the real panel: opened, edited and saved, with a keyboard and nothing lost. */
import { expect } from "@playwright/test";
import { openState, sentBy, test } from "./open.js";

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
