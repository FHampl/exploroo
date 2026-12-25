/** Proves with a scripted agent that looking at a connector finds its issue tool and can never call it. */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { AiDeps } from "../deps.js";
import { AgentLink } from "./link.js";
import { lookForIssueTool } from "./look.js";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });
const file = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const TOOL = { tool: "create_issue", inputSchema: { required: ["title"] } };

let folder = "";
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "ex-look-"));
});
afterEach(async () => {
  vi.restoreAllMocks();
  await rm(folder, { recursive: true, force: true });
});

function look(behaviour: string) {
  const args = ["--import", file("../testing/run-ts.mjs"), file("../testing/fake-agent.mjs"), behaviour];
  return lookForIssueTool({
    settings: { via: "agent", label: "Fake", command: process.execPath, args },
    deps: { emptyFolder: join(folder, "empty") } as unknown as AiDeps,
    server: "tracker",
    signal: AbortSignal.timeout(50_000),
  });
}

test("[CHO-2.e] it finds the tool, also of a connector that appears late", async () => {
  const [now, late] = await Promise.all([look("good"), look("looks-late")]);
  expect(now).toMatchObject({ ok: true, value: TOOL });
  expect(late).toMatchObject({ ok: true, value: TOOL });
});

test("[CHO-2.f] it brings what the agent says about the fields, and a tool is not lost over odd help", async () => {
  const [good, odd] = await Promise.all([look("good"), look("looks-odd")]);
  expect(good).toMatchObject({ ok: true, value: { help: { title: "What it is called." } } });
  expect(odd).toMatchObject({ ok: true, value: { ...TOOL, help: {} } });
});

test("[CHO-2.f] an agent that calls the tool anyway is refused, and the look goes on", async () => {
  const open = vi.spyOn(AgentLink, "open");
  expect(await look("looks-calls")).toMatchObject({ ok: true, value: TOOL });
  const link = await open.mock.results[0]?.value;
  expect(link.calls.all()).toMatchObject([{ verdict: "refused" }]);
});

test("[CHO-2.e] a connector without such a tool, and an agent that does not start, are told in words", async () => {
  expect(await look("looks-none")).toEqual({
    ok: false,
    problem: "tracker has no tool that creates an issue.",
  });
  expect(await look("signed-out")).toMatchObject({ ok: false, problem: "Fake is not signed in." });
});
