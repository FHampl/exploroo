/** The one settings file. Everything a person or the AI can adjust, with a safe default for each. */
import { z } from "zod";
import { Priority } from "./draft.js";
import { Json } from "./json.js";

const Name = z.string().regex(/^[a-z0-9][a-z0-9-]{0,40}$/, "use lower case letters, digits and hyphens");
const perKind = <T extends z.ZodType>(value: T) =>
  z.strictObject({ bug: value, improvement: value, question: value });

export const AgentSettings = z.strictObject({
  via: z.literal("agent"),
  label: z.string(),
  command: z.string(),
  args: z.array(z.string()).default([]),
  model: z.string().optional(),
  /** Folder the agent works in. Without one it gets an empty folder. */
  folder: z.string().optional(),
});

export const ModelSettings = z.strictObject({
  via: z.literal("api"),
  label: z.string(),
  provider: z.enum(["anthropic", "openai", "xai"]),
  model: z.string(),
});

export const ServerSettings = z.union([
  z.strictObject({ command: z.string(), args: z.array(z.string()).default([]) }),
  /** The sign-in lives in the system keychain, never here. */
  z.strictObject({
    url: z.url({ protocol: /^https?$/ }),
    signIn: z.enum(["none", "token", "browser"]).default("none"),
  }),
]);

const translate = z.record(z.string(), z.string()).optional();
const LONGEST_VALUE = 8000;

/**
 * Which field of the connector's tool takes what. `{title}` style text, with optional translation of values. A field
 * that holds more than text gets a `value`, and every text inside it can use the same `{title}` style.
 */
export const FieldMapping = z.union([
  z.strictObject({ text: z.string().max(LONGEST_VALUE), translate }),
  z.strictObject({
    value: Json.refine((value) => JSON.stringify(value).length <= LONGEST_VALUE, "is too long"),
    translate,
    /** What was chosen for its parts, in words, because the value may hold only numbers. */
    says: z.record(z.string(), z.string().max(500)).optional(),
  }),
]);
export type FieldMapping = z.infer<typeof FieldMapping>;

const approval = z.boolean().default(true);

/** The tool that changes an issue which is there already. Never the one that creates them. */
export const ChangeSettings = z.strictObject({
  tool: z.string().min(1).max(200),
  /** The field that says which issue. */
  issue: z.string().min(1).max(200),
  fields: z.record(z.string(), FieldMapping),
});
export type ChangeSettings = z.infer<typeof ChangeSettings>;

/**
 * How a picture gets to an issue that is there already: one tool gives a link to send the file to, the other attaches
 * it. The texts can use `{name}`, `{type}`, `{size}`, `{issue}`, and for `finish` also `{answer.…}` of `start`.
 */
export const PictureSettings = z.strictObject({
  start: z.strictObject({ tool: z.string().min(1).max(200), fields: z.record(z.string(), FieldMapping) }),
  finish: z.strictObject({
    tool: z.string().min(1).max(200),
    /** The field that says which issue. */
    issue: z.string().min(1).max(200),
    fields: z.record(z.string(), FieldMapping),
  }),
});
export type PictureSettings = z.infer<typeof PictureSettings>;

/** A web address with the issue's own name in its path or after it, never in the host. */
export const ISSUE_PAGE =
  /^https?:\/\/[^\s{}/?#@\\]+\/[^\s{}]*(\{(id|key|number|iid|gid|identifier)\}[^\s{}]*)+$/;
const IssuePage = z
  .string()
  .max(500)
  .regex(ISSUE_PAGE, "use a web address with {id}, {key} or {number} in place of the issue's own");

export const DestinationSettings = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("file"), label: z.string(), path: z.string(), approval }),
  z.strictObject({ kind: z.literal("report"), label: z.string(), folder: z.string(), approval }),
  z.strictObject({
    kind: z.literal("connector"),
    label: z.string(),
    /** `agent` when your agent already has the connector, `exploroo` when the hub holds it. */
    heldBy: z.enum(["agent", "exploroo"]),
    server: ServerSettings.optional(),
    /** The connector's name inside the agent. */
    serverName: z.string().optional(),
    /** The folder it was added for in the agent. Left out when the agent has it everywhere. */
    folder: z.string().optional(),
    tool: z.string(),
    fields: z.record(z.string(), FieldMapping),
    /** There once the person has said yes to it. */
    changes: ChangeSettings.optional(),
    /** The same, for uploading pictures. */
    pictures: PictureSettings.optional(),
    /** Where this tracker shows an issue, for one that does not say it or answers with the address of a copy. */
    page: IssuePage.optional(),
    approval,
  }),
  /** A plug-in that takes the issue somewhere no connector reaches. */
  z.strictObject({ kind: z.literal("plugin"), label: z.string(), plugin: Name, tool: z.string(), approval }),
]);

/** Which of a plug-in's tools the hub calls by itself, and when. Each must be among its granted tools. */
export const PluginMoments = z.strictObject({
  /** Before the AI reads a remark. What the tool answers joins the card, as data. */
  remark: z.string().optional(),
  /** When you approve an issue for the destination this plug-in adds. */
  issue: z.string().optional(),
  /** After any issue was logged. */
  logged: z.string().optional(),
});

export const PluginSettings = z.strictObject({
  label: z.string(),
  /** Fingerprint of the approved code. Changed code does not run. */
  fingerprint: z.string(),
  receives: z.array(z.enum(["draft", "journey", "trouble", "pictures"])).default([]),
  tools: z.array(z.string()).default([]),
  runs: PluginMoments.default({}),
});

export const Settings = z.strictObject({
  version: z.literal(1).default(1),
  ai: Name.default("claude-code"),
  ais: z.record(Name, z.discriminatedUnion("via", [AgentSettings, ModelSettings])).default({}),
  destination: Name.default("markdown"),
  destinations: z.record(Name, DestinationSettings).default({}),
  sites: z.array(z.strictObject({ origin: z.string(), readValues: z.boolean().default(false) })).default([]),
  issue: z
    .strictObject({
      words: perKind(z.string().min(1).max(30)).default({
        bug: "bug",
        improvement: "improvement",
        question: "question",
      }),
      priority: perKind(Priority).default({ bug: "normal", improvement: "normal", question: "low" }),
      labels: perKind(z.array(z.string().max(60)).max(10)).default({
        bug: [],
        improvement: [],
        question: [],
      }),
      template: z.string().max(8000).optional(),
      /** Standing wishes in your own words, given to the AI with every session. */
      habits: z.array(z.string().max(300)).max(20).default([]),
    })
    .prefault({}),
  reply: z
    .strictObject({ length: z.enum(["short", "medium"]).default("short"), aloud: z.boolean().default(true) })
    .prefault({}),
  speech: z.strictObject({ language: z.string().default("en"), voice: z.string().optional() }).prefault({}),
  privacy: z.strictObject({ mask: z.array(z.string().max(300)).max(50).default([]) }).prefault({}),
  storage: z.strictObject({ capMegabytes: z.number().int().min(10).max(2000).default(200) }).prefault({}),
  trustedFolders: z.array(z.string()).default([]),
  plugins: z.record(Name, PluginSettings).default({}),
});
export type Settings = z.infer<typeof Settings>;
export type AiSettings = Settings["ais"][string];
export type DestinationSettings = z.infer<typeof DestinationSettings>;
export type ConnectorSettings = Extract<DestinationSettings, { kind: "connector" }>;
export type PluginSettings = z.infer<typeof PluginSettings>;

/** One change, addressed like `issue.priority.improvement`. A site goes by its origin. `null` removes the entry. */
export const SettingChange = z.strictObject({
  path: z.array(z.string().min(1).max(100)).min(1).max(6),
  value: Json,
});
export type SettingChange = z.infer<typeof SettingChange>;
