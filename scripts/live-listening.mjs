/** Listening left on, with a real AI: small talk makes no draft, two faults make two, and “approve it” logs one. By hand. */
/*
 * `node scripts/live-listening.mjs <ai>`, on the demo app: one tap, then small talk
 * and two faults, a pause between them, then the order to approve. Logs into a fake tracker. Costs a little.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const SPOKEN = [
  "Okay, let me just have a quick look around here first.",
  "This total is wrong, it does not match the quote.",
  "And do you see this label? I would like the delivery instructions to be easier to read.",
].join(" [[slnc 9000]] ");
/** Long enough for the AI to have drafted and answered both. */
const ORDER = " [[slnc 22000]] Okay, looks good, approve it.";

const [ai = "claude-code"] = process.argv.slice(2);
await import("../packages/hub/src/ai/testing/run-ts.mjs");
const load = (path) => import(new URL(`../${path}`, import.meta.url));
const { buildAll, ARTIFACTS } = await load("e2e/kit/build.ts");
const { Desk } = await load("e2e/kit/desk.ts");
const { Home } = await load("e2e/kit/home.ts");
const { HAS_VOICE, linkVoice, microphone } = await load("e2e/kit/voice.ts");
const testkit = await load("packages/testkit/src/index.ts");

if (!HAS_VOICE) throw new Error("The voice pack is not here. See e2e/kit/voice.ts.");
if (!process.env.NOBUILD) buildAll();
const pictures = join(ARTIFACTS, "live", ai, "listening");
mkdirSync(pictures, { recursive: true });

const home = await Home.make();
const demo = await testkit.startDemoApp({ hosts: { shop: "shop.test", billing: "billing.test" } });
const recording = join(home.folder, "test", "spoken.wav");
const format = ["--file-format=WAVE", "--data-format=LEI16@16000"];
execFileSync("/usr/bin/say", ["-v", "Samantha", ...format, "-o", recording, SPOKEN + ORDER]);
const desk = new Desk(home, demo, { args: microphone(join(home.folder, "test", "voice.wav"), recording) });
await linkVoice(home);
await home.command("setup", "--yes", "--profile", desk.profile);
await home.write({
  ai,
  sites: [{ origin: demo.shop }],
  destination: "tracker",
  destinations: { tracker: home.tracker() },
});

const problems = [];
let failed = async () => {};
try {
  const tester = await desk.start("new-order.html");
  const { panel, app } = tester;
  failed = () => panel.screenshot({ path: join(pictures, "failed.png") });
  const heard = (words) => panel.getByText(words).first().waitFor({ timeout: 60_000 });
  await app.setViewportSize({ width: 1000, height: 800 });
  await tester.button("Start listening").click();
  await heard(/look around/i);
  // Point is its own switch: on to mark the total, off again to go on using the app.
  await tester.setPointing(true);
  await heard(/total is wrong/i);
  await app.locator("#total").click();
  await app.screenshot({ path: join(pictures, "pointing.png") });
  await tester.setPointing(false);
  await panel.screenshot({ path: join(pictures, "listening.png") });
  await heard(/easier to read/i);
  await panel.locator(".saying").first().waitFor({ timeout: 30_000 });
  await panel.screenshot({ path: join(pictures, "speaking.png") });
  await heard(/^Logged\. It is in/);
  await panel.screenshot({ path: join(pictures, "approved.png") });
  await tester.button("Stop listening").click();
  const said = await panel.getByRole("main").innerText();
  console.log(said.split("Page, elements and errors")[0]);
} catch (error) {
  problems.push(String(error).split("\n").slice(0, 6).join(" "));
  await failed();
} finally {
  const [journal] = home.files("data/pending").filter(({ path }) => path.endsWith("journal.jsonl"));
  const drafts = new Map();
  for (const line of (journal?.bytes.toString("utf8") ?? "").split("\n").filter(Boolean)) {
    const { id, value } = JSON.parse(line);
    if (value) drafts.set(id, value.draft);
    else drafts.delete(id);
  }
  for (const { text, kind, words } of drafts.values()) {
    const marks = words.flatMap((one) => one.marks.map(({ target }) => target.selector ?? target.name));
    console.log(
      `\n${kind ?? text.kind}: ${text.title}\n  happened: ${text.happened}\n  marks: ${marks.join(", ") || "none"}`,
    );
  }
  console.log(`\nstill waiting: ${drafts.size}, in the tracker: ${home.tracked.length}`);
  for (const problem of problems) console.log(`! ${problem}`);
  await desk.close();
}
