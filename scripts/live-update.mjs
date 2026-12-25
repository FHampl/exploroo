/** Updates Exploroo under a running session: an older hub, a new extension, one Reload. By hand. */
/* `node scripts/live-update.mjs [folder with an older build of the hub]`: throwaway home and profile, scripted AI. */
import { cpSync, readdirSync } from "node:fs";
import { join } from "node:path";

await import("../packages/hub/src/ai/testing/run-ts.mjs");
const load = (path) => import(new URL(`../${path}`, import.meta.url));
const { buildAll, PROGRAMS, ARTIFACTS } = await load("e2e/kit/build.ts");
const { Desk } = await load("e2e/kit/desk.ts");
const { Home } = await load("e2e/kit/home.ts");
const { baseSettings } = await load("e2e/kit/settings.ts");
const testkit = await load("packages/testkit/src/index.ts");

const [older] = process.argv.slice(2);
if (!older) throw new Error("Name a folder with an older build of the hub.");
const copy = (from, to) => {
  for (const name of readdirSync(from).filter((one) => one.endsWith(".js")))
    cpSync(join(from, name), join(to, name));
};
if (!process.env.NOBUILD) buildAll();
const newer = join(PROGRAMS, "..", "newer-for-update");
cpSync(PROGRAMS, newer, { recursive: true });
const home = await Home.make();
const demo = await testkit.startDemoApp({ hosts: { shop: "shop.test", billing: "billing.test" } });
const desk = new Desk(home, demo, {});
const hubs = async () =>
  (await home.processes()).filter(({ line }) => line.includes("hub.js")).map(({ pid }) => pid);
let before;
try {
  copy(older, PROGRAMS);
  await home.command("setup", "--yes", "--profile", desk.profile);
  await home.write({ ...baseSettings(home), sites: [{ origin: demo.shop }] });
  before = await desk.start("new-order.html");
  await before.say("The order total leaves out the delivery fee");
  await before.panel.getByRole("article").first().waitFor();
  console.log("older hub", await hubs());
  await before.button("Settings").click();
  await before.panel.getByText("Where issues go").click();
  await before.panel.getByText("Add a tracker").click();
  copy(newer, PROGRAMS);
  const from = Date.now();
  await desk.browser.stopWorker(before.app);
  await before.button("Look again").click({ timeout: 25_000 });
  await before.panel.getByText(/Exploroo cannot see which connectors/).waitFor();
  await before.button("Back").click();
  await before.panel.getByRole("article").first().waitFor();
  console.log(`the new one took over in ${Date.now() - from} ms`, await hubs());
  await before.panel.screenshot({ path: join(ARTIFACTS, "live", "updated.png"), fullPage: true });
  console.log(await before.panel.locator("main").innerText());
} catch (error) {
  console.log(`! ${String(error).split("\n").slice(0, 6).join(" ")}`);
  console.log("hubs", await hubs());
  for (const page of desk.browser.context.pages()) console.log(page.url());
  await before?.panel.locator("body").innerText().then(console.log, console.log);
  process.exitCode = 1;
} finally {
  copy(newer, PROGRAMS);
  await desk.close();
}
