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

test("[CHO-2.k] a tool that makes an issue or harms a file is never one of the two, wherever it stands", () => {
  const wrong = [
    shape("file_bug", { title: text }),
    shape("file_name", { name: text }),
    shape("create_image_folder", { name: text }),
    shape("upload_label", { name: text }),
    ...[
      "purge_attachments",
      "detach_file",
      "destroy_asset",
      "send_file",
      "make_file_public",
      "attach_label",
    ].map((tool) => shape(tool, { issue: text, url: text })),
  ];
  const start = shape("create_upload", { filename: text });
  const finish = shape("add_attachment", { issue_id: text, url: text });
  expect(pictureToolsAmong(sampleConnector(), [...wrong, start, finish])).toEqual({ start, finish });
  expect(pictureToolsAmong(sampleConnector(), wrong)).toBeUndefined();
});

test("[CHO-2.k] of several pairs the one with the most in common is taken, and two alike are unclear", () => {
  const upload = (tool: string) => shape(tool, { filename: text });
  const attach = (tool: string) => shape(tool, { issueId: text, url: text });
  const [tracker, blog] = [upload("create_tracker_upload"), upload("create_blog_upload")];
  const [toTracker, toBlog] = [attach("add_tracker_attachments"), attach("add_blog_attachments")];
  const connector = { ...sampleConnector(), tool: "create_tracker_issue" };
  expect(pictureToolsAmong(connector, [blog, toBlog, toTracker, tracker])).toEqual({
    start: tracker,
    finish: toTracker,
  });
  expect(pictureToolsAmong(sampleConnector(), [blog, toBlog, toTracker, tracker])).toBeUndefined();
});
