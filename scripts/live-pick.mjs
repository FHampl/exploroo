/** Adds a tracker by picking a connector your Claude Code really has, up to the exact call. Approves nothing. By hand. */
/* `node scripts/live-pick.mjs <connector>`: real extension, hub and AI, in a throwaway home. Costs a little. */
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const [connector] = process.argv.slice(2);
if (!connector) throw new Error("Name a connector that your Claude Code has.");
await import("../packages/hub/src/ai/testing/run-ts.mjs");
const load = (path) => import(new URL(`../${path}`, import.meta.url));
const { buildAll, ARTIFACTS } = await load("e2e/kit/build.ts");
const { Desk } = await load("e2e/kit/desk.ts");
const { Home } = await load("e2e/kit/home.ts");
const testkit = await load("packages/testkit/src/index.ts");

if (!process.env.NOBUILD) buildAll();
const pictures = join(ARTIFACTS, "live", "pick");
mkdirSync(pictures, { recursive: true });
const home = await Home.make();
const demo = await testkit.startDemoApp({ hosts: { shop: "shop.test", billing: "billing.test" } });
const desk = new Desk(home, demo, {});
await home.command("setup", "--yes", "--profile", desk.profile);
await home.write({ ai: "claude-code", sites: [{ origin: demo.shop }] });
let tester;
try {
  tester = await desk.start("new-order.html");
  const { panel } = tester;
  const shot = (name) => panel.screenshot({ path: join(pictures, `${name}.png`), fullPage: true });
  await tester.button("Settings").click();
  await panel.getByText("Where issues go").click();
  await panel.getByText("Add a tracker").click();
  let from = Date.now();
  await panel.waitForTimeout(400);
  await shot("finding");
  const pick = panel.getByRole("button", { name: `Pick ${connector}`, exact: true });
  await pick.waitFor({ timeout: 20_000 });
  console.log(`listed in ${Date.now() - from} ms`);
  await shot("listed");
  from = Date.now();
  await pick.click();
  const use = panel.getByRole("button", { name: "Send my issues there" });
  await use.waitFor({ timeout: 90_000 });
  console.log(`read in ${Date.now() - from} ms`);
  await shot("read");
  await panel
    .getByText(/^Looking up how you already log issues/)
    .waitFor({ state: "hidden", timeout: 100_000 });
  console.log(`learned in ${Date.now() - from} ms`);
  await shot("learned");
  console.log(await panel.getByRole("article").innerText());
  if (await use.isDisabled()) throw new Error("It needs values only you know, so it ends here.");
  await use.click();
  await panel.getByText(/^Your issues go to/).waitFor({ timeout: 10_000 });
  await shot("used");
  console.log(JSON.stringify(await home.settings(), null, 1));
  await tester.button("Back").click();
  await tester.say("The order total leaves out the delivery fee");
  await panel.getByRole("button", { name: "Approve", exact: true }).waitFor({ timeout: 60_000 });
  await shot("draft");
  console.log(await panel.getByRole("main").innerText());
} catch (error) {
  console.log(`! ${String(error).split("\n").slice(0, 6).join(" ")}`);
  await tester?.panel.screenshot({ path: join(pictures, "failed.png"), fullPage: true });
} finally {
  await desk.close();
}
