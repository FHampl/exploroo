/** Attacks the way a picture leaves: another tool, another issue, another address, a used approval. */
import type { ConnectorSettings, PictureSettings } from "@exploroo/protocol";
import { expect, test } from "vitest";
import type { ApprovalRecord } from "../delivery/approvals.js";
import { sampleConnector } from "../delivery/testing/sample-draft.js";
import { defaultSettings } from "../settings/read.js";
import { PolicyGate } from "./index.js";

const PICTURES: PictureSettings = {
  start: { tool: "create_upload", fields: { filename: { text: "{name}" } } },
  finish: { tool: "add_attachments", issue: "issueId", fields: { url: { text: "{answer.url}" } } },
};
const ADDRESS = "https://put.files.test/1?sign=x";

function setup(more: Partial<ConnectorSettings> = {}) {
  const connector: ConnectorSettings = { ...sampleConnector(), pictures: PICTURES, ...more };
  const base = defaultSettings();
  const settings = { ...base, destinations: { ...base.destinations, held: connector } };
  return { gate: new PolicyGate({ settings: () => settings }), connector };
}

let count = 0;
function approval(more: Partial<ApprovalRecord> = { pictures: "i-1" }): ApprovalRecord {
  const id = `a${++count}`;
  return { id, draftId: "d1", fingerprint: "f", destinationId: "held", at: 1, by: "person", ...more };
}

function opens(tool: string, fields: Record<string, unknown>, more?: Partial<ApprovalRecord>): boolean {
  const { gate, connector } = setup();
  return gate.openHook({ destinationId: "held", settings: connector, tool, fields }, approval(more)).ok;
}

const goesTo = (address: string, more: Partial<ConnectorSettings> = {}, record = approval()) =>
  setup(more).gate.decide({ kind: "picture-upload", approval: record, address }).verdict;

test("[SEC-3.c] an approval for a picture opens the two tools of the upload, only at that issue", () => {
  expect(opens("create_upload", { filename: "a.png" })).toBe(true);
  expect(opens("add_attachments", { issueId: "i-1", url: "x" })).toBe(true);
  expect(opens("add_attachments", { issueId: "i-2", url: "x" })).toBe(false);
  expect(opens("add_attachments", { url: "x" })).toBe(false);
  expect(opens("create_issue", { title: "x" })).toBe(false);
  expect(opens("delete_issue", { issueId: "i-1" })).toBe(false);
});

test("[SEC-3.c] an approval for an issue or a change opens neither of them", () => {
  expect(opens("create_upload", { filename: "a.png" }, {})).toBe(false);
  expect(opens("add_attachments", { issueId: "i-1" }, { changes: "i-1" })).toBe(false);
});

test("[SEC-3.c] a picture goes to a public, secure address and to nothing inside", () => {
  expect(goesTo(ADDRESS)).toBe("allow");
  const refused = [
    "http://put.files.test/1",
    "https://localhost/1",
    "https://127.0.0.1/1",
    "https://10.0.0.1/1",
    "https://0x7f000001/1",
    "https://2130706433/1",
    "https://[::1]/1",
    "https://[::ffff:10.0.0.1]/1",
    "https://intranet/1",
    "https://nas.local/1",
    "https://db.internal/1",
    "https://nas.local./1",
    "file:///etc/passwd",
    "javascript:alert(1)",
    "",
  ];
  const remote = { server: { url: "https://tracker.test/mcp", signIn: "none" as const } };
  for (const address of refused) expect([address, goesTo(address, remote)]).toEqual([address, "deny"]);
});

test("[SEC-3.c] only a tracker with an address here may take it here, never a program that may stand for another", () => {
  const here = "http://127.0.0.1:4000/1";
  const local = { server: { url: "http://localhost:3000/mcp", signIn: "none" as const } };
  expect(goesTo(here, local)).toBe("allow");
  expect(goesTo(here)).toBe("deny");
  expect(goesTo(here, { ...local, heldBy: "agent", serverName: "tracker" })).toBe("deny");
  expect(goesTo("http://192.168.1.4/1", local)).toBe("deny");
});

test("[SEC-3.c] the tool that makes or changes an issue is no step of an upload, whatever the settings say", () => {
  const starts = (tool: string) => {
    const { gate, connector } = setup({
      changes: { tool: "update_issue", issue: "issueId", fields: {} },
      pictures: { ...PICTURES, start: { tool, fields: {} } },
    });
    return gate.openHook({ destinationId: "held", settings: connector, tool, fields: {} }, approval()).ok;
  };
  expect(["create_upload", "create_issue", "update_issue", "add_attachments"].map(starts)).toEqual([
    true,
    false,
    false,
    false,
  ]);
});

test("[SEC-3.c] without the person's yes to the tools, with another approval, or a second time, it stays", () => {
  expect(goesTo(ADDRESS, { pictures: undefined })).toBe("deny");
  expect(goesTo(ADDRESS, {}, approval({}))).toBe("deny");
  expect(goesTo(ADDRESS, {}, approval({ pictures: "i-1", destinationId: "file" }))).toBe("deny");
  const { gate } = setup();
  const record = approval();
  const ask = () => gate.decide({ kind: "picture-upload", approval: record, address: ADDRESS }).verdict;
  expect([ask(), ask()]).toEqual(["allow", "deny"]);
});

test("[SEC-3.c] an approval for a picture writes no file", () => {
  const { gate } = setup();
  const record = approval({ pictures: "i-1", destinationId: "file" });
  const path = "/home/you/.exploroo/x.md";
  expect(gate.decide({ kind: "file-write", approval: record, paths: [path] }).verdict).toBe("deny");
});
