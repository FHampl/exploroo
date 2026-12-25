/** Proves that a plug-in is handed only what it was granted, and that the preview shows exactly that. */
import type { PluginSettings } from "@exploroo/protocol";
import { expect, test } from "vitest";
import { prepareDelivery, staysBehind } from "./index.js";
import { sampleDraft } from "./testing/sample-draft.js";

const SEND = {
  kind: "plugin" as const,
  label: "Team notes",
  plugin: "team",
  tool: "send_issue",
  approval: true,
};

const plugin = (receives: PluginSettings["receives"], tools = ["send_issue"]): PluginSettings => ({
  label: "Team notes",
  fingerprint: "code:1",
  receives,
  tools,
  runs: { issue: "send_issue" },
});

test("[CUS-3.b] the preview of a plug-in's destination is the tool and the one object it is handed", () => {
  const draft = sampleDraft();
  const prepared = prepareDelivery(draft, SEND, { plugin: plugin(["draft", "pictures"]) });
  if (!prepared.ok) throw new Error(prepared.problem);
  const { preview, fields } = prepared.value;
  expect(preview.startsWith("send_issue\n{")).toBe(true);
  expect(JSON.parse(preview.slice("send_issue\n".length))).toEqual(fields);
  expect(Object.keys(fields ?? {})).toEqual(["draft", "pictures"]);
  const { id, remarkIds, text, words, place } = draft;
  expect(fields?.draft).toEqual({ id, remarkIds, text, words, place });
  // A picture is named with its size. Its bytes are not in what the person reads.
  expect(fields?.pictures).toEqual(
    draft.pictures.map(({ format, width, height }) => ({
      name: expect.any(String),
      type: format,
      width,
      height,
    })),
  );
  expect(preview).not.toContain("fingerprint");
});

test("[CUS-3.b] a part that was not granted is not handed over, and the draft says so before the approval", () => {
  const draft = sampleDraft();
  const nothing = prepareDelivery(draft, SEND, { plugin: plugin([]) });
  expect(nothing).toMatchObject({ ok: true, value: { preview: "send_issue\n{}", fields: {} } });
  expect(staysBehind(draft, SEND, { plugin: plugin([]) })).toEqual([
    "The text of the issue, your words and the page: this plug-in was not granted them.",
    ...(draft.path.length > 0 ? ["The steps you took: this plug-in was not granted them."] : []),
    ...(draft.trouble.length > 0 ? ["The errors on the page: this plug-in was not granted them."] : []),
    ...(draft.pictures.length === 1 ? ["The picture: this plug-in was not granted it."] : []),
  ]);
  const all = plugin(["draft", "journey", "trouble", "pictures"]);
  expect(staysBehind(draft, SEND, { plugin: all })).toEqual([]);
  const whole = prepareDelivery(draft, SEND, { plugin: all });
  expect(Object.keys(whole.ok ? (whole.value.fields ?? {}) : {})).toEqual([
    "draft",
    "journey",
    "trouble",
    "pictures",
  ]);
});

test("[CUS-3.b] a plug-in that is gone, or lost the tool, is named before anything is sent", () => {
  const draft = sampleDraft();
  expect(prepareDelivery(draft, SEND)).toEqual({
    ok: false,
    problem: "The plug-in team is not installed.",
    fix: "Install it again, or choose another destination.",
  });
  expect(prepareDelivery(draft, SEND, { plugin: plugin(["draft"], ["other"]) })).toMatchObject({
    ok: false,
    problem: "The plug-in Team notes was not granted the tool send_issue.",
  });
});
