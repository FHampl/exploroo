/** The two calls around an upload, and the link read out of what a tracker answers. */
import type { PictureSettings } from "@exploroo/protocol";
import { expect, test } from "vitest";
import { finishFields, startFields, uploadLink } from "./picture-call.js";
import { shownWhole } from "./prepare.js";

const SETTINGS: PictureSettings = {
  start: {
    tool: "create_upload",
    fields: { filename: { text: "{name}" }, contentType: { text: "{type}" }, size: { text: "{size}" } },
  },
  finish: {
    tool: "add_attachments",
    issue: "issueId",
    fields: { attachments: { value: ["{answer.attachments}"] } },
  },
};
const FACTS = { name: "picture-1.png", type: "image/png", size: 300, issue: "i-1" } as const;
const ATTACHMENT = { url: "https://files.test/1", filename: "picture-1.png" };
const ANSWER = { uploadUrl: "https://put.test/1?sign=x", attachment: ATTACHMENT };
const linkOf = (answer: unknown) => uploadLink(answer, { type: "image/png" });

test("[SPD-3.f] the first call names the file, the second hands back what the tracker answered, unchanged", () => {
  expect(startFields(SETTINGS, FACTS)).toEqual({
    ok: true,
    value: { filename: "picture-1.png", contentType: "image/png", size: 300 },
  });
  expect(finishFields(SETTINGS, FACTS, ANSWER)).toEqual({
    ok: true,
    value: { attachments: [ATTACHMENT], issueId: "i-1" },
  });
  expect(finishFields(SETTINGS, FACTS, { uploadUrl: "https://put.test/1" })).toMatchObject({ ok: false });
});

test("[SEC-3.c] an answer cannot change which issue gets the file", () => {
  const answer = { ...ANSWER, issueId: "other", issue: "other" };
  expect(finishFields(SETTINGS, FACTS, answer)).toMatchObject({ value: { issueId: "i-1" } });
});

test("[SPD-3.f] the link is found with the headers that belong to it, wherever the answer has them", () => {
  const plain = { "Content-Type": "image/png" };
  expect(linkOf(ANSWER)).toEqual({ ok: true, value: { address: ANSWER.uploadUrl, headers: plain } });
  const inside = {
    upload: {
      uploadRequest: { url: "https://put.test/2", headers: [{ key: "x-amz-acl", value: "private" }] },
    },
  };
  expect(linkOf(inside)).toEqual({
    ok: true,
    value: { address: "https://put.test/2", headers: { ...plain, "x-amz-acl": "private" } },
  });
  const typed = {
    ...ANSWER,
    headers: {
      "content-type": "image/x",
      Host: "evil.test",
      Cookie: "a",
      Authorization: "b",
      "X-HTTP-Method-Override": "DELETE",
    },
  };
  expect(linkOf(typed)).toMatchObject({ ok: true });
  expect(linkOf(typed)).toHaveProperty("value.headers", { "content-type": "image/x" });
});

test("[SPD-3.f] an answer without a link, or with one that wants more than the file, is refused", () => {
  for (const answer of [undefined, "https://put.test/1", {}, { url: "https://files.test/1" }])
    expect(linkOf(answer)).toMatchObject({ ok: false });
  expect(linkOf({ ...ANSWER, method: "POST" })).toMatchObject({ ok: false });
  expect(linkOf({ ...ANSWER, fields: { key: "a" } })).toMatchObject({ ok: false });
});

test("[SEC-3.c] the upload link is never what is attached, and nothing too large or too deep is handed on", () => {
  const settings: PictureSettings = {
    ...SETTINGS,
    finish: { tool: "add_attachment", issue: "issueId", fields: { url: { text: "{answer.url}" } } },
  };
  const url = "https://put.test/1?sign=secret";
  const both = { uploadRequest: { url }, attachment: { url: "https://files.test/1" } };
  expect(finishFields(settings, FACTS, both)).toMatchObject({ value: { url: "https://files.test/1" } });
  expect(finishFields(settings, FACTS, { uploadRequest: { url } })).toMatchObject({ ok: false });
  let deep: unknown = {};
  for (let at = 0; at < 20_000; at++) deep = [deep];
  const wide = Array.from({ length: 300_000 }, () => ({}));
  for (const one of [deep, wide, "x".repeat(30_000)])
    expect(finishFields(settings, FACTS, { ...ANSWER, attachment: undefined, url: one }).ok).toBe(false);
  expect(linkOf({ wide, ...ANSWER }).ok).toBe(true);
});

test("[SPD-3.f] a field of any name takes its value from the answer", () => {
  const fields = { "file ref": { text: "{answer.file ref}" } };
  const settings = { ...SETTINGS, finish: { ...SETTINGS.finish, fields } };
  expect(finishFields(settings, FACTS, { ...ANSWER, "file ref": "r1" })).toMatchObject({
    value: { "file ref": "r1" },
  });
});

test("[SPD-3.f] that pictures follow is still said under a call too long to be shown whole", () => {
  const shown = shownWhole("x".repeat(30_000), (text) => `fp${text.length}`, "\n\nPictures follow.");
  if (!shown.ok) throw new Error(shown.problem);
  expect(shown.value).toHaveLength(20_000);
  expect(shown.value).toMatch(/as fp30000\.\]\n\nPictures follow\.$/);
});
