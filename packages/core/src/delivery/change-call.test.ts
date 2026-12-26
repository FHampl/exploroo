/** How a tracker changes an issue, and the one call that does it: the right issue, and only what is different. */
import type { ConnectorSettings, DraftText } from "@exploroo/protocol";
import { expect, test } from "vitest";
import { changeCall } from "./change-call.js";
import { canBeForChanges, changeToolBeside, issueFor, proposeChanges } from "./change-tool.js";
import { plainFingerprint, sampleConnector, sampleDraft } from "./testing/sample-draft.js";

const text = { type: "string" };
const FLAT = sampleConnector({
  title: { text: "{title}" },
  description: { text: "{body}" },
  type: { text: "{kind}", translate: { improvement: "feature" } },
  priority: { text: "{priority}" },
  status: { text: "todo" },
  team: { text: "web" },
});
const flatTool = {
  tool: "update_issue",
  inputSchema: {
    type: "object",
    additionalProperties: false,
    properties: {
      issueId: text,
      team: text,
      title: text,
      description: text,
      type: text,
      priority: text,
      status: text,
    },
    required: ["issueId", "team"],
  },
};
const GROUPED = sampleConnector({
  site: { text: "ours" },
  summary: { text: "{title}" },
  description: { text: "{body}" },
  typeName: { text: "{kind}" },
  more: {
    value: { urgency: { name: "{priority}" }, area: { id: "7" } },
    translate: { high: "P1" },
  },
});
const groupedTool = {
  tool: "editIssue",
  inputSchema: {
    type: "object",
    properties: { site: text, issueIdOrKey: text, fields: { type: "object", additionalProperties: {} } },
    required: ["site", "issueIdOrKey", "fields"],
  },
};

function set(connector: ConnectorSettings, tool: { tool: string; inputSchema: unknown }): ConnectorSettings {
  const found = proposeChanges(connector, tool);
  if (!found.ok) throw new Error(found.problem);
  return { ...connector, changes: found.value };
}
const draft = sampleDraft({ status: "logged" });
const change = (connector: ConnectorSettings, now: Partial<DraftText>, inputSchema: unknown = undefined) =>
  changeCall(
    draft,
    { ...draft.text, ...now },
    { connector, issue: "ABC-7" },
    { inputSchema, fingerprint: plainFingerprint },
  );

test("[ISS-7.d] what a tracker takes for a new issue tells what it takes for a change", () => {
  expect(set(FLAT, flatTool).changes).toEqual({
    tool: "update_issue",
    issue: "issueId",
    // A fixed status would be set back by every change. The team is required, so it goes along.
    fields: {
      title: FLAT.fields.title,
      description: FLAT.fields.description,
      type: FLAT.fields.type,
      priority: FLAT.fields.priority,
      team: FLAT.fields.team,
    },
  });
  expect(set(GROUPED, groupedTool).changes).toEqual({
    tool: "editIssue",
    issue: "issueIdOrKey",
    fields: {
      site: { text: "ours" },
      fields: {
        value: { summary: "{title}", description: "{body}", urgency: { name: "{priority}" } },
        translate: { high: "P1" },
      },
    },
  });
});

test("[ISS-7.d] a tool that could make, delete or mean something else is never used for a change", () => {
  for (const tool of [
    "create_issue",
    "save_issue",
    "delete_issue",
    "update_or_create_issue",
    "update_status",
  ])
    expect(canBeForChanges(tool, "create_issue"), tool).toBe(false);
  expect(canBeForChanges("write_issue", "write_issue")).toBe(false);
  const names = ["editComment", "editIssueStatus", "updatePage", "editIssue"].map((name) => ({ name }));
  expect(changeToolBeside("createIssue", names)).toEqual({ name: "editIssue" });
  expect(changeToolBeside("create_ticket", names)).toBeUndefined();
  // Without a required name of the issue the same tool may make a new one.
  const optional = { ...flatTool, inputSchema: { ...flatTool.inputSchema, required: ["team"] } };
  expect(proposeChanges(FLAT, optional)).toMatchObject({ ok: false });
  const wants = { ...flatTool, inputSchema: { ...flatTool.inputSchema, required: ["issueId", "reason"] } };
  expect(proposeChanges(FLAT, wants)).toMatchObject({
    ok: false,
    problem: expect.stringContaining("reason"),
  });
  expect(proposeChanges(sampleConnector({ type: { text: "{kind}" } }), flatTool)).toMatchObject({
    ok: false,
  });
});

test("[ISS-7.b] the field gets what the tracker called the issue, or nothing", () => {
  const names = { id: "10007", key: "ABC-7", number: 7 };
  expect(issueFor("issueIdOrKey", names)).toBe("ABC-7");
  expect(issueFor("issueIdOrKey", { id: "10007" })).toBe("10007");
  expect(issueFor("issue_id", names)).toBe("10007");
  expect(issueFor("issue_number", names)).toBe(7);
  expect(issueFor("id", { number: 7 })).toBeUndefined();
  expect(issueFor("projectId", names)).toBeUndefined();
});

test("[ISS-7.b] only what is different is sent, with the issue and what the tool insists on", () => {
  const flat = set(FLAT, flatTool);
  expect(change(flat, { title: "Another title" }, flatTool.inputSchema)).toMatchObject({
    ok: true,
    value: {
      fields: { issueId: "ABC-7", team: "web", title: "Another title" },
      preview: 'update_issue\n{\n  "issueId": "ABC-7",\n  "title": "Another title",\n  "team": "web"\n}',
      stays: [],
    },
  });
  const grouped = set(GROUPED, groupedTool);
  const urgent = change(grouped, { priority: "urgent" }, groupedTool.inputSchema);
  expect(urgent.ok && urgent.value.fields).toEqual({
    issueIdOrKey: "ABC-7",
    site: "ours",
    fields: { urgency: { name: "urgent" } },
  });
});

test("[ISS-7.e] what the tracker has no field for stays as it was, and is named", () => {
  const grouped = set(GROUPED, groupedTool);
  const both = change(grouped, { kind: "bug", title: "Another title" });
  expect(both).toMatchObject({
    ok: true,
    value: { text: { kind: "improvement", title: "Another title" }, stays: ["kind"] },
  });
  expect(change(grouped, { kind: "bug" })).toMatchObject({ ok: false });
});

test("[ISS-7.b] a field that is empty now is emptied there, and does not keep its old text", () => {
  const connector = sampleConnector({ title: { text: "{title}" }, expected: { text: "{expected}" } });
  const changes = {
    tool: "update_issue",
    issue: "id",
    fields: connector.fields,
  };
  const made = change({ ...connector, changes }, { expected: "" });
  expect(made.ok && made.value.fields).toEqual({ id: "ABC-7", expected: "" });
});
