/** Issues that were logged and are opened again: changed where they are, only by the person, and never made twice. */
import type { DraftText } from "@exploroo/protocol";
import { expect, test } from "vitest";
import type { JsonObject } from "../policy/same-json.js";
import type { CallOutcome } from "../ports.js";
import { Disk, Rig, SETTINGS } from "./testing/rig.js";

const text = { type: "string" };
const CHANGER = {
  tool: "update_issue",
  inputSchema: {
    type: "object",
    properties: { issue_id: text, title: text, body: text },
    required: ["issue_id"],
  },
};
const MADE: CallOutcome = {
  status: "done",
  link: "https://tracker.test/issue/1",
  says: "Created.",
  issue: { id: "i-1" },
};
const TRACKER = (SETTINGS.destinations as Record<string, JsonObject>).tracker as JsonObject;
const CHANGES = {
  tool: "update_issue",
  issue: "issue_id",
  fields: { title: { text: "{title}" }, body: { text: "{happened}" } },
};

function diskWith(tracker: JsonObject, destination = "tracker"): Disk {
  const disk = new Disk();
  const known = SETTINGS.destinations as JsonObject;
  disk.settings = {
    ...SETTINGS,
    destination,
    destinations: { ...known, tracker: { ...TRACKER, ...tracker } },
  };
  return disk;
}

/** With approval switched off, the issue leaves as soon as the AI has drafted it. */
async function sentAtOnce(rig: Rig, outcome = MADE) {
  rig.couriers.outcomes = [outcome];
  await rig.on();
  await rig.type("the total is wrong");
  const [draft] = rig.desk;
  if (draft?.status !== "logged") throw new Error("it was not sent");
  return draft;
}

const save = (rig: Rig, draftId: string, now: DraftText) =>
  rig.decide({ action: "change-issue", draftId, text: now });

test("[ISS-7.a] an issue that left by itself keeps everything that can be read again", async () => {
  const rig = new Rig(diskWith({ approval: false }));
  const draft = await sentAtOnce(rig);
  expect(draft).toMatchObject({ text: { happened: "It broke." }, words: [{ text: "the total is wrong" }] });
  expect(draft.preview).toContain("create_issue");
  expect(draft.changing).toEqual({ can: "ask" });
  expect(rig.disk.drafts.disk.size).toBe(0);
});

test("[ISS-7.d] how a tracker changes an issue is looked up when asked for, and used only after a yes", async () => {
  const rig = new Rig(diskWith({ approval: false }));
  const draft = await sentAtOnce(rig);
  rig.couriers.changer = { ok: true, value: CHANGER };
  await save(rig, draft.id, { ...draft.text, title: "Another title" });
  expect(rig.couriers.calls).toHaveLength(1);
  await rig.decide({ action: "learn-changes", draftId: draft.id });
  await rig.decide({ action: "learn-changes", draftId: draft.id });
  const asks = rig.sent.filter((one) => one.type === "ask");
  expect(asks).toMatchObject([
    {
      kind: "change",
      changes: [{ path: ["destinations", "tracker", "changes"], value: { tool: "update_issue" } }],
    },
  ]);
  expect(rig.desk[0]?.changing).toEqual({ can: "ask" });
  const [ask] = asks;
  await rig.decide({ action: "answer", askId: ask?.type === "ask" ? ask.id : "", allow: true });
  expect(rig.desk[0]?.changing).toEqual({ can: "yes" });
  expect(rig.couriers.calls).toHaveLength(1);
  expect(rig.broken).toEqual([]);
});

test("[ISS-7.b][ISS-7.c] the first change shows its call, the next one goes at once, and no second issue is made", async () => {
  const rig = new Rig(diskWith({ approval: false, changes: CHANGES }));
  const draft = await sentAtOnce(rig);
  await save(rig, draft.id, { ...draft.text, title: "Another title" });
  const waiting = rig.desk[0]?.change;
  expect(waiting).toMatchObject({ status: "waiting", preview: expect.stringContaining("update_issue") });
  expect(rig.couriers.calls).toHaveLength(1);
  await rig.decide({ action: "send-change", draftId: draft.id, fingerprint: "another" });
  expect(rig.couriers.calls).toHaveLength(1);
  expect(rig.desk[0]?.change?.status).toBe("waiting");
  await rig.decide({ action: "send-change", draftId: draft.id, fingerprint: waiting?.fingerprint ?? "" });
  expect(rig.couriers.calls[1]).toMatchObject({
    tool: "update_issue",
    fields: { issue_id: "i-1", title: "Another title" },
  });
  expect(Object.keys(rig.couriers.calls[1]?.fields ?? {})).toEqual(["issue_id", "title"]);
  expect(rig.desk[0]).toMatchObject({
    status: "logged",
    text: { title: "Another title" },
    change: { status: "done" },
    link: draft.link,
  });
  await save(rig, draft.id, { ...draft.text, title: "A third title" });
  expect(rig.couriers.calls.map(({ tool }) => tool)).toEqual([
    "create_issue",
    "update_issue",
    "update_issue",
  ]);
  expect(rig.desk).toHaveLength(1);
  // The next issue there is not the first one again.
  await rig.type("another thing");
  expect(rig.desk[1]?.firstHere).toBeUndefined();
  expect(rig.disk.drafts.disk.size).toBe(0);
  expect(rig.broken).toEqual([]);
});

test("[ISS-7.e] a change that did not arrive keeps the text, says why, and can be saved again", async () => {
  const rig = new Rig(diskWith({ approval: false, changes: CHANGES }));
  const draft = await sentAtOnce(rig);
  const now = { ...draft.text, title: "Another title" };
  await save(rig, draft.id, now);
  const fingerprint = rig.desk[0]?.change?.fingerprint ?? "";
  rig.couriers.outcomes = [{ status: "refused", problem: "The project is archived." }];
  await rig.decide({ action: "send-change", draftId: draft.id, fingerprint });
  expect(rig.desk[0]).toMatchObject({
    status: "logged",
    text: draft.text,
    change: { status: "failed", text: now, problem: "The project is archived." },
  });
  await rig.decide({ action: "drop-change", draftId: draft.id });
  expect(rig.desk[0]?.change).toBeUndefined();
  // Nothing of what was changed has a field there.
  await save(rig, draft.id, { ...draft.text, priority: "urgent" });
  expect(rig.desk[0]?.change).toMatchObject({
    status: "failed",
    problem: expect.stringContaining("no field"),
  });
  expect(rig.couriers.calls).toHaveLength(2);
});

test("[ISS-7.e] while one change is on its way a second one waits for its answer", async () => {
  const rig = new Rig(diskWith({ approval: false, changes: CHANGES }));
  const draft = await sentAtOnce(rig);
  await save(rig, draft.id, { ...draft.text, title: "Another title" });
  rig.couriers.outcomes = ["hang"];
  const fingerprint = rig.desk[0]?.change?.fingerprint ?? "";
  await rig.decide({ action: "send-change", draftId: draft.id, fingerprint });
  await save(rig, draft.id, { ...draft.text, title: "A third title" });
  expect(rig.couriers.calls).toHaveLength(2);
  expect(rig.desk[0]?.change?.status).toBe("sending");
});

test("[ISS-7.e] a tracker that cannot change an issue, or did not name it, says so", async () => {
  const rig = new Rig(diskWith({ approval: false }));
  const draft = await sentAtOnce(rig);
  await rig.decide({ action: "learn-changes", draftId: draft.id });
  expect(rig.desk[0]?.changing).toMatchObject({ can: "no", why: expect.stringContaining("no tool") });
  const nameless = new Rig(diskWith({ approval: false, changes: CHANGES }));
  await sentAtOnce(nameless, { status: "done", says: "Created." });
  expect(nameless.desk[0]?.changing).toMatchObject({
    can: "no",
    why: expect.stringContaining("did not say"),
  });
});

test("[ISS-7.c] an issue is not looked for at another tracker that took the same name since", async () => {
  const rig = new Rig(diskWith({ approval: false, changes: CHANGES }));
  const draft = await sentAtOnce(rig);
  const server = { command: "another-tracker", args: [] };
  await rig.decide({
    action: "change",
    changes: [{ path: ["destinations", "tracker", "server"], value: server }],
  });
  expect(rig.desk[0]?.changing?.can).toBe("no");
  await save(rig, draft.id, { ...draft.text, title: "Another title" });
  expect(rig.couriers.calls).toHaveLength(1);
});

test("[ISS-7.b] in a file and in a report the issue is written again in its own place", async () => {
  for (const destination of ["notes", "report"]) {
    const rig = new Rig(diskWith({}, destination));
    rig.couriers.outcomes = [{ status: "done", link: "/issues.md", says: "Added." }];
    await rig.on();
    await rig.type("the total is wrong");
    const [draft] = rig.desk;
    if (!draft) throw new Error("no draft");
    await rig.approve(draft);
    expect(rig.desk[0]?.changing, destination).toEqual({ can: "yes" });
    await save(rig, draft.id, { ...draft.text, title: "Another title" });
    expect(rig.desk[0]).toMatchObject({ text: { title: "Another title" }, change: { status: "done" } });
    if (destination === "notes") {
      expect(rig.couriers.files[1]?.replaces).toBe(rig.couriers.files[0]?.text);
      expect(rig.couriers.files[1]?.text).toContain("Another title");
      expect(rig.desk[0]?.preview).toBe(rig.couriers.files[1]?.text);
    } else {
      const report = rig.couriers.reports[1]?.text ?? "";
      expect(report).toContain("1 bug.");
      expect(report).toContain("Another title");
      expect(report).not.toContain(draft.text.title);
    }
  }
});

test("[ISS-7.e] after a change without a clear answer, going back to the old text is sent as well", async () => {
  const rig = new Rig(diskWith({ approval: false, changes: CHANGES }));
  const draft = await sentAtOnce(rig);
  await save(rig, draft.id, { ...draft.text, title: "Another title" });
  rig.couriers.outcomes = [{ status: "unknown", problem: "No clear answer came back." }];
  const fingerprint = rig.desk[0]?.change?.fingerprint ?? "";
  await rig.decide({ action: "send-change", draftId: draft.id, fingerprint });
  expect(rig.desk[0]).toMatchObject({ text: draft.text, change: { status: "unknown" } });
  await save(rig, draft.id, draft.text);
  await rig.decide({
    action: "send-change",
    draftId: draft.id,
    fingerprint: rig.desk[0]?.change?.fingerprint ?? "",
  });
  expect(rig.couriers.calls[2]?.fields).toEqual({ issue_id: "i-1", title: draft.text.title });
  expect(rig.desk[0]?.change?.status).toBe("done");
});

test("[ISS-7.e] a text saved after the tracker's settings changed is kept on the issue", async () => {
  const rig = new Rig(diskWith({ approval: false, changes: CHANGES }));
  const draft = await sentAtOnce(rig);
  const server = { command: "another-tracker", args: [] };
  await rig.decide({
    action: "change",
    changes: [{ path: ["destinations", "tracker", "server"], value: server }],
  });
  const now = { ...draft.text, title: "Another title" };
  await save(rig, draft.id, now);
  expect(rig.desk[0]?.change).toMatchObject({ status: "failed", text: now });
});
