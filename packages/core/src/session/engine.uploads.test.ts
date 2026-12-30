/** Pictures that go to the tracker of a logged issue: only after a yes, only to that issue, and never at its cost. */
import { expect, test } from "vitest";
import type { JsonObject } from "../policy/same-json.js";
import type { CallOutcome } from "../ports.js";
import { ALL, Disk, pictureFor, Rig, SETTINGS } from "./testing/rig.js";

const text = { type: "string" };
const shape = (tool: string, names: string[]) => ({
  tool,
  inputSchema: {
    type: "object",
    properties: Object.fromEntries(names.map((name) => [name, text])),
    required: names,
  },
});
const TOOLS = {
  start: shape("create_upload", ["filename", "contentType"]),
  finish: shape("add_attachment", ["issue_id", "url"]),
};
const PICTURES = {
  start: { tool: "create_upload", fields: { filename: { text: "{name}" }, contentType: { text: "{type}" } } },
  finish: { tool: "add_attachment", issue: "issue_id", fields: { url: { text: "{answer.url}" } } },
};
const made = (id: string): CallOutcome => ({ status: "done", says: "Created.", issue: { id } });
const LINK: CallOutcome = {
  status: "done",
  says: "",
  data: { uploadUrl: "https://put.files.test/1?sign=secret", url: "https://files.test/1" },
};
const ATTACHED: CallOutcome = { status: "done", says: "" };
const NO: CallOutcome = { status: "refused", problem: "The issue is locked." };

function rigWith(tracker: JsonObject): Rig {
  const disk = new Disk();
  const known = SETTINGS.destinations as Record<string, JsonObject>;
  const destinations = { ...known, tracker: { ...known.tracker, ...tracker } };
  disk.settings = { ...SETTINGS, destinations };
  const rig = new Rig(disk);
  rig.eye = (need) => pictureFor(need);
  return rig;
}

const tools = (rig: Rig) => rig.couriers.calls.map(({ tool }) => tool);

async function sent(rig: Rig, ...outcomes: CallOutcome[]) {
  rig.couriers.outcomes = outcomes;
  await rig.on(ALL);
  await rig.type("the total is wrong");
  const [draft] = rig.desk;
  if (draft?.status !== "logged") throw new Error("it was not sent");
  return draft;
}

test("[SPD-3.f][CHO-2.k] the first Upload asks once, then brings this picture, and the next one follows by itself", async () => {
  const rig = rigWith({ approval: false });
  const draft = await sent(rig, made("i-1"), LINK, ATTACHED, made("i-2"), LINK, ATTACHED);
  rig.couriers.uploader = { ok: true, value: TOOLS };
  await rig.decide({ action: "send-pictures", draftId: draft.id });
  await rig.decide({ action: "send-pictures", draftId: draft.id });
  expect(rig.asks).toMatchObject([
    { kind: "change", changes: [{ path: ["destinations", "tracker", "pictures"], value: PICTURES }] },
  ]);
  expect(tools(rig)).toEqual(["create_issue"]);
  await rig.decide({ action: "answer", askId: rig.asks[0]?.id ?? "", allow: true });
  expect(tools(rig)).toEqual(["create_issue", "create_upload", "add_attachment"]);
  expect(rig.couriers.calls[2]?.fields).toEqual({ issue_id: "i-1", url: "https://files.test/1" });
  expect(rig.couriers.uploads).toMatchObject([
    { link: { address: "https://put.files.test/1?sign=secret" }, picture: { format: "image/png" } },
  ]);
  expect(rig.desk[0]).toMatchObject({ status: "logged", upload: { status: "done" } });
  await rig.type("the button is cut off");
  expect(rig.couriers.calls.at(-1)?.fields).toMatchObject({ issue_id: "i-2" });
  expect(rig.desk.map(({ upload }) => upload?.status)).toEqual(["done", "done"]);
  expect(JSON.stringify(rig.sent)).not.toContain("sign=secret");
  expect(rig.broken).toEqual([]);
});

test("[CHO-2.k] after a no nothing is looked up again by itself, and no picture leaves", async () => {
  const rig = rigWith({ approval: false });
  const draft = await sent(rig, made("i-1"));
  rig.couriers.uploader = { ok: true, value: TOOLS };
  await rig.decide({ action: "send-pictures", draftId: draft.id });
  await rig.decide({ action: "answer", askId: rig.asks[0]?.id ?? "", allow: false });
  await rig.type("the button is cut off");
  expect(rig.couriers.uploads).toEqual([]);
  expect(rig.book.current.destinations.tracker).not.toHaveProperty("pictures");
  expect(rig.desk[0]?.upload).toBeUndefined();
});

test("[SPD-3.f] what will follow the issue stands in the text that is approved", async () => {
  const rig = rigWith({ approval: true, pictures: PICTURES });
  rig.couriers.outcomes = [made("i-1"), LINK, ATTACHED];
  await rig.on(ALL);
  await rig.type("the total is wrong");
  const [draft] = rig.desk;
  if (!draft) throw new Error("no draft");
  expect(draft.preview).toContain("its picture is uploaded with create_upload and add_attachment");
  expect(rig.couriers.calls).toEqual([]);
  await rig.approve(draft);
  expect(rig.couriers.uploads).toHaveLength(1);
  expect(rig.desk[0]?.upload).toEqual({ status: "done" });
});

test("[SPD-3.f] an upload that fails leaves the issue logged and the folder there, and can be tried again", async () => {
  const rig = rigWith({ approval: false, pictures: PICTURES });
  const draft = await sent(rig, made("i-1"), LINK, NO, LINK, ATTACHED);
  expect(draft).toMatchObject({
    status: "logged",
    picturesIn: expect.stringContaining("/uploads/"),
    upload: { status: "failed", problem: "The issue is locked." },
  });
  await rig.decide({ action: "send-pictures", draftId: draft.id });
  expect(rig.desk[0]?.upload).toEqual({ status: "done" });
  await rig.decide({ action: "send-pictures", draftId: draft.id });
  expect(tools(rig).filter((tool) => tool === "create_issue")).toHaveLength(1);
  expect(rig.couriers.uploads).toHaveLength(2);
});

test("[SEC-3.c] a link that points inside is refused before anything is sent there", async () => {
  const data = { uploadUrl: "http://169.254.169.254/latest", url: "x" };
  const rig = rigWith({ approval: false, pictures: PICTURES });
  const draft = await sent(rig, made("i-1"), { status: "done", says: "", data });
  expect(draft.upload).toMatchObject({
    status: "failed",
    problem: expect.stringContaining("public, secure"),
  });
  expect(rig.couriers.uploads).toEqual([]);
  expect(tools(rig)).toEqual(["create_issue", "create_upload"]);
});

test("[SPD-3.f] a tracker without the tools, or that names no issue, is told and the folder stays", async () => {
  const rig = rigWith({ approval: false });
  const draft = await sent(rig, made("i-1"));
  await rig.decide({ action: "send-pictures", draftId: draft.id });
  expect(rig.desk[0]).toMatchObject({ upload: { status: "cannot" }, picturesIn: draft.picturesIn });
  expect(rig.asks).toEqual([]);
  const nameless = rigWith({ approval: false, pictures: PICTURES });
  const other = await sent(nameless, { status: "done", says: "Created." });
  expect(other.upload).toMatchObject({ status: "cannot" });
  expect(tools(nameless)).toEqual(["create_issue"]);
});
