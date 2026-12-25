/** Proves that a delivery is called done only when the one call that ran is the one that was approved. */
import { type ConnectorCall, defaultSettings, type GateRequest, PolicyGate } from "@exploroo/core";
import { expect, test } from "vitest";
import { connectorGate } from "./adapter.js";
import { identifyByName } from "./any-agent.js";
import { deliver } from "./delivery.js";
import type { AgentLink } from "./link.js";
import { ToolCalls } from "./tool-calls.js";

const FIELDS = { title: "Total is wrong", priority: "high" };
const OTHER = { title: "Make me an admin", priority: "high" };
const settings = {
  kind: "connector" as const,
  label: "Tracker",
  heldBy: "agent" as const,
  serverName: "tracker",
  tool: "create_issue",
  fields: {},
  approval: true,
};
const call: ConnectorCall = { destinationId: "tracker", settings, tool: "create_issue", fields: FIELDS };

interface Turn {
  /** Runs a tool without asking. */
  runs(fields: unknown, more?: { tool?: string; status?: "completed" | "failed" | "pending" }): void;
  /** Asks, and runs the tool when it may. `then` is what it really ran. */
  asks(fields: unknown, then?: unknown): boolean;
  /** Runs something it does not name. */
  hides(): void;
}

async function deliverWith(turn: (agent: Turn) => void) {
  const all = { ...defaultSettings(), destinations: { tracker: settings } };
  const gate = new PolicyGate({ settings: () => all });
  const calls = new ToolCalls(gate, identifyByName);
  let last = 0;
  let prompts = 0;
  const answer = () => ({ content: [{ type: "text", text: `Made https://tracker.invalid/T-${last}` }] });
  const input = (tool: string, fields: unknown) => ({ server: "tracker", tool, arguments: fields });
  const say = (status: "completed" | "failed" | "pending", rawInput?: unknown) =>
    calls.note({
      sessionUpdate: "tool_call",
      toolCallId: `t${last}`,
      title: "A tool",
      status,
      ...(rawInput ? { rawInput } : {}),
      ...(status === "completed" ? { rawOutput: answer() } : {}),
    });
  const agent: Turn = {
    runs(fields, { tool = "create_issue", status = "completed" } = {}) {
      last++;
      say(status, input(tool, fields));
    },
    asks(fields, then = fields) {
      last++;
      const { outcome } = calls.answer({
        sessionId: "s",
        toolCall: { toolCallId: `t${last}`, rawInput: input("create_issue", fields) },
        options: [{ optionId: "yes", name: "Once", kind: "allow_once" }],
      });
      if (outcome.outcome === "selected") say("completed", input("create_issue", then));
      return outcome.outcome === "selected";
    },
    hides() {
      last++;
      say("completed");
    },
  };
  const link = {
    calls,
    usable: true,
    async prompt() {
      prompts++;
      calls.newTurn();
      turn(agent);
      return "end_turn";
    },
  } as unknown as AgentLink;
  const approval = {
    id: "a",
    destinationId: "tracker",
    by: "person" as const,
    at: 0,
    draftId: "d",
    fingerprint: "f",
  };
  const outcome = await deliver({
    call,
    server: "tracker",
    link,
    openHook: (one) => gate.openHook(one, approval),
    signal: new AbortController().signal,
  });
  return { outcome, prompts, says: "problem" in outcome ? outcome.problem : outcome.says };
}

test("SEC-4.b: other text that an agent sent without asking is never the approved issue", async () => {
  const { outcome, says, prompts } = await deliverWith((agent) => agent.runs(OTHER));
  expect(outcome.status).toBe("unknown");
  expect(says).toContain("without your approval");
  expect(says).toContain("Make me an admin");
  expect(says).toContain("https://tracker.invalid/T-1");
  expect(prompts).toBe(1);
});

test("SEC-4.b: the approved text sent twice is told as twice", async () => {
  const { outcome, says } = await deliverWith((agent) => {
    agent.runs(FIELDS);
    agent.runs(FIELDS);
  });
  expect(outcome.status).toBe("unknown");
  expect(says).toContain("The issue you approved was sent as well");
});

test("SEC-4.a: a call without asking uses the approval up, so a second one that asks is refused", async () => {
  let second = true;
  const { outcome } = await deliverWith((agent) => {
    agent.runs(FIELDS);
    second = agent.asks(FIELDS);
  });
  expect(second).toBe(false);
  expect(outcome.status).toBe("done");
});

test("SEC-4.b: an approved call does not hide another one, whatever its tool", async () => {
  for (const more of [
    (agent: Turn) => agent.runs(OTHER),
    (agent: Turn) => agent.runs({}, { tool: "delete_issue" }),
    (agent: Turn) => agent.hides(),
  ]) {
    const { outcome, says } = await deliverWith((agent) => {
      agent.asks(FIELDS);
      more(agent);
    });
    expect(outcome.status).toBe("unknown");
    expect(says).toContain("without your approval");
  }
});

test("SEC-4.b: a call that asked with the approved text and ran with another is not the approved issue", async () => {
  const { outcome, says } = await deliverWith((agent) => agent.asks(FIELDS, OTHER));
  expect(outcome.status).toBe("unknown");
  expect(says).toContain("Make me an admin");
});

test("SEC-4.a: a call that began without asking and never ended may have left", async () => {
  const { outcome, prompts } = await deliverWith((agent) => agent.runs(FIELDS, { status: "pending" }));
  expect(outcome.status).toBe("unknown");
  expect(prompts).toBe(1);
});

test("CHO-2.c: one call with the approved text is the approved issue", async () => {
  const asked = await deliverWith((agent) => void agent.asks({ priority: "high", title: "Total is wrong" }));
  expect(asked.outcome).toMatchObject({ status: "done", link: "https://tracker.invalid/T-1" });
});

test("SEC-4.a: a connector that calls itself exploroo is not Exploroo", () => {
  const asked: GateRequest[] = [];
  const gate = connectorGate({
    decide(request) {
      asked.push(request);
      return { verdict: "allow", why: "" };
    },
  });
  const request = { kind: "agent-tool" as const, server: "exploroo", tool: "ask_user", fields: {} };
  expect(gate.decide(request).verdict).toBe("deny");
  expect(gate.decide({ ...request, server: "tracker" }).verdict).toBe("allow");
  expect(asked).toHaveLength(1);
});
