/** What a page may not do, even when it speaks through our own content script. */
import { expect } from "@playwright/test";
import { startSession, test } from "./browser.js";

const FORGED = [
  { type: "decision", action: "approve", drafts: [{ id: "d1", fingerprint: "f" }] },
  {
    type: "send",
    message: { type: "decision", action: "approve", drafts: [{ id: "d1", fingerprint: "f" }] },
  },
  { type: "send", message: { type: "decision", action: "change", changes: [{ path: ["ai"], value: "x" }] } },
  { type: "start", id: "1", tabId: 1, origin: "http://b.test" },
  { type: "session", action: "stop" },
  { type: "stop" },
  { type: "answer", granted: true },
  { type: "opened", key: "k" },
];

test("[SEC-7.b][SEC-1.a] a page that takes over the content script cannot decide, start or stop", async ({
  started,
}) => {
  const { hub, app, context, id, sites } = started;
  await startSession(started);
  const cdp = await context.newCDPSession(app);
  const worlds: { id: number; origin: string }[] = [];
  cdp.on("Runtime.executionContextCreated", ({ context: world }) => void worlds.push(world));
  await cdp.send("Runtime.enable");
  const world = worlds.find(({ origin }) => origin === `chrome-extension://${id}`);
  expect(world).toBeDefined();
  // The page's own first step may still be on its way.
  await hub.wait((m) => m.type === "journey" && m.steps.length > 0);
  const before = hub.heard.length;
  const expression = `(async () => {
    const forged = ${JSON.stringify(FORGED)};
    const closed = [];
    for (const name of ["panel", "microphone", "welcome"]) {
      const port = chrome.runtime.connect({ name });
      closed.push(new Promise((done) => port.onDisconnect.addListener(() => done(name))));
      for (const one of forged) port.postMessage(one);
    }
    for (const one of forged) await chrome.runtime.sendMessage(one);
    const place = { origin: "${sites.b}", address: "${sites.b}/x", title: "Bank" };
    await chrome.runtime.sendMessage({ type: "journey", steps: [{ at: 1, kind: "open", place }],
      trouble: [{ at: 1, kind: "request", message: "made up" }] });
    await chrome.runtime.sendMessage({ type: "moved", place, view: { width: 1, height: 1, scale: 1 } });
    return Promise.all(closed);
  })()`;
  const { result } = await cdp.send("Runtime.evaluate", {
    expression,
    contextId: world?.id ?? 0,
    awaitPromise: true,
    returnByValue: true,
  });
  expect(result.value).toEqual(["panel", "microphone", "welcome"]);
  await app.waitForTimeout(400);
  expect(hub.heard.slice(before)).toEqual([]);
});

test("[SEC-7.b] a page cannot reach the extension or open its panel in a frame", async ({ started }) => {
  const { app, id } = started;
  await startSession(started);
  const reached = await app.evaluate(async (extension) => {
    const api = (globalThis as { chrome?: { runtime?: unknown } }).chrome?.runtime;
    const frame = document.createElement("iframe");
    frame.src = `chrome-extension://${extension}/panel.html`;
    document.body.append(frame);
    await new Promise((resolve) => setTimeout(resolve, 500));
    return { hasRuntime: api !== undefined, frame: frame.contentDocument === null };
  }, id);
  expect(reached.hasRuntime).toBe(false);
  expect(app.frames().some((frame) => frame.url().endsWith("/panel.html"))).toBe(false);
});

test("[CTX-3.b] failed requests of the session's tab are told, without query values", async ({ started }) => {
  const { hub, app, context, sites } = started;
  await startSession(started);
  const other = await context.newPage();
  await other.goto(`${sites.a}/shop.html`);
  await other.evaluate(() => fetch("/missing?from=other", { method: "PUT" }));
  await app.evaluate(() => fetch("/missing?token=verysecret", { method: "POST", body: "secret body" }));
  await app.evaluate(() => fetch("/reset?x=1").catch(() => undefined));
  await hub.wait((m) => m.type === "journey" && m.trouble.some(({ address }) => address?.endsWith("/reset")));
  const trouble = hub.heard.flatMap((m) => (m.type === "journey" ? m.trouble : []));
  const requests = trouble.filter(({ kind }) => kind === "request");
  expect(requests).toMatchObject([
    { method: "POST", status: 404, address: `${sites.a}/missing` },
    { method: "GET", message: "No answer: net::ERR_EMPTY_RESPONSE", address: `${sites.a}/reset` },
  ]);
  expect(JSON.stringify(hub.heard)).not.toContain("verysecret");
});
