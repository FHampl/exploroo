/** Listening that stays on: two things said apart become two issues, while the person goes on using the app. */
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test } from "./kit/test.js";
import { HAS_VOICE, linkVoice, microphone, quietWav } from "./kit/voice.js";

const FOLDER = fileURLToPath(new URL("../.artifacts/e2e/", import.meta.url));
mkdirSync(FOLDER, { recursive: true });
const pause = `${FOLDER}pause.wav`;
writeFileSync(pause, quietWav(4));
const args = microphone(`${FOLDER}listening.wav`, "total-american", pause, "label-hindi");

test.describe("in the browser", () => {
  test.skip(!HAS_VOICE, "The voice pack is not here. See e2e/kit/voice.ts.");
  test.use({ setup: { args } });
  test.beforeEach(({ desk }) => linkVoice(desk.home));

  test("[TLK-7.a][TLK-7.b][TLK-7.d] one tap, two remarks apart, two drafts, and the app still takes clicks", async ({
    desk,
  }) => {
    const tester = await desk.start("new-order.html");
    await expect(tester.panel.getByText(/Voice needs/)).toHaveCount(0);
    await tester.button("Start listening").click();
    await expect(tester.button("Stop listening")).toBeVisible();
    await expect(tester.card(/total does not match/i)).toBeVisible({ timeout: 30_000 });
    // Not marking: the click is the app's own, and the page changes while the microphone stays on.
    await tester.app.getByRole("link", { name: "Orders", exact: true }).click();
    await expect(tester.app).toHaveURL(/orders\.html/);
    // The second waits in the list under the first.
    await expect(tester.button(/label is cut off/i)).toBeVisible({ timeout: 30_000 });
    await expect(tester.button("Stop listening")).toBeVisible();
    await tester.panel.screenshot({ path: `${FOLDER}listening-panel.png` });
    await tester.button("Stop listening").click();
    await expect(tester.button("Start listening")).toBeVisible();
    await expect(tester.panel.getByText("Exploroo, said aloud").first()).toBeVisible();
    await expect(tester.panel.getByText(/did not hear any words/)).toHaveCount(0);
    const prompts = desk.home.noted("prompt");
    expect(prompts).toHaveLength(2);
    expect(prompts[0]?.text).toContain("microphone left open");
  });
});

const APPROVE = fileURLToPath(new URL("./kit/clips/approve-it.wav", import.meta.url));
const wait = `${FOLDER}wait.wav`;
writeFileSync(wait, quietWav(12));

test.describe("by voice alone", () => {
  test.skip(!HAS_VOICE, "The voice pack is not here. See e2e/kit/voice.ts.");
  test.use({ setup: { args: microphone(`${FOLDER}approving.wav`, "total-american", wait, APPROVE) } });
  test.beforeEach(({ desk }) => linkVoice(desk.home));

  test("[TLK-7.c][TLK-8.a][TLK-9.a][SEC-4.a] a remark is answered aloud, and “approve it” logs the draft that is open, without a press", async ({
    desk,
  }) => {
    const { home } = desk;
    await home.play([{ when: "total", moves: [{ draft: {} }, { say: "They differ by the delivery fee." }] }]);
    const tester = await desk.start("new-order.html");
    const { panel } = tester;
    await expect(panel.getByText(/Voice needs/)).toHaveCount(0);
    await tester.button("Start listening").click();
    await expect(tester.card(/total does not match/i)).toBeVisible({ timeout: 30_000 });
    await expect(panel.locator(".saying")).toHaveText("They differ by the delivery fee.");
    await expect(panel.getByText("Speak up to interrupt it.")).toBeVisible();
    await panel.screenshot({ path: `${FOLDER}speaking-panel.png` });
    // The voice ends by itself, and the microphone hears again.
    await expect(panel.locator(".saying")).toHaveCount(0, { timeout: 10_000 });
    expect(home.issues()).toBe("");
    await expect(panel.getByText(/^Logged\. It is in /).first()).toBeVisible({ timeout: 30_000 });
    expect(home.issues()).toMatch(/total does not match/i);
    await expect(tester.cards).toHaveCount(0);
    await expect(tester.button("Stop listening")).toBeVisible();
    await panel.screenshot({ path: `${FOLDER}approved-panel.png` });
    expect(home.noted("prompt")).toHaveLength(1);
  });
});
