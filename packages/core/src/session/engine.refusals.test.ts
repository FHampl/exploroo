/** A tracker that does not take an issue: it says what it wants, the person chooses it once, and the next try has it. */
import { expect, test } from "vitest";
import type { CallOutcome } from "../ports.js";
import { Disk, Rig, SETTINGS } from "./testing/rig.js";
import { settle } from "./testing/time.js";

const problems = [
  {
    field: "cf_7",
    name: "Service area",
    reason: "Service area is required.",
    allowedValues: [
      { id: "1", value: "Orders" },
      { id: "2", value: "Billing" },
    ],
  },
];
const answer = JSON.stringify({ error: true, message: "Bad Request", problems });
const REFUSED: CallOutcome = { status: "refused", problem: answer, answer };
const extra = { type: "object", description: "Fields of your own" };
const SCHEMA = {
  type: "object",
  properties: { title: { type: "string" }, description: { type: "string" }, extra },
  required: ["title"],
};
const connector = {
  kind: "connector",
  label: "Tracker",
  heldBy: "exploroo",
  server: { command: "tracker" },
  tool: "create_issue",
  fields: { title: { text: "{title}" }, description: { text: "{body}" } },
};

async function refused(outcome = REFUSED, schema: unknown = SCHEMA) {
  const disk = new Disk();
  disk.settings = { ...SETTINGS, destination: "tracker", destinations: { tracker: connector } };
  const rig = new Rig(disk);
  rig.couriers.schema = { ok: true, value: schema };
  rig.couriers.outcomes = [outcome];
  await rig.on();
  await rig.type("the total is wrong");
  await approve(rig);
  return rig;
}

async function approve(rig: Rig): Promise<void> {
  const draft = rig.desk.find(({ status }) => status === "waiting" || status === "failed");
  if (!draft) throw new Error("no draft");
  const { id, fingerprint } = draft;
  await rig.decide({ action: "approve", drafts: [{ id, fingerprint }] });
}

test("[ISS-6.a][ISS-5.c] the draft says in plain words which field is wanted, and what it accepts", async () => {
  const rig = await refused();
  const [draft] = rig.desk;
  expect(draft?.status).toBe("failed");
  expect(draft?.problem).toBe("Tracker did not take it. Service area is required.");
  expect(draft?.refusal?.wants).toMatchObject([
    {
      field: "cf_7",
      name: "Service area",
      canFill: true,
      options: [{ label: "Orders" }, { label: "Billing" }],
    },
  ]);
  expect(draft?.refusal?.answer).toBe(answer);
});

test("[ISS-6.b] a chosen value is kept for every issue, shown before the next try, and nothing leaves by itself", async () => {
  const rig = await refused();
  const [draft] = rig.desk;
  await rig.decide({ action: "fill", draftId: draft?.id ?? "", values: [{ field: "cf_7", option: 1 }] });
  expect(rig.couriers.calls).toHaveLength(1);
  const [filled] = rig.desk;
  expect(filled?.refusal?.wants[0]?.now).toBe("Billing");
  expect(filled?.preview).toContain('"cf_7"');
  expect(filled?.fingerprint).not.toBe(draft?.fingerprint);
  expect(rig.replies("exploroo").at(-1)?.text).toBe(
    "From now on, for every issue to Tracker, Service area is Billing. Nothing was sent yet.",
  );
  await approve(rig);
  expect(rig.couriers.calls[1]?.fields).toMatchObject({ extra: { cf_7: { id: "2" } } });
  await rig.type("the button is cut off");
  await approve(rig);
  expect(rig.couriers.calls[2]?.fields).toMatchObject({ extra: { cf_7: { id: "2" } } });
});

test("[ISS-6.b] with a connector that only the AI holds, the AI is asked where the field goes", async () => {
  const disk = new Disk();
  const { server: _server, ...rest } = connector;
  const tracker = { ...rest, heldBy: "agent", serverName: "team-tracker" };
  disk.settings = { ...SETTINGS, destination: "tracker", destinations: { tracker } };
  const rig = new Rig(disk);
  const outcomes = [REFUSED];
  rig.ai.connector = async (call) => {
    const hook = rig.engine.openHook(call);
    if (hook.ok) hook.value.close();
    return outcomes.shift() ?? { status: "done", says: "Created." };
  };
  rig.connectors.look = async () => ({ ok: true, value: { tool: "create_issue", inputSchema: SCHEMA } });
  await rig.on();
  await rig.type("the total is wrong");
  await approve(rig);
  // It begins to look while the person still reads what is wanted.
  expect(rig.connectors.looked).toEqual([{ name: "team-tracker" }]);
  await rig.decide({
    action: "fill",
    draftId: rig.desk[0]?.id ?? "",
    values: [{ field: "cf_7", option: 0 }],
  });
  expect(rig.connectors.looked).toHaveLength(1);
  await approve(rig);
  expect(rig.ai.connectorCalls[1]?.fields).toMatchObject({ extra: { cf_7: { id: "1" } } });
});

test("[ISS-6.b][CHO-2.c] an approved call ends before its AI is started anew with other instructions", async () => {
  const disk = new Disk();
  const { server: _server, ...rest } = connector;
  const tracker = { ...rest, heldBy: "agent", serverName: "team-tracker" };
  disk.settings = { ...SETTINGS, destination: "tracker", destinations: { tracker } };
  const rig = new Rig(disk);
  let answered = (_outcome: CallOutcome) => {};
  rig.ai.connector = () => new Promise((resolve) => (answered = resolve));
  await rig.on();
  await rig.type("the total is wrong");
  const [draft] = rig.desk;
  void rig.approve(draft as NonNullable<typeof draft>);
  await settle();
  await rig.decide({
    action: "change",
    changes: [{ path: ["destinations", "tracker", "label"], value: "Board" }],
  });
  await rig.type("the button is cut off");
  expect(rig.ai.started).toHaveLength(2);
  expect(rig.ai.stops).toBe(0);
  answered({ status: "done", says: "Created." });
  await settle();
  expect(rig.ai.stops).toBe(1);
});

test("[ISS-6.b] where no place for the field is known, it says so and changes nothing", async () => {
  const rig = await refused(REFUSED, { type: "object", properties: { title: { type: "string" } } });
  const before = JSON.stringify(rig.book.current);
  const [draft] = rig.desk;
  await rig.decide({ action: "fill", draftId: draft?.id ?? "", values: [{ field: "cf_7", option: 0 }] });
  expect(JSON.stringify(rig.book.current)).toBe(before);
  expect(rig.replies("exploroo").at(-1)?.text).toContain("could not find where Tracker takes Service area");
});

test("[ISS-6.a] a field that the issue itself fills is named, and offers no value for every issue", async () => {
  const text = JSON.stringify({ errors: { title: "is too long" } });
  const rig = await refused({ status: "refused", problem: text, answer: text });
  expect(rig.desk[0]?.problem).toBe("Tracker did not take it. title: is too long.");
  expect(rig.desk[0]?.refusal?.wants).toMatchObject([{ field: "title", canFill: false }]);
});

test("[CHO-2.g] a test issue goes to the desk, says what it is, and leaves only with an approval", async () => {
  const rig = new Rig();
  await rig.decide({ action: "test-destination" });
  const [draft] = rig.desk;
  expect(draft).toMatchObject({ isTest: true, status: "waiting" });
  expect(draft?.text.title).toContain("you can delete it");
  expect(rig.couriers.sent).toBe(0);
  await approve(rig);
  expect(rig.couriers.sent).toBe(1);
});
