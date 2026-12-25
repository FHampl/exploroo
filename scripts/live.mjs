/** `pnpm live <ai>`: the whole way with a real AI on the demo app, in a throwaway home and profile. Costs a little. */
/*
 * `--set=pointing` takes the pointing samples, `--only=a,b` some of a set, `--voice` speaks one remark from a
 * recording, or two in one breath with `--only=two-in-one`,
 * `--connector` approves every draft into the fake tracker, `--edge` takes the installed Edge.
 */
import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { judge, outcomeOf, present, questionIn, takeDrafts } from "./live-drafts.mjs";
import { judgeVoice, marksOf, recordingFor, speak } from "./live-voice.mjs";

const [ai, ...options] = process.argv.slice(2);
const has = (name) => options.includes(`--${name}`);
const given = (name) => options.find((one) => one.startsWith(`--${name}=`))?.split("=")[1];
if (!ai || ai.startsWith("-")) {
  console.error("Name an AI: pnpm live claude-code, codex or claude");
  process.exit(1);
}
if (has("edge")) process.env.EXPLOROO_BROWSER = "edge";
await import("../packages/hub/src/ai/testing/run-ts.mjs");
const load = (path) => import(new URL(`../${path}`, import.meta.url));
const { buildAll, ARTIFACTS } = await load("e2e/kit/build.ts");
const { Desk } = await load("e2e/kit/desk.ts");
const { Home } = await load("e2e/kit/home.ts");
const { HAS_VOICE, linkVoice, microphone } = await load("e2e/kit/voice.ts");
const testkit = await load("packages/testkit/src/index.ts");

/** Codex with a home of its own that only knows the sign-in, so that a run leaves no trace in the person's. */
function ownCodex() {
  const folder = mkdtempSync(join(tmpdir(), "ex-codex-"));
  const real = execFileSync("/usr/bin/which", ["codex"], { encoding: "utf8" }).trim();
  symlinkSync(
    join(process.env.CODEX_HOME ?? join(homedir(), ".codex"), "auth.json"),
    join(folder, "auth.json"),
  );
  const program = join(folder, "codex");
  writeFileSync(program, `#!/bin/sh\nCODEX_HOME="${folder}" exec "${real}" "$@"\n`);
  chmodSync(program, 0o755);
  process.env.PATH = `${folder}:${process.env.PATH}`;
  return () => rmSync(folder, { recursive: true, force: true });
}

const only = given("only")?.split(",");
const isWanted = ({ id }) => !only || only.includes(id);
const isPointing = given("set") === "pointing";
const spoken = only?.includes("two-in-one") ? "two-in-one" : "wrong-total";

function faultJobs() {
  const voice = has("voice");
  return testkit.FAULTS.filter(isWanted)
    .filter(({ id }) => !voice || id === spoken)
    .map((fault) => ({
      ...fault,
      expected: fault.title,
      rule: { kinds: fault.kinds, holds: fault.holds, count: fault.drafts },
      make: (tester) => (voice ? speak(tester, fault.id) : tester.compose(fault.say)),
    }));
}

const FRAMES = { pax: "Passenger details", pay: "Payment form" };

/** Where a sample's target is on screen, also in a frame or in a closed root that only the page itself knows. */
async function boxOf(page, id) {
  const frame = FRAMES[id.split("-")[0]];
  const at = `[data-t="${id}"]`;
  if (frame) return page.frameLocator(`iframe[title="${frame}"]`).locator(at).boundingBox();
  const closed = await page.evaluate((selector) => {
    for (const shadow of window.__closed ?? []) {
      const box = shadow.querySelector(selector)?.getBoundingClientRect();
      if (box) return { x: box.x, y: box.y, width: box.width, height: box.height };
    }
    return undefined;
  }, at);
  return closed ?? page.locator(at).first().boundingBox();
}

async function pointAt(tester, { target, element = target, point: [across, down] = [0.5, 0.5], region }) {
  const { app } = tester;
  if (region) return tester.circle(await boxOf(app, region[0]), await boxOf(app, region[1]));
  const box = await boxOf(app, element);
  const isInText = target.startsWith("ontime") || target === "Lyon-May";
  await app.mouse.click(box.x + box.width * (isInText ? 0.8 : across), box.y + box.height * down);
}

/** Types the words of a sample and points where its numbers stand. */
async function composeSample(tester, { words, marks }) {
  await tester.setPointing(true);
  const [first = "", ...parts] = words.split(/\s*\[\d+\]\s*/);
  if (first) await tester.field.pressSequentially(`${first} `);
  for (const [index, mark] of marks.entries()) {
    await pointAt(tester, mark);
    await tester.expectMarks(index + 1);
    await tester.field.pressSequentially(parts[index] ?? "");
  }
}

const sampleJobs = () =>
  testkit
    .readSamples()
    .filter(isWanted)
    .map((sample) => ({
      ...sample,
      page: `${sample.app}.html`,
      before: [],
      expected: `${sample.type}, about ${sample.say.map((patterns) => patterns.join(" + ")).join(" and ")}`,
      rule: {
        kinds: sample.type === "question" ? ["question"] : ["bug", "improvement"],
        holds: sample.say.flat().map((pattern) => new RegExp(pattern, "i")),
      },
      make: (tester) => composeSample(tester, sample),
    }));

const picturesOf = (id) => join(ARTIFACTS, "live", ai, `${id}${has("voice") ? "-voice" : ""}`);

async function play(tester, job, home) {
  const { app, panel } = tester;
  await app.setViewportSize(job.width ? { width: job.width, height: 800 } : { width: 1000, height: 800 });
  await app.goto(`${new URL(app.url()).origin}/${job.page}`);
  // While pointing, the app would not feel these clicks.
  await tester.setPointing(false);
  await tester.act(job.before);
  const before = await present(panel);
  await job.make(tester);
  await app.screenshot({ path: `${picturesOf(job.id)}-page.png` });
  if (!has("voice")) await tester.field.press("Enter");
  const outcome = await outcomeOf(panel, before);
  await panel.screenshot({ path: `${picturesOf(job.id)}-panel.png`, fullPage: true });
  const said = outcome.answers.at(-1);
  const isAloud = await panel.getByText("Exploroo, said aloud").first().isVisible();
  const spokenProblems = has("voice")
    ? judgeVoice({ said, isAloud, marked: marksOf(home) }, job.rule.count)
    : [];
  const question = questionIn(outcome);
  if (question) await panel.getByRole("button", { name: "Skip it" }).click();
  if (question) await outcomeOf(panel, await present(panel));
  const name = has("connector") ? "Approve" : "Dismiss";
  const drafts = await takeDrafts(panel, async () => {
    await panel.getByRole("article").getByRole("button", { name, exact: true }).click();
    if (has("connector")) await panel.getByRole("button", { name: "Approve" }).waitFor({ state: "detached" });
  });
  const problems = [...judge(drafts, job.rule, question), ...spokenProblems];
  if (has("connector") && home.tracked.length === 0) problems.push("nothing reached the tracker");
  tell(job, { ...outcome, drafts, problems, said });
  return { id: job.id, problems, question, times: outcome.times };
}

function tell({ id, expected }, { drafts, problems, said, times, retry }) {
  console.log(
    `\n${problems.length === 0 ? "ok " : "NO "} ${id}   first ${times.first} ms, draft ${times.draft} ms, end ${times.end} ms`,
  );
  console.log(`   expected: ${expected}`);
  for (const draft of drafts) {
    console.log(`   ${draft.kind}: ${draft.title}`);
    console.log(
      `      happened: ${draft.happened}\n      expected: ${draft.expected || "(left out)"}\n      path: ${draft.path}`,
    );
  }
  console.log(`   says: ${said ?? "(nothing)"}`);
  if (retry) console.log("   it failed, and the panel offers to try again");
  for (const problem of problems) console.log(`   ! ${problem}`);
}

const middle = (values) =>
  values.filter(Number.isFinite).sort((a, b) => a - b)[Math.floor(values.length / 2)];

async function openDesk() {
  const home = await Home.make();
  const demo = await testkit.startDemoApp({
    hosts: { shop: "shop.test", billing: "billing.test" },
    ...(isPointing ? { pages: testkit.pointingPages() } : {}),
  });
  const args = has("voice")
    ? microphone(join(home.folder, "test", "voice.wav"), recordingFor(spoken, join(home.folder, "test")))
    : [];
  if (has("voice")) await linkVoice(home);
  const desk = new Desk(home, demo, { args });
  const { output } = await home.command("setup", "--yes", "--profile", desk.profile);
  console.log(output.slice(output.indexOf("Your AI:")));
  await home.write({
    ai,
    sites: [{ origin: demo.shop }, { origin: demo.billing }],
    destinations: { tracker: home.tracker() },
    ...(has("connector") ? { destination: "tracker" } : {}),
  });
  return desk;
}

if (has("voice") && !HAS_VOICE) throw new Error("The voice pack is not here. See e2e/kit/voice.ts.");
if (!process.env.NOBUILD) buildAll();
mkdirSync(join(ARTIFACTS, "live", ai), { recursive: true });
const cleanUp = ai === "codex" ? ownCodex() : () => {};
const desk = await openDesk();
const results = [];
try {
  const jobs = isPointing ? sampleJobs() : faultJobs();
  const tester = await desk.start(jobs[0]?.page);
  for (const job of jobs) {
    const failed = (error) => {
      console.log(`\nNO  ${job.id}\n   ! ${String(error).split("\n")[0]}`);
      return { id: job.id, problems: [String(error)], times: {} };
    };
    results.push(await play(tester, job, desk.home).catch(failed));
  }
} finally {
  await desk.close();
  cleanUp();
}
const good = results.filter(({ problems }) => problems.length === 0).length;
const asked = results.filter(({ question }) => question).length;
const typical = (name) => middle(results.map(({ times }) => times[name]));
console.log(`\n${ai}: ${good} of ${results.length} as expected, ${asked} asked back`);
console.log(
  `typical: first words ${typical("first")} ms (at most 1500 for a model, 3000 for an agent), draft ${typical("draft")} ms (5000)`,
);
