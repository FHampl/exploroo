/** Opens the gallery's real panel in one state. */
import { fileURLToPath } from "node:url";
import { type Browser, test as base, chromium, type Page } from "@playwright/test";
import type { FakePanel } from "../src/panel/link.fake.js";
import type { Store } from "../src/panel/store.js";

declare global {
  interface Window {
    panel: FakePanel;
    store: Store;
  }
}

/** `browser` is the one that `setup.ts` started. `shared` is one page for all pictures of a worker. */
export const test = base.extend<object, { browser: Browser; shared: Page }>({
  browser: [
    // biome-ignore lint/correctness/noEmptyPattern: Playwright reads the needed fixtures from this pattern
    async ({}, use) => {
      const browser = await chromium.connect(process.env.GALLERY_BROWSER ?? "");
      await use(browser);
      await browser.close();
    },
    { scope: "worker" },
  ],
  shared: [
    async ({ browser }, use) => {
      const page = await browser.newPage({ reducedMotion: "reduce", deviceScaleFactor: 2 });
      await use(page);
      await page.close();
    },
    { scope: "worker" },
  ],
});

let loads = 0;

/** The counter makes each address new, because a changed hash alone does not load the page again. */
export async function openState(page: Page, name: string): Promise<void> {
  const file = fileURLToPath(new URL("./.out/state.html", import.meta.url));
  loads += 1;
  await page.goto(`file://${file}?${loads}#${name}`);
  await page.locator("header .logo").waitFor();
}

/** What the panel has sent to the hub so far. */
export const sentBy = (page: Page) => page.evaluate(() => window.panel.sent);
export const callsBy = (page: Page) => page.evaluate(() => window.panel.calls);

/** Opens one line of the settings, by its name. */
export const openLine = (page: Page, name: string) =>
  page.locator(".setting > summary", { hasText: new RegExp(`^${name}`) }).click();
