/** Proves with a scripted agent that looking at a connector finds its issue tool and can never call it. */
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { AiDeps } from "../deps.js";
import { askForHabits } from "./habits.js";
import { AgentLink } from "./link.js";
import { lookForChangeTool, lookForIssueTool, lookForPictureTools } from "./look.js";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });
const file = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const TOOL = { tool: "create_issue", inputSchema: { required: ["title"] } };

let folder = "";
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "ex-look-"));
});
afterEach(async () => {
  vi.restoreAllMocks();
  // Windows holds the folder until the agent in it has ended.
  await rm(folder, { recursive: true, force: true, maxRetries: 10 });
});

function lookOf(behaviour: string) {
  const args = [
    "--import",
    new URL("../testing/run-ts.mjs", import.meta.url).href,
    file("../testing/fake-agent.mjs"),
    behaviour,
  ];
  return {
    settings: { via: "agent" as const, label: "Fake", command: process.execPath, args },
    deps: {
      emptyFolder: join(folder, "empty"),
      agentEnv: { CLAUDE_CONFIG_DIR: folder },
    } as unknown as AiDeps,
    server: "tracker",
    signal: AbortSignal.timeout(50_000),
  };
}
const look = (behaviour: string) => lookForIssueTool(lookOf(behaviour));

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

test("[CHO-2.h] [CHO-2.i] it says how the person logs issues from their notes, and can look up but not create", async () => {
  await writeFile(join(folder, "CLAUDE.md"), "Issues for Orders: use shipyard. Always project ORD.");
  const answer = await askForHabits(lookOf("good"), { ...TOOL, tool: "create_shipyard_issue" });
  expect(answer).toEqual({
    ok: true,
    value: {
      known: [
        {
          field: "projectKey",
          name: "Project",
          from: "a note, true, false",
          value: { value: "ORD", words: "Orders" },
          options: [],
        },
      ],
      open: [{ field: "team", name: "Team", help: "", options: [] }],
    },
  });
  expect(await askForHabits(lookOf("signed-out"), TOOL)).toMatchObject({ ok: false });
});

test("[ISS-7.d] it finds the tool that changes an issue, calls nothing, and says when there is none", async () => {
  const open = vi.spyOn(AgentLink, "open");
  const found = await lookForChangeTool(lookOf("looks-calls"), "create_issue");
  expect(found).toMatchObject({
    ok: true,
    value: { tool: "update_issue", inputSchema: { required: ["id"] } },
  });
  const link = await open.mock.results[0]?.value;
  expect(link.calls.all()).toMatchObject([{ verdict: "refused" }]);
  expect(await lookForChangeTool(lookOf("looks-none"), "create_issue")).toEqual({
    ok: true,
    value: undefined,
  });
  expect(await lookForChangeTool(lookOf("signed-out"), "create_issue")).toMatchObject({ ok: false });
});

test("[CHO-2.k] it finds the two tools that upload a picture, and says when there are none", async () => {
  expect(await lookForPictureTools(lookOf("good"))).toMatchObject({
    ok: true,
    value: { start: { tool: "create_upload" }, finish: { tool: "add_attachments" } },
  });
  expect(await lookForPictureTools(lookOf("looks-none"))).toEqual({ ok: true, value: undefined });
});
