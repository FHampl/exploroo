/** Where a session ends: other sites, other tabs, a second window, and a microphone that is refused. */
import { fileURLToPath } from "node:url";
import { expect, type Page } from "@playwright/test";
import { startSession, test } from "./browser.js";

const shot = (name: string) => fileURLToPath(new URL(`./.out/shots/${name}.png`, import.meta.url));

/** The page layer comes a moment after the panel's answer. */
const hasLayer = (page: Page) => page.waitForFunction(() => document.documentElement.childElementCount > 2);

test("[SEC-1.a] on a site that is not allowed nothing is captured, and the panel says so", async ({
  started,
}) => {
  const { hub, app, sites } = started;
  const panel = await startSession(started);
  await app.goto(`${sites.b}/inner.html`);
  // The panel shows a page only where it may see one.
  await expect(panel.getByText("Shop")).toBeHidden();
  await expect(panel.getByRole("heading", { name: "This site is not part of the session" })).toBeVisible();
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

test("[SEC-1.a][TLK-6.a] a site and a tab are added to the running session, which goes on", async ({
  started,
}) => {
  const { hub, app, context, sites } = started;
  const panel = await startSession(started);
  await panel.getByRole("button", { name: "Point", exact: true }).click();
  await app.locator("#total").click();
  await panel.getByRole("textbox").fill("before");
  await panel.getByRole("textbox").press("Enter");
  await hub.wait((m) => m.type === "remark" && m.phase === "end");

  await panel.getByRole("button", { name: "Point", exact: true }).click();
  await app.goto(`${sites.b}/inner.html`);
  await panel.getByRole("button", { name: "Allow this site" }).click();
  await expect(panel.getByRole("heading", { name: "This site is not part of the session" })).toBeHidden();
  expect(hub.sites).toEqual([sites.a, sites.b]);
  await hasLayer(app);
  await app.getByRole("button", { name: "Pay" }).click();
  await hub.wait(
    (m) =>
      m.type === "journey" && m.steps.some(({ kind, place }) => kind === "click" && place.origin === sites.b),
  );

  // The hub must know the site before anything else is decided, and the page's steps come later.
  const moves = () =>
    hub.heard.flatMap((m) => (m.type === "session" && m.action === "start" ? [m.place.origin] : []));
  await app.goto(`${sites.a}/shop.html`);
  await expect.poll(moves).toEqual([sites.a, sites.b, sites.a]);
  await app.reload();
  await app.waitForTimeout(300);
  expect(moves()).toHaveLength(3);

  // Allowed, but nobody has asked for this tab.
  const other = await context.newPage();
  await other.goto(`${sites.a}/shop.html`);
  await other.bringToFront();
  await expect(panel.getByRole("heading", { name: "This tab is not part of the session" })).toBeVisible();
  const before = hub.heard.length;
  await other.locator("#save").click();
  await other.waitForTimeout(400);
  expect(hub.heard.slice(before)).toEqual([]);
  await panel.getByRole("button", { name: "Allow this page" }).click();
  await expect(panel.getByRole("heading", { name: "This tab is not part of the session" })).toBeHidden();
  await hasLayer(other);
  await other.locator("#save").click();
  await hub.wait((m) => hub.heard.indexOf(m) > before && m.type === "journey" && m.steps.length > 0);

  expect(hub.kinds()).not.toContain("session stop");
  expect(hub.kinds().filter((kind) => kind === "decision change")).toHaveLength(2);
  await expect(panel.getByText("before").first()).toBeVisible();
});

test("[SEC-1.a] a browser page cannot be added, and says so", async ({ started }) => {
  const { app, sites } = started;
  const panel = await startSession(started);
  await app.goto("chrome://version");
  await expect(panel.getByText("A session cannot run on this page")).toBeVisible();
  await expect(panel.getByRole("button", { name: /^Allow this/ })).toBeHidden();
  await app.goto(`${sites.a}/shop.html`);
  await expect(panel.getByText("A session cannot run on this page")).toBeHidden();
});

test.describe("without permission for the site", () => {
  test.use({ options: { build: "real", args: [], headless: true, hasHub: true } });
  test("[SEC-1.a] a page the browser hides asks for the icon", async ({ started }) => {
    const { app, sites } = started;
    const panel = await started.openPanel();
    await expect(panel.getByRole("button", { name: "Start session" })).toBeEnabled();
    await app.goto(`${sites.b}/inner.html`);
    await expect(panel.getByText(/press the Exploroo icon/i).first()).toBeVisible();
    await panel.screenshot({ path: shot("panel-icon") });
    await started.openPanel();
    await expect(panel.getByText(/press the Exploroo icon/i).first()).toBeHidden();
  });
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
  await panel.getByRole("button", { name: "Start listening" }).click();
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
