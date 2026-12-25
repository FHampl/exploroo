/** Has the real Claude Code list, read and use a stand-in tracker that was added for another folder. By hand. */
/*
 * `node scripts/live-connector.mjs`. Your own Claude Code gives only its sign-in, and its settings stay untouched.
 * The tracker is a file in a throwaway folder. Costs a little.
 */
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const here = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const RUN_TS = new URL("../packages/hub/src/ai/testing/run-ts.mjs", import.meta.url).href;
await import(RUN_TS);
const load = (path) => import(here(path));
const { defaultSettings, PolicyGate, proposeMapping } = await load("packages/core/src/index.ts");
const { createKeychain, openLocalSocket } = await load("packages/hub/src/platform/index.ts");
const { connectorsOf, lookForIssueTool, openAi } = await load("packages/hub/src/ai/index.ts");

const settings = defaultSettings();
const ai = settings.ais["claude-code"];
const home = await realpath(await mkdtemp(join(tmpdir(), "ex-pick-")));
const elsewhere = join(home, "elsewhere");
const log = join(home, "tracker.jsonl");
const tracked = () => readFile(log, "utf8").catch(() => "");
await mkdir(elsewhere);
const args = ["--import", RUN_TS, here("packages/testkit/src/tracker/stdio.ts"), log];
const mcpServers = { "stand-in": { type: "stdio", command: process.execPath, args } };
await writeFile(join(home, ".claude.json"), JSON.stringify({ projects: { [elsewhere]: { mcpServers } } }));
// Only this process looks for the settings there. Claude Code itself keeps its own home, and so its sign-in.
const agentEnv = { HOME: homedir() };
process.env.HOME = home;

const gate = new PolicyGate({ settings: () => settings });
const socket = await openLocalSocket(join(home, "run"));
const approval = { id: "a1", destinationId: "picked", by: "person", at: Date.now(), draftId: "d1" };
const deps = {
  gate,
  openHook: (call) => gate.openHook(call, { ...approval, fingerprint: "f1" }),
  keychain: createKeychain(),
  socket,
  agentEnv,
  emptyFolder: join(home, "empty"),
};
const signal = AbortSignal.timeout(90_000);
try {
  const found = await connectorsOf(ai, deps);
  const mine = found.ok && found.value.find(({ name }) => name === "stand-in");
  if (!mine) throw new Error("The stand-in was not listed.");
  const { name: serverName, folder } = mine;
  const from = Date.now();
  const read = await lookForIssueTool({ settings: ai, deps, server: serverName, folder, signal });
  if (!read.ok) throw new Error(`${read.problem} ${read.fix ?? ""}`);
  const { tool, inputSchema } = read.value;
  const { fields, missing } = proposeMapping(inputSchema);
  console.log(`read in ${Date.now() - from} ms: ${tool} ${JSON.stringify({ fields, missing })}`);
  console.log(`in the tracker after the look: ${(await tracked()) || "nothing"}`);
  const base = { kind: "connector", label: "Stand-in", heldBy: "agent", approval: true };
  const picked = { ...base, serverName, folder, tool, fields };
  settings.destinations.picked = picked;
  const issue = { title: "The total is wrong", description: "Kind: bug", type: "bug", priority: "high" };
  const adapter = openAi(ai, deps);
  const call = { destinationId: "picked", settings: picked, tool, fields: issue };
  console.log(`delivered: ${JSON.stringify(await adapter.callConnector(call, signal))}`);
  console.log(`in the tracker: ${(await tracked()) || "nothing"}`);
  await adapter.stop();
} finally {
  await socket.close();
  await rm(home, { recursive: true, force: true });
}
