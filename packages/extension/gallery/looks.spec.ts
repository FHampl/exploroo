/** Takes a picture of every state at two widths and measures what a picture cannot prove: contrast, names, sizes and motion. */
import { expect, type Page, test } from "@playwright/test";
import { auditPage } from "./audit.js";
import { openState } from "./open.js";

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
  "approval",
  "plugin",
  "question",
  "logged",
  "typing",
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
  "settings-changed",
];
const SHOTS = new URL("./.shots/", import.meta.url).pathname;

/** Tall enough to hold everything, so nothing hides below the fold of the picture. */
async function stretch(page: Page, width: number): Promise<void> {
  await page.evaluate(() =>
    Promise.all(document.getAnimations().map((animation) => animation.finish?.())).catch(() => {}),
  );
  const hidden = await page.locator("main").evaluate((sheet) => sheet.scrollHeight - sheet.clientHeight);
  await page.setViewportSize({ width, height: 720 + Math.max(0, hidden) });
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
}

for (const name of NAMES) {
  for (const width of [400, 320]) {
    test(`[DSN-1.b] [DSN-1.d] ${name} is readable, named and big enough at ${width} px`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.setViewportSize({ width, height: 720 });
      await openState(page, name);
      await stretch(page, width);
      await page.screenshot({ path: `${SHOTS}${name}-${width}.png` });
      expect(await page.evaluate(auditPage)).toEqual([]);
    });
  }
}

test("[DSN-1.c] with reduced motion nothing moves", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const name of ["listening", "draft", "thinking"]) {
    await openState(page, name);
    await page.reload();
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  }
});

test("[SPD-4.a] each of the five states has its own shape and word", async ({ page }) => {
  const seen = new Set<string>();
  for (const [name, word] of [
    ["off", "off"],
    ["first-remark", "on"],
    ["listening", "listening"],
    ["thinking", "thinking"],
    ["draft", "waiting for you"],
  ] as const) {
    await openState(page, name);
    await page.reload();
    const sign = page.locator("header .state");
    await expect(sign).toHaveText(word);
    seen.add(await sign.locator(":scope > :first-child").evaluate((shape) => shape.outerHTML));
  }
  expect(seen.size).toBe(5);
});
