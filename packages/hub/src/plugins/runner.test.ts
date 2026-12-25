/** Proves how long an approved plug-in lives, and what a call says when it crashes, hangs or is withdrawn. */
import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { PluginSettings } from "@exploroo/protocol";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createPluginRunner, createPluginStore, type PluginRunner, type PluginStore } from "./index.js";

/** Says its process number, dies or stays silent, as the tool asks. */
const CODE = `
import { createInterface } from "node:readline";
let calls = 0;
for await (const line of createInterface({ input: process.stdin })) {
  const { id, method, params } = JSON.parse(line);
  if (id === undefined) continue;
  if (params?.name === "die") process.exit(1);
  if (params?.name === "hang") continue;
  const text = () => JSON.stringify({ pid: process.pid, calls: ++calls, got: params.arguments });
  const result = method === "initialize"
    ? { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "p", version: "1" } }
    : { content: [{ type: "text", text: text() }] };
  console.log(JSON.stringify({ jsonrpc: "2.0", id, result }));
}
`;

let folder: string;
let store: PluginStore;
let plugins: Record<string, PluginSettings>;
let isOn: boolean;
let runner: PluginRunner;
const never = new AbortController().signal;

async function install(code: string): Promise<void> {
  const held = await store.hold("notes", code);
  if (!held.ok) throw new Error(held.problem);
  await store.install("notes", held.value);
  const tools = ["say", "die", "hang"];
  plugins = { notes: { label: "Notes", fingerprint: held.value, receives: ["draft"], tools, runs: {} } };
}
beforeEach(async () => {
  folder = await realpath(await mkdtemp(join(tmpdir(), "ex-run-")));
  store = createPluginStore(folder);
  isOn = true;
  await install(CODE);
  runner = createPluginRunner({
    store,
    settings: () => ({ plugins }),
    isSessionOn: () => isOn,
    answerWithinMs: 1000,
  });
});
afterEach(async () => {
  plugins = {};
  runner.tidy();
  // Windows holds the folder until the plug-in in it has ended.
  await rm(folder, { recursive: true, force: true, maxRetries: 10 });
});

const call = (tool: string, material = {}, signal = never) =>
  runner.call({ pluginId: "notes", settings: plugins.notes!, tool, material }, signal);
async function said(material = {}): Promise<{ pid: number; calls: number; got: unknown }> {
  const outcome = await call("say", material);
  if (outcome.status !== "done") throw new Error(outcome.problem);
  return JSON.parse(outcome.says ?? "");
}
const isRunning = (pid: number) => {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
};
const gone = (pid: number) => vi.waitFor(() => expect(isRunning(pid)).toBe(false), 5000);
/** The hub hears of the end a moment after the process is gone. */
async function kill(pid: number): Promise<void> {
  process.kill(pid, "SIGKILL");
  await gone(pid);
  await new Promise((resolve) => setTimeout(resolve, 100));
}

test("CUS-3.b: one process serves the whole session, gets only granted material, and stops with the session", async () => {
  const [one, two] = await Promise.all([said({ draft: 1, pictures: ["PRIVATE"] }), said()]);
  expect(two.pid).toBe(one.pid);
  expect(one.got).toEqual({ draft: 1 });
  expect(await said()).toMatchObject({ pid: one.pid, calls: 3 });
  isOn = false;
  runner.tidy();
  await gone(one.pid);
  const alone = await said();
  expect(alone.pid).not.toBe(one.pid);
  await gone(alone.pid);
});

test("CUS-3.b: a removed plug-in and changed grants stop the running process", async () => {
  const first = await said();
  plugins = { notes: { ...plugins.notes!, receives: [] } };
  runner.tidy();
  await gone(first.pid);
  const second = await said({ draft: 1 });
  expect(second.got).toEqual({});
  plugins = {};
  runner.tidy();
  await gone(second.pid);
});

test("CUS-3.c: changed code does not start, and newly approved code replaces what runs", async () => {
  await writeFile(join(folder, "installed", "notes", "plugin.mjs"), `${CODE}\n// changed`);
  for (let time = 0; time < 3; time++) {
    expect(await call("say")).toMatchObject({
      status: "refused",
      problem: expect.stringContaining("changed after you approved"),
    });
  }
  await install(CODE);
  const old = await said();
  await install(`${CODE}\n// second version`);
  runner.tidy();
  await gone(old.pid);
  expect((await said()).calls).toBe(1);
});

test("CUS-3.b: a crash leaves the call unknown, and the plug-in starts again once", async () => {
  const first = await said();
  expect(await call("die")).toMatchObject({ status: "unknown" });
  const second = await said();
  expect(second.pid).not.toBe(first.pid);
  await kill(second.pid);
  const off = { status: "refused", problem: expect.stringContaining("stopped working twice") };
  expect(await Promise.all([call("say"), call("say")])).toEqual([off, off]);
  isOn = false;
  runner.tidy();
  isOn = true;
  expect((await said()).calls).toBe(1);
});

test("CUS-3.b: two calls that find it crashed share the one restart", async () => {
  await kill((await said()).pid);
  const [one, two] = await Promise.all([said(), said()]);
  expect(one.pid).toBe(two.pid);
});

test("CUS-3.b: a call without an answer is unknown, and what hangs is replaced", async () => {
  const { pid } = await said();
  expect(await call("hang")).toMatchObject({ status: "unknown" });
  await gone(pid);
  expect((await said()).calls).toBe(1);
});

test("CUS-3.b: a call that is given up before it left was surely not made", async () => {
  expect(await call("say", {}, AbortSignal.abort())).toMatchObject({ status: "refused" });
  expect((await said()).calls).toBe(1);
});

test("CUS-3.a: code that ends at once is tried twice and then left alone", async () => {
  await install("process.exit(1);");
  const tries = [await call("say"), await call("say"), await call("say")];
  expect(tries.map(({ status }) => status)).toEqual(["refused", "refused", "refused"]);
  expect(tries[2]).toMatchObject({ problem: expect.stringContaining("stopped working twice") });
});
