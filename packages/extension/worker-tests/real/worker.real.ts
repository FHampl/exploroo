/** The worker with the real hub: sites that come and go, a stopped worker, and a remark that is really spoken. */
import { existsSync } from "node:fs";
import { mkdir, symlink } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";
import type { Desk } from "../../../../e2e/kit/desk.js";
import { expect, test } from "../../../../e2e/kit/test.js";

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));
/** On this disk since the voice experiment. Nothing is downloaded for a test. */
const PACK = here("../../../../spikes/voice/models/installed/parakeet-v3");
const VOICE = here("../../../../packages/hub/src/speech/testing/total-american.wav");

type Speak = (text: string, options: chrome.tts.TtsOptions) => Promise<void>;

const worker = (desk: Desk) => {
  const [found] = desk.browser.context.serviceWorkers();
  if (!found) throw new Error("There is no worker.");
  return found;
};
const layers = (desk: Desk) =>
  worker(desk).evaluate(async () => JSON.stringify(await chrome.scripting.getRegisteredContentScripts()));
const steps = async (panel: Page) =>
  Number(/(\d+) steps?/.exec((await panel.locator("header").textContent()) ?? "")?.[1]);

test("[SEC-1.a] a site is added to a session and removed again, and the rest stays", async ({ desk }) => {
  const { home, demo } = desk;
  await home.write({ ...(await home.settings()), sites: [{ origin: demo.shop, readValues: true }] });
  const tester = await desk.start();
  const { app, panel } = tester;
  await tester.say("Before");
  await expect(tester.card("Seen: Before")).toBeVisible();

  await app.goto(demo.billing);
  await tester.button("Allow this site").click();
  await expect(tester.button("Allow this site")).toBeHidden();
  await expect
    .poll(async () => (await home.settings()).sites)
    .toEqual([
      { origin: demo.shop, readValues: true },
      { origin: demo.billing, readValues: false },
    ]);
  await expect(tester.card("Seen: Before")).toBeVisible();
  const before = await steps(panel);
  await app.locator("body").click({ position: { x: 5, y: 5 } });
  await app.reload();
  await expect.poll(() => steps(panel)).toBeGreaterThan(before);
  expect(await layers(desk)).toContain("billing.test");

  // Taking out the site one is on ends the session, so this is done from the other one.
  await app.goto(`${demo.shop}/orders.html`);
  await tester.button("Settings").click();
  await tester.button(`Remove ${demo.billing}`).click();
  await expect.poll(() => layers(desk)).not.toContain("billing.test");
  await tester.button("Back").click();
  await expect(tester.button("Stop")).toBeVisible();
  await app.goto(demo.billing);
  await expect(tester.button("Allow this site")).toBeVisible();
  // The last steps on the shop may still be on their way.
  await app.waitForTimeout(1500);
  const after = await steps(panel);
  await app.locator("body").click({ position: { x: 5, y: 5 } });
  await app.reload();
  await app.waitForTimeout(1500);
  expect(await steps(panel)).toBe(after);
  await expect(tester.button("Stop")).toBeVisible();
});

test.describe("spoken", () => {
  test.skip(!existsSync(join(PACK, "pack.json")), "The voice pack is not on this disk.");
  test.use({
    setup: {
      args: [
        "--use-fake-device-for-media-stream",
        "--use-fake-ui-for-media-stream",
        `--use-file-for-fake-audio-capture=${VOICE}`,
        "--disable-features=AudioServiceOutOfProcess",
      ],
    },
  });

  for (const isStopped of [false, true])
    test(`[TLK-1.a][TLK-2.a] a remark is heard and answered aloud${isStopped ? ", also when the worker stops in it" : ""}`, async ({
      desk,
    }) => {
      const { home } = desk;
      await mkdir(join(home.folder, "data", "packs"), { recursive: true });
      await symlink(PACK, join(home.folder, "data", "packs", "parakeet-v3"));
      await home.play([{ when: "", moves: [{ say: "I heard you. That is noted. Never said." }] }]);
      const tester = await desk.start();
      const { app, panel } = tester;
      const listen = () =>
        worker(desk).evaluate(() => {
          const said: { text: string; volume: number | undefined }[] = [];
          Object.assign(globalThis, { said });
          const { speak } = chrome.tts;
          chrome.tts.speak = (async (text: string, options: chrome.tts.TtsOptions = {}) => {
            said.push({ text, volume: options.volume });
            if (options.volume === 0) await (speak as Speak).call(chrome.tts, text, options);
          }) as typeof chrome.tts.speak;
        });
      await listen();
      await tester.button("Start listening").click();
      await expect(panel.getByText("The microphone hears you")).toBeVisible();
      await app.waitForTimeout(isStopped ? 1500 : 4500);
      if (isStopped) {
        await desk.browser.stopWorker(app);
        await expect.poll(() => desk.browser.context.serviceWorkers().length).toBe(1);
        await app.waitForTimeout(3000);
        await listen();
        await expect(panel.getByText("The microphone hears you")).toBeVisible();
      }
      await panel.getByRole("button", { name: /Listening/ }).click();
      await expect(panel.getByText("I heard you.").first()).toBeVisible({ timeout: 60_000 });
      const spoken = await panel.getByText("You said").locator("..").textContent();
      test.info().annotations.push({ type: "heard", description: spoken ?? "" });
      const said = await worker(desk).evaluate(() => (globalThis as unknown as { said: never[] }).said);
      expect(said).toEqual([
        { text: "I heard you.", volume: 0 },
        { text: "That is noted.", volume: 0 },
      ]);
      expect(home.noted("started")).toHaveLength(1);
    });
});
