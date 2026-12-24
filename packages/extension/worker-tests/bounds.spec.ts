/** Where a session ends: other sites, other tabs, a second window, and a microphone that is refused. */
import { expect } from "@playwright/test";
import { startSession, test } from "./browser.js";

const shot = (name: string) => new URL(`./.out/shots/${name}.png`, import.meta.url).pathname;

test("[SEC-1.a] on a site that is not allowed nothing is captured, and the panel says so", async ({
  started,
}) => {
  const { hub, app, sites } = started;
  const panel = await startSession(started);
  await app.goto(`${sites.b}/inner.html`);
  // The panel shows a page only where it may see one.
  await expect(panel.getByText("Shop")).toBeHidden();
  await panel.screenshot({ path: shot("panel-elsewhere") });
  const before = hub.heard.length;
  await app.getByRole("button", { name: "Pay" }).click();
  await app.evaluate(() => fetch("/missing"));
  await app.waitForTimeout(500);
  expect(JSON.stringify(hub.heard.slice(before))).not.toContain("b.test");
  await app.goto(`${sites.a}/shop.html`);
  await app.locator("#save").click();
  await hub.wait((m) => hub.heard.indexOf(m) >= before && m.type === "journey" && m.steps.length > 0);
});

test("[SPD-5.a] starting on a new site adds it to the settings once, before the session starts", async ({
  started,
}) => {
  const { hub, sites } = started;
  hub.sites = [sites.b];
  const panel = await startSession(started);
  await expect(panel.getByRole("button", { name: "Stop" })).toBeVisible();
  expect(hub.sites).toEqual([sites.b, sites.a]);
  const kinds = hub.kinds();
  expect(kinds.indexOf("decision change")).toBeLessThan(kinds.indexOf("session start"));
  await panel.getByRole("button", { name: "Stop" }).click();
  await panel.getByRole("button", { name: "Start session" }).click();
  await expect.poll(() => hub.kinds().filter((kind) => kind === "session start").length).toBe(2);
  expect(hub.kinds().filter((kind) => kind === "decision change")).toHaveLength(1);
});

test("[SEC-1.a] a site taken out of the settings is no longer seen", async ({ started }) => {
  const { hub, app, sites } = started;
  hub.sites = [sites.b];
  await startSession(started);
  await app.goto(`${sites.b}/inner.html`);
  await hub.wait((m) => m.type === "journey" && m.steps.some(({ place }) => place.origin === sites.b));
  hub.sites = [sites.a];
  hub.tell();
  await app.waitForTimeout(500);
  await app.reload();
  await app.waitForTimeout(300);
  const before = hub.heard.length;
  await app.getByRole("button", { name: "Pay" }).click();
  await app.waitForTimeout(500);
  expect(JSON.stringify(hub.heard.slice(before))).not.toContain("b.test");
  const worker = started.context.serviceWorkers()[0];
  const layers = await worker?.evaluate(() => chrome.scripting.getRegisteredContentScripts());
  expect(JSON.stringify(layers)).not.toContain("b.test");
});

test("[TLK-1.b] panels in two windows show the same session, each its own page", async ({ started }) => {
  const { app, context, cdp, sites } = started;
  const first = await startSession(started);
  const opened = context.waitForEvent("page");
  await cdp.send("Target.createTarget", { url: `${sites.b}/inner.html`, newWindow: true });
  const other = await opened;
  await other.waitForURL(/inner/);
  const second = await started.openPanel(other);
  await expect(second.getByRole("button", { name: "Stop" })).toBeVisible();
  await app.locator("#save").hover();
  await first.getByRole("button", { name: "Point", exact: true }).click();
  await app.locator("#total").click();
  await expect(first.getByRole("button", { name: /Remove mark 1/ })).toBeVisible();
  await second.close();
  await first.getByRole("button", { name: "Stop" }).click();
  await expect(first.getByRole("button", { name: "Start session" })).toBeVisible();
});

test("[TLK-1.a] a refused microphone is said plainly and typing still works", async ({ started }) => {
  const { hub, context, app } = started;
  const panel = await startSession(started);
  const opened = context.waitForEvent("page");
  await panel.getByRole("button", { name: "Hold to talk" }).click();
  const welcome = await opened;
  await welcome.getByRole("button", { name: "Allow the microphone" }).waitFor();
  await welcome.evaluate(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("no", "NotAllowedError"));
  });
  await welcome.getByRole("button", { name: "Allow the microphone" }).click();
  await expect(welcome.getByText("The browser did not give Exploroo the microphone")).toBeVisible();
  await welcome.screenshot({ path: shot("welcome-refused") });
  await welcome.getByRole("button", { name: "Back to the app" }).click();
  await panel.screenshot({ path: shot("panel-refused") });
  await app.bringToFront();
  await panel.getByRole("textbox").fill("typed instead");
  await panel.getByRole("textbox").press("Enter");
  expect(await hub.wait((m) => m.type === "remark" && m.phase === "end" && m)).toMatchObject({
    text: "typed instead",
  });
});
