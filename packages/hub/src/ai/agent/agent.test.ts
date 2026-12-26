/** Proves the agent way with a scripted agent in its own process, the real bridge, the real socket and the real gate. */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  type AiAdapter,
  type ConnectorCall,
  defaultSettings,
  type GateRequest,
  PolicyGate,
  type ToolHost,
} from "@exploroo/core";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { type LocalSocket, openLocalSocket } from "../../platform/index.js";
import { type AiDeps, openAi } from "../index.js";

// Each test starts several processes one after another. On a busy machine that takes longer than the usual limit.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const file = (path: string) => fileURLToPath(new URL(path, import.meta.url));
/** An address, because Windows takes no path here. */
const RUN_TS = new URL("../testing/run-ts.mjs", import.meta.url).href;
const FIELDS = { title: "Order total leaves out the 30.00 delivery fee", priority: "high" };

const destination = {
  kind: "connector" as const,
  label: "Tracker",
  heldBy: "agent" as const,
  serverName: "tracker",
  tool: "create_issue",
  fields: {},
  approval: true,
};
const CALL: ConnectorCall = {
  destinationId: "tracker",
  settings: destination,
  tool: "create_issue",
  fields: FIELDS,
};

let folder = "";
let socket: LocalSocket;
let adapter: AiAdapter | undefined;
let asked: GateRequest[] = [];
let called: { name: string; input: unknown }[] = [];

const tools: ToolHost = {
  async call(name, input) {
    called.push({ name, input });
    return { ok: true, text: "shown" };
  },
};

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "ex-ai-"));
  socket = await openLocalSocket(join(folder, "run"));
  asked = [];
  called = [];
});
afterEach(async () => {
  await adapter?.stop();
  await socket.close();
  await rm(folder, { recursive: true, force: true });
});

async function start(behaviour = "good", more: Partial<AiDeps> = {}, command = process.execPath) {
  const settings = { ...defaultSettings(), destinations: { tracker: destination } };
  const gate = new PolicyGate({ settings: () => settings });
  let approvals = 0;
  adapter = openAi(
    {
      via: "agent",
      label: "Fake",
      command,
      args: ["--import", RUN_TS, file("../testing/fake-agent.mjs"), behaviour],
    },
    {
      gate: {
        decide(request) {
          asked.push(request);
          return gate.decide(request);
        },
      },
      openHook: (call) =>
        gate.openHook(call, {
          id: `a${++approvals}`,
          destinationId: "tracker",
          by: "person",
          at: 0,
          draftId: "d",
          fingerprint: "f",
        }),
      keychain: { get: async () => undefined },
      socket,
      emptyFolder: join(folder, "empty"),
      bridgeArgs: ["--import", RUN_TS, file("../tool-bridge.ts")],
      ...more,
    },
  );
  const health = await adapter.start({ instructions: "Standing rules.", tools });
  return { adapter, health };
}

async function send(ai: AiAdapter, card: string, signal = new AbortController().signal) {
  let said = "";
  let failed: string | undefined;
  for await (const event of ai.send({ remarkId: "r", card }, signal)) {
    if (event.type === "text") said += event.text;
    else failed = event.problem;
  }
  return { said, failed };
}

const deliver = (ai: AiAdapter, call = CALL) => {
  if (!ai.callConnector) throw new Error("An agent can reach its connectors.");
  return ai.callConnector(call, new AbortController().signal);
};

test("CHO-1.a: an unknown ACP agent hears the rules once, reaches the tools, and its echo after a question is dropped", async () => {
  const { adapter: ai, health } = await start();
  expect(health).toEqual({ ready: true, says: "Fake is ready.", asksBeforeTools: false });
  expect(await send(ai, "First")).toEqual({ said: "Read the rules. ", failed: undefined });
  expect(await send(ai, "Second")).toEqual({ said: "I see it.", failed: undefined });
  expect(called.map(({ name }) => name)).toEqual(["ask_user", "ask_user"]);
  expect(called[1]?.input).toEqual({ remarkId: "r", question: "Second" });
});

test("CHO-1.a: the tools survive an agent that restarts the bridge, and a session that used up its starts is opened again", async () => {
  const { adapter: ai } = await start();
  for (let turn = 1; turn <= 6; turn++) {
    expect((await send(ai, `RESTART ${turn}`)).failed).toBeUndefined();
  }
  expect(called.length).toBeGreaterThanOrEqual(4);
  expect((await send(ai, "Last")).said).not.toBe("");
  expect(called.at(-1)?.input).toMatchObject({ question: expect.stringContaining("Last") });
});

test("SPD-2.a: two remarks sent at once are both answered, one after the other", async () => {
  const { adapter: ai } = await start();
  const both = await Promise.all([send(ai, "One"), send(ai, "Two")]);
  expect(both.map(({ said }) => said)).toEqual(["Read the rules. ", "I see it."]);
  expect(called).toHaveLength(2);
});

test("CHO-1.d: a missing agent, one that is signed out, and one that never answers are told apart", async () => {
  const missing = await start("good", {}, "/nowhere/agent");
  expect(missing.health).toMatchObject({
    ready: false,
    says: "Fake is not installed, or Exploroo cannot find it.",
  });
  const out = await start("signed-out");
  expect(out.health).toMatchObject({ ready: false, says: "Fake is not signed in." });
  const slow = await start("good", { limits: { startWithinMs: 1 } });
  expect(slow.health).toMatchObject({ ready: false, says: "Fake did not start in time." });
});

test("CHO-1.d: an agent that dies says so, and the next remark gets a new one", async () => {
  const { adapter: ai } = await start();
  expect((await send(ai, "DIE")).failed).toBe("Fake stopped before it was done.");
  expect(await send(ai, "Again")).toEqual({ said: "Read the rules. ", failed: undefined });
});

test("CHO-1.d: a silent agent is ended, and says so", async () => {
  const { adapter: ai } = await start("good", { limits: { silentForMs: 1000 } });
  expect((await send(ai, "WAIT")).failed).toBe("Fake did not answer in time.");
});

test("CHO-1.d: a cancelled remark ends without a complaint, and the next one works", async () => {
  const { adapter: ai } = await start();
  const cancel = new AbortController();
  for await (const event of ai.send({ remarkId: "r", card: "WAIT" }, cancel.signal)) {
    expect(event).toEqual({ type: "text", text: "Thinking" });
    cancel.abort();
  }
  expect((await send(ai, "Next")).failed).toBeUndefined();
});

test("SEC-4.a: a tool that is not ours is refused, and the agent's own cancel after it is not the person's", async () => {
  const { adapter: ai } = await start();
  expect(await send(ai, "SHELL")).toEqual({ said: "[no]", failed: undefined });
  expect(asked).toEqual([
    { kind: "agent-tool", server: "built-in", tool: "shell", fields: { command: "ls" } },
  ]);
});

test("CHO-2.c: an approved issue is one call with the approved fields, and its link comes back", async () => {
  const { adapter: ai } = await start();
  expect(await deliver(ai)).toEqual({
    status: "done",
    says: "Created FAKE-1: https://tracker.invalid/FAKE-1",
    issue: { key: "FAKE-1" },
    link: "https://tracker.invalid/FAKE-1",
  });
  expect(asked).toEqual([{ kind: "agent-tool", server: "tracker", tool: "create_issue", fields: FIELDS }]);
});

test("SEC-4.b: a call whose text the agent changed is stopped, and nothing was sent", async () => {
  const { adapter: ai } = await start("changed");
  expect(await deliver(ai)).toMatchObject({
    status: "refused",
    problem: expect.stringContaining("changed the text"),
  });
});

test("SEC-4.a: a call whose tool and fields cannot be seen is refused without asking the gate", async () => {
  const { adapter: ai } = await start("hidden");
  expect(await deliver(ai)).toMatchObject({ status: "refused" });
  expect(asked).toEqual([]);
});

test("SEC-4.a: without an approval the agent is not even asked", async () => {
  const openHook = () => ({ ok: false as const, problem: "There is no approval." });
  const { adapter: ai } = await start("good", { openHook });
  expect(await deliver(ai)).toEqual({ status: "refused", problem: "There is no approval." });
  expect(asked).toEqual([]);
});

test("CHO-2.c: a connector's refusal is a refusal, and a call without an answer is unknown, never repeated", async () => {
  const failing = await start("failing");
  expect(await deliver(failing.adapter)).toEqual({
    status: "refused",
    problem: "Priority high is not allowed.",
    answer: "Priority high is not allowed.",
  });
  await failing.adapter.stop();
  asked = [];
  const lost = await start("lost");
  expect(await deliver(lost.adapter)).toMatchObject({ status: "unknown" });
  expect(asked).toHaveLength(1);
});
