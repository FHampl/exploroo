/** Picks a tracker whose team insists on a field of its own, and satisfies it from the panel, with the real Claude Code. By hand. */
/*
 * `node scripts/live-refused.mjs`: real extension, hub and AI. The tracker is a stand-in that only this run knows, and
 * your Claude Code gives only its sign-in. Its settings stay untouched. Costs a little.
 */
import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

await import("../packages/hub/src/ai/testing/run-ts.mjs");
const load = (path) => import(new URL(`../${path}`, import.meta.url));
const { buildAll, ARTIFACTS } = await load("e2e/kit/build.ts");
const { Desk } = await load("e2e/kit/desk.ts");
const { Home } = await load("e2e/kit/home.ts");
const { startDemoApp } = await load("packages/testkit/src/index.ts");

if (!process.env.NOBUILD) buildAll();
const home = await Home.make();

/** The hub looks for connectors in a home of its own. Claude Code itself runs in the real one, for its sign-in. */
function hideOwnConnectors() {
  const place = join(home.folder, "person");
  const tools = join(place, ".local", "bin");
  const claude = execFileSync("/usr/bin/which", ["claude"], { encoding: "utf8" }).trim();
  mkdirSync(tools, { recursive: true });
  writeFileSync(join(tools, "claude"), `#!/bin/sh\nHOME='${homedir()}' exec '${claude}' "$@"\n`);
  chmodSync(join(tools, "claude"), 0o755);
  const mcpServers = { "stand-in": { type: "stdio", ...home.trackerStart } };
  writeFileSync(join(place, ".claude.json"), JSON.stringify({ projects: { [place]: { mcpServers } } }));
  process.env.HOME = place;
  process.env.PATH = `${tools}:${process.env.PATH}`;
}

hideOwnConnectors();
await home.trackerNow("insists");
const demo = await startDemoApp({ hosts: { shop: "shop.test", billing: "billing.test" } });
const desk = new Desk(home, demo, {});
await home.command("setup", "--yes", "--profile", desk.profile);
await home.write({ ai: "claude-code", sites: [{ origin: demo.shop }] });
const pictures = join(ARTIFACTS, "live", "refused");
mkdirSync(pictures, { recursive: true });

const began = performance.now();
const note = (what) => console.log(`${((performance.now() - began) / 1000).toFixed(1)} s  ${what}`);
let tester;
try {
  tester = await desk.start("new-order.html");
  const { panel } = tester;
  const button = (name) => panel.getByRole("button", { name, exact: true });
  const shot = (name) => panel.screenshot({ path: join(pictures, `${name}.png`), fullPage: true });
  const arrived = async (count) => {
    for (let tries = 0; home.tracked.length < count && tries < 60; tries++) await panel.waitForTimeout(500);
  };
  await button("Settings").click();
  await panel.getByText("Where issues go").click();
  await panel.getByText("Add a tracker").click();
  await button("Pick stand-in").click({ timeout: 20_000 });
  await button("Send my issues there").click({ timeout: 90_000 });
  await panel.getByRole("status").getByText("Your issues go to").waitFor();
  await shot("picked");
  note("picked, and a test issue is offered");
  await panel.locator(".main", { hasText: "Send a test issue" }).click();
  await button("Approve").click({ timeout: 10_000 });
  const area = panel.getByLabel("Service area");
  await area.waitFor({ timeout: 25_000 });
  await shot("refused");
  note(`refused: ${await panel.getByRole("article").getByRole("alert").innerText()}`);
  await area.selectOption("Billing");
  await button("Use this for every issue").click();
  await panel.getByText("Filled in now:").waitFor({ timeout: 90_000 });
  await panel.waitForTimeout(1200);
  await shot("filled");
  note(`filled in. In the tracker: ${home.tracked.length}`);
  await button("Send again").click();
  // Said while the test issue is still on its way, as people do.
  await tester.say("The order total leaves out the delivery fee");
  await arrived(1);
  note(`the test issue arrived: ${JSON.stringify(home.tracked)}`);
  await button("Approve").click({ timeout: 60_000 });
  await arrived(2);
  note(`a real one: ${JSON.stringify(home.tracked.at(-1))}`);
  const isKept = home.tracked.length === 2 && home.tracked[1].extra?.field_20417?.id === "302";
  console.log(isKept ? "ok" : "BAD: the second issue did not have the field");
  process.exitCode = isKept ? 0 : 1;
} catch (error) {
  console.log(`! ${String(error).split("\n").slice(0, 6).join(" ")}`);
  await tester?.panel.screenshot({ path: join(pictures, "failed.png"), fullPage: true });
  if (process.env.KEEP)
    for (const { path, bytes } of home
      .files(".")
      .filter(({ path }) => /jsonl$|log$/.test(path) && !/profile/.test(path)))
      console.log(path, bytes.toString("utf8").slice(-6000));
  process.exitCode = 1;
} finally {
  await desk.close();
}
