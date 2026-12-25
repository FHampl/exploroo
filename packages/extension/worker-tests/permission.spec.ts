/** The browser's own questions, answered in its own prompts: once for the site, once for the microphone. */
import { fileURLToPath } from "node:url";
import { expect } from "@playwright/test";
import { test } from "./browser.js";
import { freePort, Prompts, promptArgs } from "./prompt.js";

const port = await freePort();
const args = [...promptArgs(port), "--use-fake-device-for-media-stream"];
const shot = (name: string) => fileURLToPath(new URL(`./.out/shots/${name}.png`, import.meta.url));

// Prompts need a real window.
test.use({ options: { build: "real", args, headless: false, hasHub: true } });

test("[SEC-1.a][TLK-6.a] the site and the microphone are asked for once, in the browser", async ({
  started,
}) => {
  const { hub, app, context } = started;
  const prompts = await Prompts.connect(port);
  const panel = await started.openPanel();
  await panel.getByRole("button", { name: "Start session" }).click();
  await app.waitForTimeout(400);
  expect(hub.kinds()).not.toContain("session start");
  await prompts.press(/ExtensionInstallDialogView/, -1);
  await hub.wait((m) => m.type === "session" && m.action === "start");
  await expect(panel.getByRole("button", { name: "Stop" })).toBeVisible();
  await app.reload();
  await app.locator("#save").click();
  await hub.wait((m) => m.type === "journey" && m.steps.some(({ kind }) => kind === "click"));
  // The same yes lets the running worker see failed requests.
  await app.evaluate(() => fetch("/missing"));
  await hub.wait((m) => m.type === "journey" && m.trouble.some(({ status }) => status === 404));

  const opened = context.waitForEvent("page");
  await panel.getByRole("button", { name: "Start listening" }).click();
  const welcome = await opened;
  const allow = welcome.getByRole("button", { name: "Allow the microphone" });
  await expect(allow).toBeVisible();
  await welcome.screenshot({ path: shot("welcome-ask") });
  await allow.click();
  await prompts.press(/Permission/i, 0);
  await expect(welcome.getByText("The microphone is ready")).toBeVisible();
  await welcome.screenshot({ path: shot("welcome-granted") });
  expect(hub.kinds().some((kind) => kind.startsWith("remark"))).toBe(false);
  await welcome.getByRole("button", { name: "Back to the app" }).click();
  await expect.poll(() => welcome.isClosed()).toBe(true);
  prompts.close();
  await panel.getByRole("button", { name: "Start listening" }).click();
  await hub.wait((m) => m.type === "remark" && m.phase === "audio");
});
