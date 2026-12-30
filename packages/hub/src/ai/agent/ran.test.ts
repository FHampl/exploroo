/** What an agent's call for a picture gives back: the tracker's answer as data, and nothing of it as text. */
import type { ConnectorCall } from "@exploroo/core";
import { expect, test } from "vitest";
import { whatRan } from "./ran.js";

const LINK = {
  uploadUrl: "https://put.files.test/1?sign=secret",
  attachment: { url: "https://files.test/1" },
};
const CALL: ConnectorCall = {
  destinationId: "tracker",
  settings: {
    kind: "connector",
    label: "Tracker",
    heldBy: "agent",
    serverName: "tracker",
    tool: "create_issue",
    fields: {},
    approval: true,
  },
  tool: "create_upload",
  fields: { filename: "picture-1.png" },
  step: "picture",
};
const ran = (output: unknown, ended: "completed" | "failed" = "completed") => {
  const call = { server: "tracker", tool: CALL.tool, fields: CALL.fields };
  return whatRan([{ call, verdict: "allowed", ended, output }], CALL).outcome;
};
const content = [{ type: "text", text: JSON.stringify(LINK) }];

test("[SPD-3.f] the answer comes back as data, however the agent passes it on, and its link never as text", () => {
  for (const output of [
    { content },
    { result: { content } },
    content,
    JSON.stringify(LINK),
    { content: [], structuredContent: LINK },
  ])
    expect(ran(output)).toEqual({ status: "done", says: "", data: LINK });
});

test("[SPD-3.f] a refusal is told, and a lost answer says to look there first", () => {
  expect(ran({ content: [{ type: "text", text: "The issue is locked." }] }, "failed")).toMatchObject({
    status: "refused",
    problem: "The issue is locked.",
  });
  expect(ran("Connection closed", "failed")).toMatchObject({
    status: "unknown",
    problem: expect.stringContaining("picture may be there already"),
  });
});

test("[SEC-3.c] a second call that nobody approved is told without its answer, which can hold a link", () => {
  const call = { server: "tracker", tool: CALL.tool, fields: CALL.fields };
  const one = { call, verdict: "allowed", ended: "completed", output: { content } } as const;
  const { outcome } = whatRan([one, { ...one }], CALL);
  expect(outcome).toMatchObject({ status: "unknown", problem: expect.stringContaining("create_upload") });
  expect(JSON.stringify(outcome)).not.toContain("secret");
});
