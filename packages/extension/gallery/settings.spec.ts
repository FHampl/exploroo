/** Drives the settings the way a person does: a short list, one line open at a time, and never a silent wait. */
import { expect } from "@playwright/test";
import { openState, sentBy, test } from "./open.js";

test("[DSN-1.b] the settings are one short list that says how everything is, without scrolling", async ({
  page,
}) => {
  await page.setViewportSize({ width: 400, height: 720 });
  await openState(page, "settings");
  await expect(page.locator(".setting[open]")).toHaveCount(0);
  await expect(page.locator(".setting > summary")).toHaveText([
    /Where issues go.*Team tracker/,
    /AI.*Claude Code/,
    /Voice.*Heart/,
    /Sites.*2 sites/,
    /Issue words.*bug, improvement, question/,
    /Disk.*0\.4 of 200 MB/,
    /Settings file/,
  ]);
  const sheet = page.locator("main");
  expect(await sheet.evaluate((main) => main.scrollHeight - main.clientHeight)).toBeLessThanOrEqual(0);
});

test("[SPD-5.b] what needs doing is open at once, and the others that need it say so", async ({ page }) => {
  await openState(page, "settings-signed-out");
  await expect(page.locator(".setting[open] > summary")).toContainText("Where issues go");
  await expect(page.locator(".setting > summary", { hasText: "Voice" })).toContainText("Not ready");
});

test("[SPD-5.c] a tracker list that never comes says so, and a late one still shows", async ({ page }) => {
  await page.clock.install();
  await openState(page, "settings");
  await page.getByText("Where issues go").click();
  await page.getByText("Add a tracker").click();
  await expect(page.getByRole("status").filter({ hasText: "Fetching your connectors." })).toBeVisible();
  await expect(page.locator("details.adding .dots")).toBeVisible();
  await page.clock.fastForward(6000);
  await expect(page.getByRole("alert")).toContainText("Exploroo gave no answer.");
  await expect(page.locator("details.adding .dots")).toHaveCount(0);
  await page.getByRole("button", { name: "Look again" }).click();
  await expect(page.getByRole("alert")).toHaveCount(0);
  const find = { type: "decision", action: "find-trackers" };
  expect(await sentBy(page)).toEqual([find, find]);
  await page.clock.fastForward(6000);
  await page.evaluate(() =>
    window.panel.say({ type: "trackers", found: [{ name: "our-tracker", signedOut: false }] }),
  );
  await expect(page.getByRole("button", { name: "Pick our-tracker" })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});
