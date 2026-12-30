/** Takes a picture of every state at two widths and measures what a picture cannot prove: contrast, names, sizes and motion. */
import { fileURLToPath } from "node:url";
import { expect, type Page } from "@playwright/test";
import { auditPage } from "./audit.js";
import { openState, test } from "./open.js";

const NAMES = [
  "off",
  "off-new-site",
  "off-drafts",
  "off-refused",
  "first-remark",
  "draft",
  "thinking",
  "listening",
  "listening-start",
  "conversing",
  "speaking",
  "approval",
  "plugin",
  "question",
  "logged",
  "typing",
  "correcting",
  "editing",
  "choosing",
  "many",
  "long",
  "failed",
  "unknown",
  "unhealthy",
  "connecting",
  "hub-missing",
  "lost",
  "settings",
  "first-here",
  "first-in-list",
  "hidden",
  "changed-late",
  "long-change",
  "outside",
  "outside-tab",
  "outside-hidden",
  "outside-nothing",
  "off-hidden",
  "off-signed-out",
  "settings-signed-out",
  "settings-changed",
  "off-natural",
  "trackers",
  "trackers-finding",
  "tracker-reading",
  "tracker-ready",
  "tracker-needs",
  "tracker-learning",
  "tracker-learned",
  "tracker-problem",
  "refused",
  "refused-filled",
  "test-issue",
  "sent-open",
  "sent-ask",
  "sent-asked",
  "sent-editing",
  "sent-first",
  "sent-changed",
  "sent-failed",
  "sent-cannot",
  "sent-long",
  "upload-asked",
  "upload-sending",
  "upload-done",
  "upload-failed",
  "upload-cannot",
  "upload-long",
];
const SHOTS = fileURLToPath(new URL("./.shots/", import.meta.url));

/** Tall enough to hold everything, so nothing hides below the fold of the picture. */
async function stretch(page: Page, width: number): Promise<void> {
  const hidden = await page.locator("main").evaluate((sheet) => sheet.scrollHeight - sheet.clientHeight);
  await page.setViewportSize({ width, height: 720 + Math.max(0, hidden) });
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
}

for (const name of NAMES) {
  test(`[DSN-1.b] [DSN-1.d] ${name} is readable, named and big enough at 400 and 320 px`, async ({
    shared,
  }) => {
    for (const width of [400, 320]) {
      await shared.setViewportSize({ width, height: 720 });
      if (width === 400) await openState(shared, name);
      await stretch(shared, width);
      await shared.screenshot({ path: `${SHOTS}${name}-${width}.png` });
      expect(await shared.evaluate(auditPage), `${width} px`).toEqual([]);
    }
  });
}

for (const line of ["Where issues go", "AI", "Voice", "Sites", "Issue words", "Disk", "Settings file"]) {
  test(`[DSN-1.b] [DSN-1.d] the settings open at ${line}, and the other lines stay closed`, async ({
    shared,
  }) => {
    for (const width of [400, 320]) {
      await shared.setViewportSize({ width, height: 720 });
      await openState(shared, "settings");
      // Another one first, so this also shows that it closes.
      await shared.locator("summary", { hasText: line === "AI" ? "Voice" : /^AI/ }).click();
      await shared.locator(".setting > summary", { hasText: new RegExp(`^${line}`) }).click();
      await expect(shared.locator(".setting[open]")).toHaveCount(1);
      await expect(shared.locator(".setting[open] > summary")).toContainText(line);
      await stretch(shared, width);
      const name = line.toLowerCase().replaceAll(" ", "-");
      await shared.screenshot({ path: `${SHOTS}settings-at-${name}-${width}.png` });
      expect(await shared.evaluate(auditPage), `${width} px`).toEqual([]);
    }
  });
}

test("[DSN-1.b] [DSN-1.d] what a tracker receives can be read and changed at 400 and 320 px", async ({
  shared,
}) => {
  for (const width of [400, 320]) {
    await shared.setViewportSize({ width, height: 720 });
    await openState(shared, "receives");
    await shared.getByText("Where issues go").click();
    await shared.getByText("What Team tracker receives").click();
    await stretch(shared, width);
    await shared.screenshot({ path: `${SHOTS}receives-${width}.png` });
    expect(await shared.evaluate(auditPage), `${width} px`).toEqual([]);
  }
});

test("[DSN-1.c] with reduced motion nothing moves", async ({ shared: page }) => {
  for (const name of ["listening", "draft", "thinking", "conversing", "speaking"]) {
    await openState(page, name);
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  }
});

test("[SPD-4.a] each of the five states has its own shape and word", async ({ shared: page }) => {
  const seen = new Set<string>();
  for (const [name, word] of [
    ["off", "off"],
    ["first-remark", "on"],
    ["listening", "listening"],
    ["thinking", "thinking"],
    ["draft", "waiting for you"],
  ] as const) {
    await openState(page, name);
    const sign = page.locator("header .state");
    await expect(sign).toHaveText(word);
    seen.add(await sign.locator(":scope > :first-child").evaluate((shape) => shape.outerHTML));
  }
  expect(seen.size).toBe(5);
});

test("only the dot of the logo is red", async ({ shared: page }) => {
  await openState(page, "off");
  const fills = await page
    .locator("header .logo path")
    .evaluateAll((paths) => paths.map((path) => getComputedStyle(path).fill));
  const ink = await page
    .locator("h2")
    .first()
    .evaluate(() => getComputedStyle(document.body).color);
  expect(fills[0]).toBe(ink);
  expect(fills[1]).not.toBe(ink);
});
