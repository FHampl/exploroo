/** Something ends in the middle: the AI, the worker, the hub, the browser. No remark and no draft may be lost. */
import { expect, test } from "./kit/test.js";

const KEEP = "Keep this";
const TITLE = `Seen: ${KEEP}`;

test("[CHO-1.d] the AI crashes, the remark is kept, and a retry drafts it", async ({ desk }) => {
  const { home } = desk;
  await home.play([{ when: KEEP, moves: [{ die: true }] }]);
  const tester = await desk.start();
  await tester.say(KEEP);
  await expect(tester.panel.getByText("Robot stopped before it was done.")).toBeVisible();
  await home.play([]);
  await tester.button("Try again").click();
  await expect(tester.card(TITLE)).toBeVisible();
});

test("[SPD-3.c][SPD-4.a] the browser stops the worker, and the session goes on", async ({ desk }) => {
  const tester = await desk.start();
  await tester.say(KEEP);
  await expect(tester.card(TITLE)).toBeVisible();
  await desk.browser.stopWorker(tester.app);
  await tester.app.locator("#refresh").click();
  await tester.newRemark("And this");
  await expect(tester.button("Stop")).toBeVisible();
});

test("[SPD-3.c] the hub is killed: the panel says so, connects again, and the draft is still there", async ({
  desk,
}) => {
  const { home } = desk;
  const tester = await desk.start();
  await tester.say(KEEP);
  await expect(tester.card(TITLE)).toBeVisible();
  const pid = await home.hubPid();
  if (!pid) throw new Error("No hub runs.");
  process.kill(pid, "SIGKILL");
  await expect.poll(() => home.hubPid()).not.toBe(pid);
  await expect(tester.card(TITLE).getByRole("button", { name: "Approve" })).toBeEnabled();
  await tester.approve(TITLE);
  await tester.logged(TITLE);
  expect(home.issues().split(`## ${TITLE}`)).toHaveLength(2);
});

test("[SPD-3.c] the browser is killed: the draft and the remark without a draft wait after a new start", async ({
  desk,
}) => {
  const { home } = desk;
  await home.play([{ when: "never", moves: [{ hang: true }] }]);
  const tester = await desk.start();
  await tester.say(KEEP);
  await expect(tester.card(TITLE).getByText("1 picture")).toBeVisible();
  await tester.field.pressSequentially("This never ends");
  await tester.button("New remark instead").click();
  await tester.field.press("Enter");
  await expect(tester.panel.getByText("Your AI is reading the remark")).toBeVisible();
  await desk.browser.kill();
  await expect.poll(() => home.hubPid(), { timeout: 40_000 }).toBeUndefined();
  await home.play([]);
  const again = await desk.start();
  // The kept remark goes to a newly started AI, which takes a while on a busy machine.
  await expect(again.panel.getByText(", 2 drafts")).toBeAttached({ timeout: 40_000 });
  await expect(again.panel.getByText("Seen: This never ends").first()).toBeVisible();
  await expect(again.panel.getByText(TITLE).first()).toBeVisible();
});

test("[SPD-3.d][SEC-8.b] a hub opens no port, and none runs once the browser is closed", async ({ desk }) => {
  const { home } = desk;
  const tester = await desk.start();
  await tester.say(KEEP);
  await expect(tester.card(TITLE)).toBeVisible();
  const pid = await home.hubPid();
  if (!pid) throw new Error("No hub runs.");
  expect(home.openPorts(pid)).toBe("");
  await tester.card(TITLE).getByRole("button", { name: "Dismiss" }).click();
  await tester.button("Stop").click();
  await expect(tester.button("Start session")).toBeVisible();
  expect(home.evidenceBytes()).toBe(0);
  await desk.browser.close();
  await expect
    .poll(async () => (await home.processes()).map(({ line }) => line), { timeout: 20_000 })
    .toEqual([]);
});

test.describe("before the one command", () => {
  test.use({ setup: { installed: false } });

  test("[SPD-5.a][SPD-5.b] the panel says which command is missing, and goes on by itself after it", async ({
    desk,
  }) => {
    const tester = await desk.open();
    await expect(tester.panel.getByText("exploroo setup").first()).toBeVisible();
    const { code } = await desk.home.command("setup", "--yes", "--profile", desk.profile);
    expect(code).toBe(0);
    await expect(tester.button("Start session")).toBeVisible({ timeout: 30_000 });
  });
});
