/** Which two tools of a connector bring a picture to an issue, and that anything unclear is a no. */
import { expect, test } from "vitest";
import { type PictureTools, pictureToolsAmong, proposePictures } from "./picture-tools.js";
import { sampleConnector } from "./testing/sample-draft.js";

const text = { type: "string" };
const count = { type: "integer" };
const list = { type: "array", items: { type: "object" } };
const shape = (tool: string, properties: Record<string, unknown>, required = Object.keys(properties)) => ({
  tool,
  inputSchema: { type: "object", properties, required },
});

const CREATE = shape("create_issue", { title: text });
/** One link per file, and a list of what was uploaded. */
const LISTED: PictureTools = {
  start: shape("create_upload", { filename: text, contentType: text, size: count }),
  finish: shape("add_attachments", { issueId: text, attachments: list }),
};
/** The issue is named in both steps, and the uploaded file by its address. */
const NAMED: PictureTools = {
  start: shape(
    "prepare_attachment_upload",
    { issue: text, filename: text, contentType: text, size: count, subtitle: text },
    ["issue", "filename", "contentType", "size"],
  ),
  finish: shape("create_attachment_from_upload", { issue: text, assetUrl: text, title: text }, [
    "issue",
    "assetUrl",
  ]),
};

test("[SPD-3.f] two ways of trackers to take a file are understood from the tools alone", () => {
  expect(proposePictures(sampleConnector(), LISTED)).toEqual({
    ok: true,
    value: {
      start: {
        tool: "create_upload",
        fields: { filename: { text: "{name}" }, contentType: { text: "{type}" }, size: { text: "{size}" } },
      },
      finish: {
        tool: "add_attachments",
        issue: "issueId",
        fields: { attachments: { value: ["{answer.attachments}"] } },
      },
    },
  });
  expect(proposePictures(sampleConnector(), NAMED)).toMatchObject({
    ok: true,
    value: {
      start: { fields: { issue: { text: "{issue}" }, filename: { text: "{name}" } } },
      finish: { issue: "issue", fields: { assetUrl: { text: "{answer.assetUrl}" } } },
    },
  });
});

test("[SPD-3.f] they are found among all tools of a connector, never the ones that take the bytes or do harm", () => {
  const bytes = shape("create_attachment", { issue: text, base64Content: text, filename: text });
  const harm = shape("delete_attachment", { issue: text, id: text });
  const tools = [CREATE, bytes, harm, NAMED.finish, NAMED.start];
  expect(pictureToolsAmong(sampleConnector(), tools)).toEqual(NAMED);
  expect(pictureToolsAmong(sampleConnector(), [CREATE, bytes, harm])).toBeUndefined();
  expect(pictureToolsAmong(sampleConnector(), [CREATE, bytes, NAMED.start])).toBeUndefined();
});

test("[CHO-2.k] tools that are not for this, or want what nobody knows, are refused with the reason", () => {
  const refusal = (tools: Partial<PictureTools>) => {
    const found = proposePictures(sampleConnector(), { ...LISTED, ...tools });
    return found.ok ? "" : found.problem;
  };
  const files = { filename: text, contentType: text, size: count };
  expect(refusal({ start: shape("run_command", files) })).toContain("not for uploading");
  expect(refusal({ finish: shape("delete_attachments", { issueId: text }) })).toContain("not for uploading");
  expect(refusal({ finish: shape("create_issue", { issueId: text }) })).toContain("not for uploading");
  expect(refusal({ start: shape("create_upload", { ...files, folder: text }) })).toContain("folder");
  expect(refusal({ start: shape("create_upload", { size: count }) })).toContain("no link for a file");
  expect(refusal({ finish: shape("add_attachments", { attachments: list }) })).toContain("which issue");
  expect(refusal({ finish: shape("add_attachments", { issueId: text }) })).toContain("what was uploaded");
  expect(refusal({ finish: shape("add_attachments", { issueId: text, sha256: text }) })).toContain("sha256");
});
