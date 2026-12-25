/** Sessions with the real panel, page layer and worker. */
import { fileURLToPath } from "node:url";
import { expect } from "@playwright/test";
import { startSession, test } from "./browser.js";

test("[SEC-1.a] a session starts from the panel, follows the page and ends", async ({ started }) => {
  const { hub, app, sites } = started;
  const panel = await startSession(started);
  const start = await hub.wait((m) => m.type === "session" && m.action === "start" && m);
  expect(start).toMatchObject({ place: { origin: sites.a, address: `${sites.a}/shop.html`, title: "Shop" } });
  await app.screenshot({ path: fileURLToPath(new URL("./.out/shots/page-on.png", import.meta.url)) });
  await panel.screenshot({ path: fileURLToPath(new URL("./.out/shots/panel-on.png", import.meta.url)) });
  await app.locator("#save").click();
  await hub.wait((m) => m.type === "journey" && m.steps.some(({ kind }) => kind === "click"));
  expect(await app.evaluate("clicks")).toBe(1);

  await panel.getByRole("button", { name: "Stop" }).click();
  await hub.wait((m) => m.type === "session" && m.action === "stop");
  await expect(panel.getByRole("button", { name: "Start session" })).toBeVisible();
  const before = hub.heard.length;
  await app.locator("#save").click();
  await app.reload();
  await app.waitForTimeout(500);
  expect(hub.heard.length).toBe(before);
});
