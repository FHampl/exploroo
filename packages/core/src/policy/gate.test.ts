/** Attacks the policy gate: whatever is not known or not approved must stay outside. */
import { type Settings, TOOL_NAMES } from "@exploroo/protocol";
import { expect, test } from "vitest";
import type { ApprovalRecord } from "../delivery/approvals.js";
import { sampleConnector } from "../delivery/testing/sample-draft.js";
import { defaultSettings } from "../settings/read.js";
import { type GateRequest, PolicyGate } from "./index.js";

const FIELDS = { title: "Total", team: 5, labels: ["a", "b"], nested: { x: 1, y: null } };
const agentConnector = { ...sampleConnector(), heldBy: "agent" as const, serverName: "tracker" };

function setup(changes: Partial<Settings> = {}) {
  const base = defaultSettings();
  const destinations = { ...base.destinations, held: sampleConnector(), agent: agentConnector };
  const settings: Settings = { ...base, destinations, ...changes };
  return { gate: new PolicyGate({ settings: () => settings }), settings };
}

let count = 0;
function approval(destinationId: string, by: ApprovalRecord["by"] = "person"): ApprovalRecord {
  return { id: `a${++count}`, draftId: "d1", fingerprint: "f", destinationId, at: 1, by };
}

function openForAgent(gate: PolicyGate, fields: Record<string, unknown> = FIELDS) {
  const call = { destinationId: "agent", settings: agentConnector, tool: "create_issue", fields };
  const hook = gate.openHook(call, approval("agent"));
  if (!hook.ok) throw new Error(hook.problem);
  return hook.value;
}

const asked = (fields: unknown, server = "tracker", tool = "create_issue"): GateRequest => ({
  kind: "agent-tool",
  server,
  tool,
  fields,
});

/** The least a real call to each of Exploroo's own tools carries. */
const OWN_FIELDS: Record<string, Record<string, unknown>> = {
  get_journey: {},
  get_element: { remarkId: "r", mark: 1 },
  get_screenshot: { remarkId: "r" },
  get_errors: {},
  get_page_outline: {},
  submit_issue_draft: { remarkId: "r", kind: "bug", title: "Total is wrong", happened: "x" },
  ask_user: { remarkId: "r", question: "why?" },
  propose_settings_change: { why: "x", changes: [{ path: ["reply", "aloud"], value: false }] },
  propose_plugin: { id: "p", label: "P", why: "x", code: "x" },
};

test("[SEC-4.a] an agent gets the nine tools of Exploroo and nothing that only looks like them", () => {
  const { gate } = setup();
  expect(TOOL_NAMES).toHaveLength(9);
  for (const tool of TOOL_NAMES)
    expect(gate.decide(asked(OWN_FIELDS[tool], "exploroo", tool)).verdict).toBe("allow");
  // A tool's name with fields that are not its own, such as a shell `command` smuggled in, is not that tool (SEC-4.a).
  for (const tool of TOOL_NAMES) {
    expect(gate.decide(asked({ ...OWN_FIELDS[tool], command: "id" }, "exploroo", tool)).verdict).toBe("deny");
  }
  expect(gate.decide(asked({ command: "rm -rf /" }, "exploroo", "get_journey")).verdict).toBe("deny");
  const lookAlikes: [string, string][] = [
    ["built-in", "Bash"],
    ["built-in", "get_journey"],
    ["exploroo2", "get_journey"],
    ["Exploroo", "get_journey"],
    ["expl\u043eroo", "get_journey"],
    ["exploroo", "mcp__exploroo__get_journey"],
    ["exploroo", "get_journey "],
    ["exploroo", "GET_JOURNEY"],
    ["exploroo", "constructor"],
    ["exploroo", ""],
  ];
  for (const [server, tool] of lookAlikes) expect(gate.decide(asked({}, server, tool)).verdict).toBe("deny");
});

test("[SEC-4.a] a connector's tool is refused without an open hook", () => {
  const { gate } = setup();
  expect(gate.decide(asked(FIELDS)).verdict).toBe("deny");
  const call = {
    kind: "connector-call",
    destinationId: "held",
    tool: "create_issue",
    fields: FIELDS,
  } as const;
  expect(gate.decide(call).verdict).toBe("deny");
});

test("[CHO-2.c] the approved call passes once, with its keys in any order", () => {
  const { gate } = setup();
  const hook = openForAgent(gate);
  const reordered = { nested: { y: null, x: 1 }, labels: ["a", "b"], team: 5, title: "Total" };
  expect(gate.decide(asked(reordered)).verdict).toBe("allow");
  expect(hook.used).toBe(true);
  expect(gate.decide(asked(reordered)).verdict).toBe("deny");
});

test("[SEC-4.a] fields that differ in any way are refused, and the hook stays for the right call", () => {
  const { gate } = setup();
  openForAgent(gate);
  const wrong: unknown[] = [
    { ...FIELDS, assignee: "me" },
    { ...FIELDS, team: "5" },
    { ...FIELDS, title: "T\u043etal" },
    { ...FIELDS, title: "Total " },
    { ...FIELDS, labels: ["b", "a"] },
    { ...FIELDS, labels: { 0: "a", 1: "b" } },
    { ...FIELDS, nested: { x: 1 } },
    { ...FIELDS, extra: undefined },
    JSON.parse('{"title":"Total","team":5,"labels":["a","b"],"__proto__":{"x":1}}'),
    { title: "Total" },
    JSON.stringify(FIELDS),
    [FIELDS],
    null,
    undefined,
  ];
  for (const fields of wrong) expect(gate.decide(asked(fields)).verdict).toBe("deny");
  expect(gate.decide(asked(FIELDS, "tracker", "delete_issue")).verdict).toBe("deny");
  expect(gate.decide(asked(FIELDS, "mcp__tracker")).verdict).toBe("deny");
  expect(gate.decide(asked(FIELDS)).verdict).toBe("allow");
});

test("[SEC-4.b] changing the caller's object after the approval does not change what is let through", () => {
  const { gate } = setup();
  const fields = { title: "Approved" };
  openForAgent(gate, fields);
  fields.title = "Something else";
  expect(gate.decide(asked({ title: "Something else" })).verdict).toBe("deny");
  expect(gate.decide(asked({ title: "Approved" })).verdict).toBe("allow");
});

test("[SEC-4.a] a closed hook lets nothing through", () => {
  const { gate } = setup();
  openForAgent(gate).close();
  expect(gate.decide(asked(FIELDS)).verdict).toBe("deny");
});

test("[ISS-5.b] several open hooks each let their own call through, once", () => {
  const { gate } = setup();
  const titles = ["one", "two", "three"];
  for (const title of titles) openForAgent(gate, { title });
  for (const title of [...titles].reverse()) expect(gate.decide(asked({ title })).verdict).toBe("allow");
  for (const title of titles) expect(gate.decide(asked({ title })).verdict).toBe("deny");
});

test("[ISS-5.d] one approval opens one hook, only for its own destination", () => {
  const { gate, settings } = setup();
  const held = settings.destinations.held;
  if (held?.kind !== "connector") throw new Error("the sample is a connector");
  const call = { destinationId: "held", settings: held, tool: "create_issue", fields: FIELDS };
  expect(gate.openHook(call, approval("agent")).ok).toBe(false);
  expect(gate.openHook({ ...call, tool: "delete_issue" }, approval("held")).ok).toBe(false);
  expect(gate.openHook({ ...call, settings: { ...held, tool: "x" } }, approval("held")).ok).toBe(false);
  const record = approval("held");
  expect(gate.openHook(call, record).ok).toBe(true);
  expect(gate.openHook(call, record).ok).toBe(false);
  expect(gate.decide(asked(FIELDS, "held")).verdict).toBe("deny");
  const own = {
    kind: "connector-call",
    destinationId: "held",
    tool: "create_issue",
    fields: FIELDS,
  } as const;
  expect(gate.decide(own).verdict).toBe("allow");
  expect(gate.decide(own).verdict).toBe("deny");
});

test("[SEC-4.a] a delivery without a click passes only where the person switched approval off", () => {
  const off = { ...agentConnector, approval: false };
  const { gate } = setup({ destinations: { off, on: agentConnector } });
  const call = { tool: "create_issue", fields: FIELDS };
  expect(
    gate.openHook({ ...call, destinationId: "on", settings: agentConnector }, approval("on", "settings")).ok,
  ).toBe(false);
  expect(
    gate.openHook({ ...call, destinationId: "off", settings: off }, approval("off", "settings")).ok,
  ).toBe(true);
});

test("[CHO-2.a] a file delivery writes its own file and pictures, and no other path", () => {
  const { gate } = setup();
  const write = (paths: string[], id = "markdown") =>
    gate.decide({ kind: "file-write", approval: approval(id), paths }).verdict;
  expect(write(["exploroo-issues.md", "exploroo-pictures/p1.png"])).toBe("allow");
  expect(write(["exploroo-reports/2026/one.md"], "report")).toBe("allow");
  expect(write([])).toBe("deny");
  const outside = [
    "/etc/hosts",
    "exploroo-pictures/../.ssh/key",
    "exploroo-pictures/",
    "../exploroo-issues.md",
    "a.md",
  ];
  for (const path of outside) expect(write(["exploroo-issues.md", path])).toBe("deny");
  expect(write(["exploroo-reports\\..\\x.md"], "report")).toBe("deny");
  expect(write(["exploroo-reports-2/x.md"], "report")).toBe("deny");
  expect(write(["create_issue"], "held")).toBe("deny");
  expect(write(["exploroo-issues.md"], "constructor")).toBe("deny");
  const once = { kind: "file-write", approval: approval("markdown"), paths: ["exploroo-issues.md"] } as const;
  expect(gate.decide(once).verdict).toBe("allow");
  expect(gate.decide(once).verdict).toBe("deny");
});

test("[SEC-7.a] the AI changes wording at once, and one guarded path makes the whole change ask", () => {
  const { gate } = setup();
  const free = { path: ["issue", "priority", "improvement"], value: "low" };
  const change = (by: "ai" | "person", changes: { path: string[]; value: string }[]) =>
    gate.decide({ kind: "settings-change", by, changes }).verdict;
  expect(change("ai", [free])).toBe("allow");
  expect(change("ai", [free, { path: ["destinations", "markdown", "path"], value: "x" }])).toBe("ask");
  expect(change("ai", [{ path: ["issue", "nonsense"], value: "x" }])).toBe("ask");
  expect(change("person", [{ path: ["ai"], value: "codex" }])).toBe("allow");
  expect(change("page" as "ai", [free])).toBe("deny");
  expect(change("person", [])).toBe("deny");
});

test("[CUS-3.b] [CUS-3.c] a plug-in is called within its grants and only with the approved code", () => {
  const plugin = {
    label: "Notes",
    fingerprint: "good",
    receives: ["draft" as const],
    tools: ["note"],
    runs: {},
  };
  const { gate } = setup({ plugins: { notes: plugin } });
  const call = {
    kind: "plugin-call",
    pluginId: "notes",
    fingerprint: "good",
    tool: "note",
    hands: ["draft"],
  } as const;
  expect(gate.decide(call).verdict).toBe("allow");
  expect(gate.decide({ ...call, fingerprint: "changed" }).verdict).toBe("deny");
  expect(gate.decide({ ...call, tool: "delete" }).verdict).toBe("deny");
  expect(gate.decide({ ...call, hands: ["draft", "pictures"] }).verdict).toBe("deny");
  expect(gate.decide({ ...call, pluginId: "toString" }).verdict).toBe("deny");
});

test("[CUS-3.b] [SEC-4.a] the tool that delivers issues runs only for an approved issue, once", () => {
  const plugin = {
    label: "Notes",
    fingerprint: "good",
    receives: ["draft" as const],
    tools: ["send", "look", "other"],
    runs: { issue: "send", remark: "look" },
  };
  const own = { kind: "plugin" as const, label: "Notes", plugin: "notes", tool: "send", approval: true };
  const byHand = { ...own, tool: "other" };
  const { gate } = setup({ plugins: { notes: plugin }, destinations: { notes: own, hand: byHand } });
  const call = { kind: "plugin-call", pluginId: "notes", fingerprint: "good", hands: ["draft"] } as const;
  expect(gate.decide({ ...call, tool: "look" }).verdict).toBe("allow");
  // Without an approval the delivering tools stay shut, also one that only a destination names.
  expect(gate.decide({ ...call, tool: "send" })).toMatchObject({ verdict: "deny" });
  expect(gate.decide({ ...call, tool: "other" })).toMatchObject({ verdict: "deny" });
  const approved = approval("notes");
  expect(gate.decide({ ...call, tool: "look", approval: approval("notes") }).verdict).toBe("deny");
  expect(gate.decide({ ...call, tool: "send", approval: approval("hand") }).verdict).toBe("deny");
  expect(gate.decide({ ...call, tool: "send", approval: approval("held") }).verdict).toBe("deny");
  expect(gate.decide({ ...call, tool: "send", approval: approval("notes", "settings") }).verdict).toBe(
    "deny",
  );
  expect(gate.decide({ ...call, tool: "send", hands: ["pictures"], approval: approved }).verdict).toBe(
    "deny",
  );
  expect(gate.decide({ ...call, tool: "send", approval: approved }).verdict).toBe("allow");
  expect(gate.decide({ ...call, tool: "send", approval: approved })).toEqual({
    verdict: "deny",
    why: "This approval was already used.",
  });
  expect(gate.decide({ ...call, tool: "other", approval: approval("hand") }).verdict).toBe("allow");
  // A path of a plug-in's destination is no file of anyone's.
  expect(gate.decide({ kind: "file-write", approval: approval("notes"), paths: ["notes.md"] }).verdict).toBe(
    "deny",
  );
});

test("[CUS-3.a] a plug-in from the AI is asked about, never installed by itself", () => {
  const { gate } = setup();
  expect(gate.decide({ kind: "plugin-install", by: "ai", pluginId: "x" }).verdict).toBe("ask");
  expect(gate.decide({ kind: "plugin-install", by: "person", pluginId: "x" }).verdict).toBe("allow");
});

test("[SEC-3.a] only the hosts of the chosen AI and the held connectors are reachable", () => {
  const server = { url: "https://Tracker.test:443/mcp?x=1", signIn: "none" as const };
  const destinations = { web: { ...sampleConnector(), server } };
  const reach = (origin: string, ai: string) =>
    setup({ destinations, ai }).gate.decide({ kind: "outbound", origin }).verdict;
  expect(reach("https://tracker.test", "claude")).toBe("allow");
  expect(reach("https://api.anthropic.com", "claude")).toBe("allow");
  expect(reach("https://api.anthropic.com", "gpt")).toBe("deny");
  expect(reach("https://api.anthropic.com", "claude-code")).toBe("deny");
  const wrong = [
    "http://tracker.test",
    "https://tracker.test:8443",
    "https://tracker.test.evil.test",
    "tracker.test",
  ];
  for (const origin of [...wrong, "https://tr\u0430cker.test", "https://tracker.test@evil.test", ""]) {
    expect(reach(origin, "claude")).toBe("deny");
  }
});

test("[SEC-1.a] [SEC-1.b] events count only from an allowed site while a session is on", () => {
  const { gate } = setup({ sites: [{ origin: "http://Localhost:3000/", readValues: false }] });
  const capture = (origin: string, sessionOn = true) =>
    gate.decide({ kind: "capture", origin, sessionOn }).verdict;
  expect(capture("http://localhost:3000")).toBe("allow");
  expect(capture("http://localhost:3000", false)).toBe("deny");
  for (const origin of ["http://localhost:3001", "https://localhost:3000", "null", ""]) {
    expect(capture(origin)).toBe("deny");
  }
});

test("[SEC-4.a] a request of an unknown kind is denied", () => {
  const { gate } = setup();
  for (const request of [{ kind: "anything" }, {}, null, undefined]) {
    expect(gate.decide(request as GateRequest).verdict).toBe("deny");
  }
});

test("[ISS-7.c] a change passes only for its own issue, its own tool, and the person's own press", () => {
  const changes = { tool: "update_issue", issue: "id", fields: {} };
  const settings = { ...sampleConnector(), approval: false, changes };
  const { gate } = setup({ destinations: { held: settings } });
  const fields = { id: "i-1", title: "Total" };
  const open = (more: Partial<ApprovalRecord>, call: object = {}) =>
    gate.openHook(
      { destinationId: "held", settings, tool: "update_issue", fields, ...call },
      { ...approval("held"), changes: "i-1", ...more },
    );
  const refused = [
    open({ by: "settings" }),
    open({ changes: "i-2" }),
    open({}, { fields: { title: "Total" } }),
    open({}, { tool: "create_issue" }),
    // Without `changes` it is an approval of a new issue.
    gate.openHook({ destinationId: "held", settings, tool: "update_issue", fields }, approval("held")),
  ];
  expect(refused.map(({ ok }) => ok)).toEqual([false, false, false, false, false]);
  const hook = open({});
  expect(hook.ok).toBe(true);
  const call = { kind: "connector-call", destinationId: "held", tool: "update_issue" } as const;
  expect(gate.decide({ ...call, fields: { ...fields, id: "i-2" } }).verdict).toBe("deny");
  expect(gate.decide({ ...call, fields }).verdict).toBe("allow");
  expect(gate.decide({ ...call, fields }).verdict).toBe("deny");
});
