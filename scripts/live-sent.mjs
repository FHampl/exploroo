/** Opens an issue that left by itself and changes it twice, with the real Claude Code holding a stand-in tracker. By hand. */
/*
 * `node scripts/live-sent.mjs`: real extension, hub and AI. The tracker is a stand-in that only this run knows, and
 * your Claude Code gives only its sign-in. Its settings stay untouched. Costs a little.
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { useStandIn } from "./stand-in.mjs";

await import("../packages/hub/src/ai/testing/run-ts.mjs");
const load = (path) => import(new URL(`../${path}`, import.meta.url));
const { buildAll, ARTIFACTS } = await load("e2e/kit/build.ts");
const { Desk } = await load("e2e/kit/desk.ts");
const { Home } = await load("e2e/kit/home.ts");
const { startDemoApp } = await load("packages/testkit/src/index.ts");

if (!process.env.NOBUILD) buildAll();
const home = await Home.make();
const folder = useStandIn(home);
const demo = await startDemoApp({ hosts: { shop: "shop.test", billing: "billing.test" } });
const desk = new Desk(home, demo, {});
await home.command("setup", "--yes", "--profile", desk.profile);
const held = { label: "Stand-in", heldBy: "agent", serverName: "stand-in", folder, server: undefined };
const tracker = home.tracker({ ...held, approval: false });
const sites = [{ origin: demo.shop }];
await home.write({ ai: "claude-code", sites, destination: "tracker", destinations: { tracker } });
const pictures = join(ARTIFACTS, "live", "sent");
mkdirSync(pictures, { recursive: true });

const began = performance.now();
const note = (what) => console.log(`${((performance.now() - began) / 1000).toFixed(1)} s  ${what}`);
let tester;
try {
  tester = await desk.start("new-order.html");
  const { panel } = tester;
  const issue = panel.locator(".logged").first();
  const button = (name) => issue.getByRole("button", { name });
  const shot = (name) => panel.screenshot({ path: join(pictures, `${name}.png`), fullPage: true });
  const saveTitle = async (title) => {
    await issue.getByLabel("Title").fill(title);
    await button("Save in Stand-in").click();
  };
  await tester.say("The order total leaves out the delivery fee");
  await button(/^What was sent/).click({ timeout: 90_000 });
  await shot("opened");
  note(`sent without asking: ${JSON.stringify(home.tracked[0]?.title)}`);
  await button(/^Edit the logged issue/).click();
  await panel.getByText("Let Exploroo change issues in Stand-in?").waitFor({ timeout: 100_000 });
  await shot("asked");
  note("looked up, and it asks");
  await panel.getByRole("article").getByRole("button", { name: "Approve", exact: true }).click();
  await saveTitle("Delivery fee is missing from the total");
  await button("Send the change").waitFor({ timeout: 20_000 });
  await shot("first");
  note(`the exact call is shown. Changes in the tracker: ${home.changed.length}`);
  await button("Send the change").click();
  await issue.getByText("Changed in Stand-in.").waitFor({ timeout: 90_000 });
  await shot("changed");
  note(`changed: ${JSON.stringify(home.changed)}`);
  await button(/^Edit the logged issue/).click();
  await saveTitle("The total ignores the delivery fee");
  await issue.getByText("The total ignores the delivery fee").first().waitFor({ timeout: 90_000 });
  note(`changed at once: ${JSON.stringify(home.changed.at(-1))}`);
  const isRight = home.tracked.length === 1 && home.changed.length === 2;
  console.log(JSON.stringify((await home.settings()).destinations.tracker.changes));
  console.log(isRight ? "ok" : `BAD: ${home.tracked.length} issues and ${home.changed.length} changes`);
  process.exitCode = isRight ? 0 : 1;
} catch (error) {
  console.log(`! ${String(error).split("\n").slice(0, 6).join(" ")}`);
  await tester?.panel.screenshot({ path: join(pictures, "failed.png"), fullPage: true });
  process.exitCode = 1;
} finally {
  await desk.close();
}
