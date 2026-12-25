/** The nine tools the AI gets. Five read. Four hand something to the hub, where the policy gate decides. */
import { z } from "zod";
import { DraftText } from "./draft.js";
import { PluginMoments, SettingChange } from "./settings.js";

const remarkId = z.string().describe("The id on the remark's card");
const mark = z.number().int().min(1).describe("The number of the mark, as in [1]");

export const TOOLS = {
  get_journey: {
    about: "Earlier steps of the person's path, oldest first.",
    input: z.strictObject({
      from: z.number().int().min(0).default(0).describe("0 is the oldest step kept"),
      count: z.number().int().min(1).max(100).default(30),
    }),
  },
  get_element: {
    about: "Everything known about one mark: attributes, styles and what stands around it.",
    input: z.strictObject({ remarkId, mark }),
  },
  get_screenshot: {
    about: "A picture of the visible page, or of one mark up close.",
    input: z.strictObject({
      remarkId,
      mark: mark.optional(),
      longSide: z.number().int().min(200).max(1000).default(1000),
    }),
  },
  get_errors: {
    about: "Console errors, uncaught errors and failed requests, newest first.",
    input: z.strictObject({ count: z.number().int().min(1).max(50).default(20) }),
  },
  get_page_outline: {
    about: "The visible structure of the page now: headings, landmarks and controls.",
    input: z.strictObject({}),
  },
  submit_issue_draft: {
    about: "Hand in one drafted issue. Call it once for each separate remark. The person approves it later.",
    input: DraftText.extend({
      remarkId,
      marks: z.array(mark).max(20).default([]).describe("The marks this issue is about"),
      replaces: z.string().optional().describe("The id of a waiting draft this one corrects"),
    }),
  },
  ask_user: {
    about: "Ask the person one short question. Only when the issue would be unusable without the answer.",
    input: z.strictObject({ remarkId, question: z.string().min(3).max(300) }),
  },
  propose_settings_change: {
    about:
      "Change how Exploroo works, when the person asks for it. Wording changes apply at once. Others need their OK.",
    input: z.strictObject({ why: z.string().max(300), changes: z.array(SettingChange).min(1).max(10) }),
  },
  propose_plugin: {
    about:
      "Hand in the code of a small MCP server over stdio, as one JavaScript module that imports nothing but Node built-ins. Nothing runs until the person approves it. `runs` names the tool Exploroo calls with each remark (its answer joins the card), to deliver an approved issue, or after an issue was logged. A tool gets one object with what `receives` lists.",
    input: z.strictObject({
      id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,40}$/),
      label: z.string().max(100),
      why: z.string().max(300),
      code: z.string().max(200_000),
      receives: z.array(z.enum(["draft", "journey", "trouble", "pictures"])).default([]),
      tools: z.array(z.string()).max(10).default([]),
      runs: PluginMoments.default({}),
    }),
  },
} as const;

export type ToolName = keyof typeof TOOLS;
export type ToolInput<N extends ToolName> = z.infer<(typeof TOOLS)[N]["input"]>;
export const TOOL_NAMES = Object.keys(TOOLS) as ToolName[];
