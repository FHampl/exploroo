/** Asking for changes of waiting drafts, with a real AI: the right draft changes, and a new fault still gets its own. By hand. */
/* `node scripts/live-change.mjs [ai]`: real extension, hub and AI on the demo app, in a throwaway home. Sends nothing. Costs a little. */
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const [ai = "claude-code"] = process.argv.slice(2);
await import("../packages/hub/src/ai/testing/run-ts.mjs");
const load = (path) => import(new URL(`../${path}`, import.meta.url));
const { buildAll, ARTIFACTS } = await load("e2e/kit/build.ts");
const { Desk } = await load("e2e/kit/desk.ts");
const { Home } = await load("e2e/kit/home.ts");
const { startDemoApp } = await load("packages/testkit/src/index.ts");

if (!process.env.NOBUILD) buildAll();
const home = await Home.make();
const demo = await startDemoApp({ hosts: { shop: "shop.test", billing: "billing.test" } });
const desk = new Desk(home, demo);
await home.command("setup", "--yes", "--profile", desk.profile);
await home.write({ ai, sites: [{ origin: demo.shop }] });

const lines = (bytes) => (bytes?.toString("utf8") ?? "").split("\n").filter(Boolean);

function drafts() {
  const [journal] = home.files("data/pending").filter(({ path }) => path.endsWith("journal.jsonl"));
  const kept = new Map(
    lines(journal?.bytes)
      .map((line) => JSON.parse(line))
      .map(({ id, value }) => [id, value]),
  );
  return [...kept.values()].filter(Boolean).map(({ draft }) => draft.text);
}

/** What is said, how many drafts there are after it, and what must be true of them. */
const TALK = [
  ["The order total leaves out the 30.00 delivery fee", 1, () => true],
  ["I would like the delivery instructions label to be easier to read", 2, () => true],
  ["Can you change the priority of the one with the total to P one?", 2, (all) => all.some(isUrgentTotal)],
  ["Actually call the label one Make the delivery label bigger", 2, (all) => all.some(isBigger)],
  ["The save button is cut off at the bottom", 3, () => true],
];
const isUrgentTotal = ({ priority, title, happened }) =>
  priority !== "normal" && /total/i.test(title) && happened.length > 20;
const isBigger = ({ title, happened }) => /bigger/i.test(title) && happened.length > 20;

const pictures = join(ARTIFACTS, "live", "change");
mkdirSync(pictures, { recursive: true });
/** Says one thing, waits for the AI, and judges what is on the desk. */
async function tell(tester, [words, count, holds]) {
  const from = performance.now();
  await tester.say(words);
  await tester.panel.waitForTimeout(1500);
  const isDone = () => !/thinking/i.test(document.querySelector("header").textContent);
  await tester.panel.waitForFunction(isDone, null, { timeout: 120_000 });
  const all = drafts();
  const fits = all.length === count && holds(all);
  const took = Math.round(performance.now() - from);
  console.log(`${fits ? "ok " : "BAD"} ${took} ms, ${all.length} drafts: ${words}`);
  return fits;
}

try {
  const tester = await desk.start("new-order.html");
  const results = [];
  for (const one of TALK) results.push(await tell(tester, one));
  await tester.panel.screenshot({ path: join(pictures, "changed.png") });
  for (const { priority, title, happened } of drafts())
    console.log(`- [${priority}] ${title}\n    ${happened}`);
  process.exitCode = results.every(Boolean) ? 0 : 1;
} finally {
  await desk.close();
}
