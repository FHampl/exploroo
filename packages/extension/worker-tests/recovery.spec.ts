/** The browser stops the worker, the hub dies, a message is too large: the session goes on. */

import { LARGEST_TO_BROWSER } from "@exploroo/protocol";
import { expect } from "@playwright/test";
import { startSession, test } from "./browser.js";

test("[TLK-1.b] a stopped worker loses neither the session nor the count of marks", async ({ started }) => {
  const { hub, app } = started;
  const panel = await startSession(started);
  await panel.getByRole("button", { name: "Point", exact: true }).click();
  await app.locator("#total").click();
  await expect(panel.getByRole("button", { name: /Remove mark 1/ })).toBeVisible();
  const before = hub.connections;
  await started.stopWorker();
  await expect.poll(() => hub.connections).toBe(before + 1);
  await app.locator("#save").click();
  await expect(panel.getByRole("button", { name: /Remove mark 2/ })).toBeVisible();
  await panel.getByRole("textbox").pressSequentially("both");
  await panel.keyboard.press("Enter");
  const end = await hub.wait((m) => m.type === "remark" && m.phase === "end" && m);
  expect(end.text).toContain("[1]");
  expect(end.text).toContain("[2]");
  // The same hub still has the session. A second start would begin another one.
  expect(hub.kinds().filter((kind) => kind === "session start")).toHaveLength(1);
  await expect(app.locator("html")).toBeVisible();
});

test("[SEC-1.a] a new hub is told of the session, and a lost one is told apart from a missing one", async ({
  started,
}) => {
  const { hub, app } = started;
  const panel = await startSession(started);
  hub.kill({ forgets: true });
  await expect(panel.getByText("The connection to Exploroo was lost")).toBeVisible();
  await expect.poll(() => hub.kinds().filter((kind) => kind === "session start").length).toBe(2);
  await expect(panel.getByText("The connection to Exploroo was lost")).toBeHidden();
  const heard = hub.heard.length;
  await app.locator("#save").click();
  await expect.poll(() => hub.kinds().slice(heard)).toContain("journey");
  await expect(panel.getByRole("button", { name: "Stop" })).toBeVisible();
});

test("[SPD-3.c] a message of 1 MiB arrives, and one byte more costs only the connection", async ({
  started,
}) => {
  const { hub } = started;
  const panel = await startSession(started);
  const reply = { type: "reply", from: "exploroo", id: "r1", text: "Fits.", final: true };
  const bare = JSON.stringify({ ...reply, aloud: false, problem: false });
  hub.sayRaw(bare + " ".repeat(LARGEST_TO_BROWSER - bare.length));
  await expect(panel.getByText("Fits.").first()).toBeVisible();
  const before = hub.connections;
  hub.sayRaw(bare + " ".repeat(LARGEST_TO_BROWSER - bare.length + 1));
  await expect.poll(() => hub.connections).toBe(before + 1);
  await expect(panel.getByRole("button", { name: "Stop" })).toBeVisible();
  expect(hub.kinds().filter((kind) => kind === "session start")).toHaveLength(1);
});

test("[SPD-3.d] with the panel closed and no session, the hub is left alone", async ({ started }) => {
  const { hub } = started;
  const panel = await started.openPanel();
  await expect(panel.getByRole("button", { name: "Start session" })).toBeEnabled();
  let hasLeft = false;
  hub.onLeave = () => {
    hasLeft = true;
  };
  await panel.close();
  await expect.poll(() => hasLeft).toBe(true);
});

test.describe("without a hub", () => {
  test.use({ options: { build: "test", args: [], headless: true, hasHub: false } });
  test("[SPD-5.a] a hub that is not installed says how to connect it", async ({ started }) => {
    const panel = await started.openPanel();
    await expect(panel.locator("code", { hasText: "exploroo setup" })).toBeVisible();
  });
});
