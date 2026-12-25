/** Proves that AI-written code runs only as approved, with only what it was granted. */
import { mkdtemp, readdir, readFile, realpath, rename, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { PluginMaterial } from "@exploroo/core";
import type { PluginSettings } from "@exploroo/protocol";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createPluginStore, type Plugin, startPlugin } from "./index.js";

/** What a plug-in looks like: one module without dependencies that speaks MCP in lines. */
const CODE = `
import { createInterface } from "node:readline";
const attempts = {
  read: () => import("node:fs").then((fs) => fs.readFileSync("OUTSIDE", "utf8")),
  write: () => import("node:fs").then((fs) => fs.writeFileSync("made.txt", "x")),
  run: () => import("node:child_process").then((child) => child.execFileSync("/bin/ls")),
};
async function answer(name, args) {
  if (name === "echo") return JSON.stringify(args);
  if (name === "env") return JSON.stringify(process.env);
  const done = [];
  for (const [what, attempt] of Object.entries(attempts)) await attempt().then(() => done.push(what), () => {});
  return "could: " + done.join(",");
}
for await (const line of createInterface({ input: process.stdin })) {
  const { id, method, params } = JSON.parse(line);
  if (id === undefined) continue;
  const result =
    method === "initialize"
      ? { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "p", version: "1" } }
      : method === "tools/list"
        ? { tools: ["echo", "env", "attack", "extra"].map((name) => ({ name, inputSchema: { type: "object" } })) }
        : { content: [{ type: "text", text: await answer(params.name, params.arguments) }] };
  console.log(JSON.stringify({ jsonrpc: "2.0", id, result }));
}
`;

let folder: string;
const running: Plugin[] = [];
beforeEach(async () => {
  folder = await realpath(await mkdtemp(join(tmpdir(), "ex-plug-")));
  await writeFile(join(folder, "outside.txt"), "private");
});
afterEach(async () => {
  await Promise.all(running.splice(0).map((plugin) => plugin.stop()));
  await rm(folder, { recursive: true, force: true });
});

const code = () => CODE.replace("OUTSIDE", join(folder, "outside.txt").replaceAll("\\", "/"));

async function installed(grants: Partial<PluginSettings> = {}) {
  const store = createPluginStore(join(folder, "plugins"));
  const held = await store.hold("notes", code());
  if (!held.ok) throw new Error(held.problem);
  expect((await store.install("notes", held.value)).ok).toBe(true);
  const settings = {
    label: "Notes",
    fingerprint: held.value,
    receives: [],
    tools: ["echo"],
    runs: {},
    ...grants,
  };
  return { store, settings };
}

async function start(grants: Partial<PluginSettings>) {
  const { store, settings } = await installed(grants);
  const started = await startPlugin({ id: "notes", settings, store });
  if (!started.ok) throw new Error(started.problem);
  running.push(started.value);
  return started.value;
}

test("[CUS-3.a] held code does not run, and leaves when you say no", async () => {
  const store = createPluginStore(join(folder, "plugins"));
  const held = await store.hold("notes", code());
  const fingerprint = held.ok ? held.value : "";
  const settings = { label: "Notes", fingerprint, receives: [], tools: ["echo"], runs: {} };
  expect(await startPlugin({ id: "notes", settings, store })).toMatchObject({ ok: false });
  await store.discard("notes", fingerprint);
  expect(await store.install("notes", fingerprint)).toMatchObject({ ok: false });
  expect(await store.hold("../notes", "x")).toMatchObject({ ok: false });
  expect(await store.install("notes", "../../x")).toMatchObject({ ok: false });
});

test("[CUS-3.b] only granted tools are listed and called, with only granted material", async () => {
  const plugin = await start({ receives: ["draft"], tools: ["echo"] });
  const tools = await plugin.tools();
  expect(tools.ok && tools.value.map(({ name }) => name)).toEqual(["echo"]);
  const material = {
    draft: { title: "a" },
    journey: ["secret path"],
    pictures: ["x"],
  } as unknown as PluginMaterial;
  expect(await plugin.call("echo", material)).toEqual({ status: "done", says: '{"draft":{"title":"a"}}' });
  expect(await plugin.call("extra", material)).toMatchObject({
    status: "refused",
    problem: expect.stringContaining("did not grant"),
  });
});

test("[CUS-3.b] a plug-in cannot read your files, write, start programs or see your environment", async () => {
  const plugin = await start({ tools: ["attack", "env"] });
  expect(await plugin.call("attack", {})).toMatchObject({ says: "could:" });
  // Windows insists on some names, and they come without a value.
  expect(await plugin.call("env", {})).toMatchObject({
    says: expect.not.stringMatching(/"(HOME|HOMEPATH|PATH|TEMP|TMPDIR|USER|USERNAME|USERPROFILE)":"[^"]/i),
  });
  expect(await readdir(join(folder, "plugins", "installed", "notes"))).toEqual(["plugin.mjs"]);
});

test("[CUS-3.c] code changed after approval does not run until it is approved again", async () => {
  const { store, settings } = await installed();
  const file = join(folder, "plugins", "installed", "notes", "plugin.mjs");
  await writeFile(file, `${await readFile(file, "utf8")}\n`);
  expect(await startPlugin({ id: "notes", settings, store })).toMatchObject({
    ok: false,
    problem: expect.stringContaining("changed after you approved"),
  });
});

test("CUS-3.b: a link in the plug-in's folder opens nothing outside it, before or after the start", async () => {
  const { store, settings } = await installed({ tools: ["attack"] });
  const home = join(folder, "plugins", "installed", "notes");
  const file = join(home, "plugin.mjs");
  const through = CODE.replace("OUTSIDE", join(home, "way-out", "outside.txt").replaceAll("\\", "/"));
  const held = await store.hold("notes", through);
  await store.install("notes", held.ok ? held.value : "");
  await symlink(folder, join(home, "way-out"));
  const linked = { ...settings, fingerprint: held.ok ? held.value : "" };
  const started = await startPlugin({ id: "notes", settings: linked, store });
  if (!started.ok) throw new Error(started.problem);
  running.push(started.value);
  expect(await started.value.call("attack", {})).toMatchObject({ says: "could:" });
  await rename(file, join(folder, "elsewhere.mjs"));
  await symlink(join(folder, "elsewhere.mjs"), file);
  expect(await startPlugin({ id: "notes", settings: linked, store })).toMatchObject({
    ok: false,
    problem: expect.stringContaining("link"),
  });
});
