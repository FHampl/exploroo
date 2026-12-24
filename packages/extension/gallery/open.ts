/** Opens the gallery's real panel in one state. */
import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";
import type { FakePanel } from "../src/panel/link.fake.js";
import type { Store } from "../src/panel/store.js";

declare global {
  interface Window {
    panel: FakePanel;
    store: Store;
  }
}

export async function openState(page: Page, name: string): Promise<void> {
  const file = fileURLToPath(new URL("./.out/state.html", import.meta.url));
  await page.goto(`file://${file}#${name}`);
  await page.locator("header .logo").waitFor();
}

/** What the panel has sent to the hub so far. */
export const sentBy = (page: Page) => page.evaluate(() => window.panel.sent);
export const callsBy = (page: Page) => page.evaluate(() => window.panel.calls);
