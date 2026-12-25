/** Where issues go: connectors held by Exploroo or by the agent, files and reports, each through the gate. */
import type { ConnectorSettings } from "@exploroo/protocol";
import { expect, test } from "vitest";
import type { JsonObject } from "../policy/same-json.js";
import type { CallOutcome, ConnectorCall } from "../ports.js";
import { ALL, Disk, pictureFor, Rig, SETTINGS } from "./testing/rig.js";

const use = (destination: string) => ({
  action: "change" as const,
  changes: [{ path: ["destination"], value: destination }],
});

function diskWith(destinations: JsonObject, destination: string): Disk {
  const disk = new Disk();
  const known = SETTINGS.destinations as JsonObject;
  disk.settings = { ...SETTINGS, destination, destinations: { ...known, ...destinations } };
  return disk;
}

test("[CHO-2.b] a connector held by Exploroo gets exactly one call with the approved fields", async () => {
  const rig = new Rig();
  await rig.on();
  await rig.type("the total is wrong");
  const [draft] = rig.desk;
  if (!draft) throw new Error("no draft");
  await rig.approve(draft);
  await rig.approve(draft);
  expect(rig.couriers.calls).toMatchObject([
    {
      destinationId: "tracker",
      tool: "create_issue",
      fields: { title: draft.text.title, body: "It broke." },
    },
  ]);
  expect(draft.preview).toBe(`create_issue\n${JSON.stringify(rig.couriers.calls[0]?.fields, null, 2)}`);
});

test("[CHO-1.c] a changed destination gives waiting drafts the new place, text and fingerprint, and leaves sent ones", async () => {
  const rig = new Rig();
  await rig.on();
  await rig.type("one thing");
  await rig.type("another thing");
  const [sent, waiting] = rig.desk;
  if (!sent || !waiting) throw new Error("two drafts were expected");
  await rig.approve(sent);
  await rig.decide(use("notes"));
  const [logged, moved] = rig.desk;
  expect(logged).toMatchObject({ status: "logged", destination: { id: "tracker" } });
  expect(moved).toMatchObject({
    status: "waiting",
    destination: { id: "notes", label: "Notes" },
    firstHere: true,
  });
  expect(moved?.preview).toContain("another thing");
  expect(moved?.preview).not.toContain("create_issue");
  expect(moved?.fingerprint).not.toBe(waiting.fingerprint);
  await rig.approve(waiting);
  expect(rig.couriers.files).toEqual([]);
  await rig.approve(...rig.desk.filter(({ status }) => status === "waiting"));
  expect(rig.couriers.files).toMatchObject([
    { destinationId: "notes", settings: { path: "notes/issues.md" } },
  ]);
  expect(rig.couriers.files[0]?.text).toBe(moved?.preview);
});

test("[ISS-1.b] the first issue to a destination is marked, the next is not, and that survives a restart", async () => {
  const disk = new Disk();
  const rig = new Rig(disk);
  await rig.on();
  await rig.type("one thing");
  await rig.type("another thing");
  expect(rig.desk.map(({ firstHere }) => firstHere)).toEqual([true, true]);
  const [first] = rig.desk;
  if (!first) throw new Error("no draft");
  await rig.approve(first);
  expect(rig.desk.map(({ firstHere }) => firstHere)).toEqual([true, undefined]);
  await rig.type("a third thing");
  expect(rig.desk.at(-1)?.firstHere).toBeUndefined();
  await rig.engine.close();
  const again = new Rig(disk);
  await again.on();
  await again.type("after the restart");
  expect(again.desk.map(({ firstHere }) => firstHere)).toEqual([undefined, undefined, undefined]);
  // Another mapping is another call: the person looks at the first one again.
  const fields = { title: { text: "{kind}: {title}" } };
  await again.decide({
    action: "change",
    changes: [{ path: ["destinations", "tracker", "fields"], value: fields }],
  });
  expect(again.desk.map(({ firstHere }) => firstHere)).toEqual([true, true, true]);
  // A new label is no new call.
  const label = [{ path: ["destinations", "tracker", "label"], value: "Our tracker" }];
  const before = again.disk.delivered.keys.size;
  await again.approve(...again.desk.slice(0, 1));
  await again.decide({ action: "change", changes: label });
  expect(again.disk.delivered.keys.size).toBe(before + 1);
  expect(again.desk.filter(({ status }) => status === "waiting").map(({ firstHere }) => firstHere)).toEqual([
    undefined,
    undefined,
  ]);
});

test("[ISS-1.b] a mapping that lacks a required field is named on the draft before anyone approves", async () => {
  const rig = new Rig();
  rig.couriers.schema = {
    ok: true,
    value: {
      type: "object",
      properties: { title: { type: "string" }, project: { type: "string" } },
      required: ["title", "project"],
    },
  };
  await rig.on();
  await rig.type("the total is wrong");
  const [draft] = rig.desk;
  if (!draft) throw new Error("no draft");
  expect(draft.staysBehind[0]).toMatch(/^It cannot be sent yet\..*project/);
  expect(draft.preview).toBeUndefined();
  await rig.approve(draft);
  expect(rig.couriers.sent).toBe(0);
  expect(rig.desk[0]).toMatchObject({ status: "failed" });
  expect(rig.desk[0]?.problem).toMatch(/^Nothing was sent\..*project/);
});

test("[CHO-2.a] a Markdown file gets the approved text and the pictures, on paths the gate allows", async () => {
  const rig = new Rig(diskWith({}, "notes"));
  rig.eye = (need) => pictureFor(need);
  await rig.on(ALL);
  await rig.type("the total is wrong");
  const [draft] = rig.desk;
  if (!draft) throw new Error("no draft");
  await rig.approve(draft);
  expect(rig.couriers.files).toHaveLength(1);
  const [file] = rig.couriers.files;
  expect(file?.text).toBe(draft.preview);
  expect(file?.pictures).toMatchObject([{ path: expect.stringMatching(/^exploroo-pictures\/.+\.png$/) }]);
  expect(file?.pictures[0]?.picture.data).toBe("AAAA".repeat(100));
  expect(rig.desk[0]?.status).toBe("logged");
  expect(rig.disk.evidence.kept.size).toBe(0);
});

test("[CHO-2.a] a file outside what the settings name is refused by the gate, and nothing is written", async () => {
  const rig = new Rig(diskWith({ odd: { kind: "report", label: "Odd", folder: "" } }, "odd"));
  await rig.on();
  await rig.type("the total is wrong");
  await rig.approve(...rig.desk);
  expect(rig.couriers.sent).toBe(0);
  expect(rig.desk[0]).toMatchObject({
    status: "failed",
    problem: "A path lies outside this destination. Nothing was sent.",
  });
});

test("[CHO-2.a] a session report grows with every approved issue of the session, in one file", async () => {
  const rig = new Rig(diskWith({}, "report"));
  await rig.on();
  await rig.type("one thing");
  await rig.type("another thing");
  const [first, second] = rig.desk;
  if (!first || !second) throw new Error("two drafts were expected");
  await rig.approve(first);
  await rig.approve(second);
  const [one, two] = rig.couriers.reports;
  expect(one?.name).toMatch(/^\d{4}-\d{2}-\d{2}-\d{4}-shop-test$/);
  expect(two?.name).toBe(one?.name);
  expect(one?.text).toContain(first.text.title);
  expect(one?.text).not.toContain(second.text.title);
  expect(two?.text).toContain(first.text.title);
  expect(two?.text).toContain(second.text.title);
});

/** As an agent's adapter does it: ask the engine for the hook, then ask the gate before the tool runs. */
function agentWith(rig: Rig, fieldsSent?: (call: ConnectorCall) => Record<string, unknown>) {
  return async (call: ConnectorCall): Promise<CallOutcome> => {
    const hook = rig.engine.openHook(call);
    if (!hook.ok) return { status: "refused", problem: hook.problem };
    const fields = fieldsSent?.(call) ?? call.fields;
    const verdict = rig.gate.decide({ kind: "agent-tool", server: "tracker", tool: call.tool, fields });
    hook.value.close();
    if (verdict.verdict !== "allow") return { status: "refused", problem: verdict.why };
    return { status: "done", link: "https://tracker.test/issue/9", says: "Created." };
  };
}

const ON_AGENT: ConnectorSettings = {
  kind: "connector",
  label: "Tracker on the agent",
  heldBy: "agent",
  serverName: "tracker",
  tool: "create_issue",
  fields: { title: { text: "{title}" } },
  approval: true,
};

const callWith = (title: string): ConnectorCall => ({
  destinationId: "on-agent",
  settings: ON_AGENT,
  tool: "create_issue",
  fields: { title },
});

test("[CHO-2.c] a connector held by the agent gets one call, and only with the fields that were approved", async () => {
  const rig = new Rig(diskWith({ "on-agent": ON_AGENT }, "on-agent"));
  rig.ai.connector = agentWith(rig);
  await rig.on();
  await rig.type("one thing");
  await rig.type("another thing");
  const [first, second] = rig.desk;
  if (!first || !second) throw new Error("two drafts were expected");
  expect(rig.engine.openHook(callWith(first.text.title))).toMatchObject({ ok: false });
  await rig.approve(first);
  expect(rig.ai.connectorCalls).toMatchObject([
    { tool: "create_issue", fields: { title: first.text.title } },
  ]);
  expect(rig.desk[0]).toMatchObject({ status: "logged", link: "https://tracker.test/issue/9" });
  expect(rig.couriers.sent).toBe(0);
  // The hook was for that one call. The same call a second time finds no opening.
  expect(rig.engine.openHook(callWith(first.text.title))).toMatchObject({ ok: false });
  expect(rig.desk[1]?.status).toBe("waiting");
});

test("[SEC-4.a] an agent that changes a field after the approval is stopped at the gate", async () => {
  const rig = new Rig(diskWith({ "on-agent": ON_AGENT }, "on-agent"));
  rig.ai.connector = agentWith(rig, (call) => ({ ...call.fields, title: "Something else" }));
  await rig.on();
  await rig.type("one thing");
  await rig.approve(...rig.desk);
  expect(rig.desk[0]).toMatchObject({
    status: "failed",
    problem: "The fields are not the ones you approved.",
  });
  // And without any approval there is no hook to open at all.
  const waiting = callWith(rig.desk[0]?.text.title ?? "");
  expect(rig.engine.openHook(waiting)).toEqual({
    ok: false,
    problem: "No approved issue is waiting for this call.",
  });
});

test("[SEC-4.c] where the agent does not ask before a tool call, the overview says approval is not enforced", async () => {
  const rig = new Rig(diskWith({ "on-agent": ON_AGENT }, "on-agent"));
  rig.ai.health = { ready: true, says: "Ready.", asksBeforeTools: false };
  await rig.hello();
  expect(rig.state.overview.destination.approval).toBe("enforced");
  await rig.start();
  expect(rig.state.overview.destination.approval).toBe("not-enforced");
  await rig.decide(use("tracker"));
  expect(rig.state.overview.destination.approval).toBe("enforced");
});

test("[CHO-2.c] a connector on an agent cannot be used with a model over an API, and the overview says so", async () => {
  const disk = diskWith({ "on-agent": ON_AGENT }, "on-agent");
  disk.settings = { ...disk.settings, ai: "claude" };
  const rig = new Rig(disk);
  await rig.on();
  expect(rig.state.overview.destination.health).toMatchObject({ ready: false });
  await rig.type("one thing");
  await rig.approve(...rig.desk);
  expect(rig.desk[0]).toMatchObject({ status: "failed" });
  expect(rig.desk[0]?.problem).toContain("nothing was sent");
});

test("[ISS-5.b] a click opens the file an issue went to, and nothing else", async () => {
  const rig = new Rig();
  await rig.on();
  await rig.type("the total is wrong");
  const [draft] = rig.desk;
  if (!draft) throw new Error("no draft");
  await rig.decide({ action: "open", draftId: draft.id });
  expect(rig.opened).toEqual([]);
  rig.couriers.outcomes = [{ status: "done", link: "/home/me/Exploroo/exploroo-issues.md", says: "ok" }];
  await rig.approve(draft);
  await rig.decide({ action: "open", draftId: draft.id });
  await rig.decide({ action: "open", draftId: "no-such-draft" });
  expect(rig.opened).toEqual(["/home/me/Exploroo/exploroo-issues.md"]);
});
