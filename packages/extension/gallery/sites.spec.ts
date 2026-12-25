/** Adding a site in the settings by typing its address: the browser asks first, and nothing goes wrong in silence. */
import { expect, type Page } from "@playwright/test";
import { callsBy, openLine, openState, sentBy, test } from "./open.js";

async function add(page: Page, address: string): Promise<void> {
  await page.getByLabel("Add a site").and(page.locator("input")).fill(address);
  await page.keyboard.press("Enter");
}

test("[SEC-1.c] a typed address is asked for in the browser and added as that one site", async ({ page }) => {
  await openState(page, "settings");
  await openLine(page, "Sites");
  await add(page, "localhost:5173/orders?id=7");
  await expect(page.locator("input[name=site]")).toHaveValue("");
  const origin = "http://localhost:5173";
  expect(await callsBy(page)).toContain(`allow ${origin}`);
  expect(await sentBy(page)).toEqual([
    { type: "decision", action: "change", changes: [{ path: ["sites", origin], value: { origin } }] },
  ]);
});

test("[SEC-1.c] without the browser's yes, a real address or something new, nothing is added and it says why", async ({
  page,
}) => {
  await openState(page, "settings");
  await openLine(page, "Sites");
  const alert = page.getByRole("alert");
  await add(page, "*.example.com");
  await expect(alert).toContainText("This is not the address of a site.");
  expect((await callsBy(page)).filter((call) => call.startsWith("allow"))).toEqual([]);
  await add(page, "https://staging.orders.example/new");
  await expect(alert).toContainText("https://staging.orders.example is in the list already.");
  await page.evaluate(() => Object.assign(window.store.host, { allowSite: async () => false }));
  await add(page, "shop.example");
  await expect(alert).toContainText("Your browser did not get your permission for https://shop.example");
  await expect(page.locator("input[name=site]")).toHaveValue("shop.example");
  expect(await sentBy(page)).toEqual([]);
});
