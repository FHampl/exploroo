/** An approval clicked while the real hub dies: one issue or a plain word, and never two issues. */
import type { Desk } from "../../../../e2e/kit/desk.js";
import { expect, test } from "../../../../e2e/kit/test.js";

const TITLE = "Seen: The total is odd";

test.use({ setup: { settings: () => ({ destination: "tracker" }) } });

async function drafted(desk: Desk) {
  const tester = await desk.start();
  await tester.say("The total is odd");
  await expect(tester.card(TITLE).getByRole("button", { name: "Approve" })).toBeEnabled();
  const hub = await desk.home.hubPid();
  const relay = (await desk.home.processes()).find(({ line }) => line.includes("/relay.js"))?.pid;
  if (!hub || !relay) throw new Error("No hub runs.");
  return { tester, hub, relay };
}

test("[ISS-5.d][SPD-3.c] approved after the hub has died and before the browser knows: logged once, by itself", async ({
  desk,
}) => {
  const { tester, hub, relay } = await drafted(desk);
  // The relay is held, so the browser cannot notice. This is the moment in question, made longer.
  process.kill(relay, "SIGSTOP");
  process.kill(hub, "SIGKILL");
  await tester.approve(TITLE);
  await tester.app.waitForTimeout(500);
  expect(desk.home.tracked).toHaveLength(0);
  process.kill(relay, "SIGCONT");
  await tester.logged(TITLE);
  await tester.app.waitForTimeout(1500);
  expect(desk.home.tracked).toHaveLength(1);
  await expect(tester.panel.getByText("was not carried out")).toBeHidden();
});

test("[SEC-4.b] noticed only after half a minute, it is not sent, and the draft waits with a plain line", async ({
  desk,
}) => {
  const { tester, hub, relay } = await drafted(desk);
  process.kill(relay, "SIGSTOP");
  process.kill(hub, "SIGKILL");
  await tester.approve(TITLE);
  await tester.app.waitForTimeout(31_000);
  process.kill(relay, "SIGCONT");
  await expect(tester.panel.getByText("your approval was not carried out").first()).toBeVisible();
  await tester.panel.screenshot({
    path: new URL("../.out/shots/not-carried-out.png", import.meta.url).pathname,
  });
  expect(desk.home.tracked).toHaveLength(0);
  await tester.openOnly();
  await tester.approve(TITLE);
  await tester.logged(TITLE);
  expect(desk.home.tracked).toHaveLength(1);
});

for (const wait of [0, 5, 10, 20, 35, 50, 80, 120, 200, 350])
  test(`[ISS-5.d] the hub dies ${wait} ms after the click: never two issues, and never silence`, async ({
    desk,
  }) => {
    const { tester, hub } = await drafted(desk);
    const button = tester.card(TITLE).getByRole("button", { name: "Approve", exact: true });
    // Without Playwright's own waiting, which would blur the moment. After a change of the draft the button is held
    // for a second, and a click on it then is none.
    const click = () =>
      button.evaluate((element: HTMLButtonElement) => {
        const isHeld = element.disabled || element.getAttribute("aria-disabled") === "true";
        if (!isHeld) element.click();
        return !isHeld;
      });
    while (!(await click())) {
      test.info().annotations.push({ type: "held", description: "The first click found the button held." });
      await tester.app.waitForTimeout(100);
    }
    await new Promise((resolve) => setTimeout(resolve, wait));
    process.kill(hub, "SIGKILL");
    const logged = tester.panel
      .locator("section", { has: tester.panel.getByRole("heading", { name: "Logged" }) })
      .getByText(TITLE);
    const unsure = tester.panel.getByText(
      /may be logged already|Check your (tracker|issues)|not carried out/,
    );
    await expect(logged.or(unsure).first()).toBeVisible({ timeout: 45_000 });
    await tester.app.waitForTimeout(2000);
    const count = desk.home.tracked.length;
    test.info().annotations.push({ type: "issues", description: String(count) });
    const said = (await unsure.allTextContents()).join(" | ") || "logged";
    test.info().annotations.push({ type: "said", description: said });
    expect(count).toBeLessThanOrEqual(1);
    if (await logged.isVisible()) expect(count).toBe(1);
  });
