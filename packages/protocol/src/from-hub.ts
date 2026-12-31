/** The messages the hub sends to a surface. Each stays under the browser's 1 MB limit. */
import { z } from "zod";
import { Draft, Kind, Priority } from "./draft.js";
import { FieldMapping, PluginMoments, SettingChange } from "./settings.js";
import { Trackers } from "./trackers.js";

export const StateName = z.enum(["off", "on", "listening", "thinking", "waiting"]);
export type StateName = z.infer<typeof StateName>;

const Choice = z.strictObject({ id: z.string(), label: z.string() });
const Health = z.strictObject({
  ready: z.boolean(),
  says: z.string().max(400),
  fix: z.string().max(400).optional(),
});

/** What Exploroo speaks with when the browser's voice is not good enough. */
export const NaturalVoice = z.strictObject({
  /** The size of the download, while it is not here. */
  megabytes: z.number().optional(),
  /** The voices that are here, the default first. */
  voices: z.array(z.strictObject({ id: z.string(), label: z.string() })).max(20),
  chosen: z.string().optional(),
});
export type NaturalVoice = z.infer<typeof NaturalVoice>;

/** What this session uses. Enough for the panel to show and change it, with nothing secret in it. */
export const Overview = z.strictObject({
  origin: z.string().optional(),
  sites: z.array(z.string()),
  /** The sites whose field values may be read, and the person's own words to mask. The page layer needs both. */
  readValues: z.array(z.string()).default([]),
  mask: z.array(z.string().max(300)).max(50).default([]),
  ai: Choice.extend({ options: z.array(Choice), health: Health }),
  destination: Choice.extend({
    options: z.array(Choice),
    health: Health,
    approval: z.enum(["enforced", "not-enforced", "off"]),
    /** Only for a connector: the tool that takes the issue, and what goes into its fields. */
    tracker: z
      .strictObject({
        tool: z.string(),
        fields: z.record(z.string(), FieldMapping),
        /** Where it shows an issue, when the person has said so. */
        page: z.string().optional(),
      })
      .optional(),
  }),
  voice: z.strictObject({
    language: z.string(),
    health: Health,
    installing: z.number().min(0).max(1).optional(),
    natural: NaturalVoice.optional(),
  }),
  words: z.record(Kind, z.string()),
  priority: z.record(Kind, Priority),
  labels: z.record(Kind, z.array(z.string())),
  disk: z.strictObject({ usedBytes: z.number(), capBytes: z.number() }),
  settingsFile: z.string(),
});
export type Overview = z.infer<typeof Overview>;

export const State = z.strictObject({
  type: z.literal("state"),
  version: z.literal(1),
  state: StateName,
  steps: z.number().int().min(0),
  drafting: z.number().int().min(0),
  waiting: z.number().int().min(0),
  overview: Overview,
});

export const Reply = z.strictObject({
  type: z.literal("reply"),
  from: z.enum(["you", "exploroo"]),
  id: z.string(),
  remarkId: z.string().optional(),
  text: z.string().max(8000),
  /** False while words are still arriving. A later message with the same id replaces the text. */
  final: z.boolean(),
  aloud: z.boolean().default(false),
  /** The person's own words came from the keyboard, not from speech. */
  typed: z.boolean().optional(),
  /** The remark was thrown away: take this reply off the panel. */
  gone: z.boolean().optional(),
  /** A problem reply can offer to try the remark again. */
  problem: z.boolean().default(false),
  /** Present when something was changed at once and can be taken back. */
  undo: z.strictObject({ changeId: z.string(), what: z.string() }).optional(),
});

export const DraftMessage = z.strictObject({ type: z.literal("draft"), draft: Draft });

const ask = <K extends string, S extends z.ZodRawShape>(kind: K, shape: S) =>
  z.strictObject({
    type: z.literal("ask"),
    id: z.string(),
    kind: z.literal(kind),
    title: z.string().max(300),
    why: z.string().max(1000).default(""),
    open: z.boolean(),
    ...shape,
  });

export const Ask = z.discriminatedUnion("kind", [
  ask("question", { remarkId: z.string() }),
  ask("change", {
    changes: z.array(SettingChange.extend({ before: z.unknown() })),
    /** Exploroo found it out itself after the person's press. Never set on what the AI proposed. */
    isFound: z.literal(true).optional(),
  }),
  ask("plugin", {
    code: z.string().max(200_000),
    receives: z.array(z.string()),
    tools: z.array(z.string()),
    runs: PluginMoments.default({}),
    warning: z.string(),
  }),
]);

/** The hub asks the surface for something only the surface can see. Answered with `evidence` and the same id. */
export const Need = z.discriminatedUnion("kind", [
  z.strictObject({
    type: z.literal("need"),
    id: z.string(),
    kind: z.literal("picture"),
    remarkId: z.string().optional(),
    markNumber: z.number().int().optional(),
    /** The longest side of the copy for an AI. The picture itself comes as taken. */
    longSide: z.number().int().min(100).max(2000),
  }),
  z.strictObject({ type: z.literal("need"), id: z.string(), kind: z.literal("outline") }),
  z.strictObject({
    type: z.literal("need"),
    id: z.string(),
    kind: z.literal("element"),
    remarkId: z.string(),
    markNumber: z.number().int(),
  }),
]);

/**
 * One sentence to say aloud, after those before it. Only with a voice that lives on the device: with `soundId` the hub
 * makes the sound and sends it, and without it, or when that fails, the browser speaks.
 */
export const Say = z.strictObject({
  type: z.literal("say"),
  text: z.string().max(2000),
  language: z.string(),
  voice: z.string().optional(),
  soundId: z.string().max(100).optional(),
});

/** A piece of the sound of one sentence, in order: 24 kHz mono signed 16-bit samples, little endian, as base64. */
export const Sound = z.strictObject({
  type: z.literal("sound"),
  id: z.string().max(100),
  samples: z.string().max(200_000),
  /** `failed`: no more comes. Without any piece before it, the browser says the sentence. */
  end: z.enum(["done", "failed"]).optional(),
});

/** A piece of a picture that the person asked to see, in order. */
export const PicturePart = z.strictObject({
  type: z.literal("picture"),
  pictureId: z.string().max(100),
  format: z.enum(["image/png", "image/jpeg"]),
  /** Counts the pieces from 0, so that nobody starts in the middle. */
  index: z.number().int().min(0),
  /** Base64. */
  data: z.string().max(500_000),
  isLast: z.boolean(),
  /** Why there is no picture. Nothing else comes then. */
  missing: z.string().max(400).optional(),
});

/** Silence now, and forget what is still to be said. */
export const Hush = z.strictObject({ type: z.literal("hush") });

/** A pause while listening: end this remark now, and go on listening under a new one. */
export const Cut = z.strictObject({ type: z.literal("cut"), remarkId: z.string() });

/**
 * The person has spoken an order. `saidId` is the reply with their words: the order is about what the panel showed when
 * those words began. The panel answers an approval with a decision of its own, so nothing is approved without one.
 */
export const Order = z.strictObject({
  type: z.literal("order"),
  order: z.enum(["approve", "approve-all", "dismiss", "next", "previous"]),
  saidId: z.string(),
});

export const FromHub = z.union([
  State,
  Reply,
  DraftMessage,
  Ask,
  Need,
  Say,
  Sound,
  Hush,
  Cut,
  Order,
  Trackers,
  PicturePart,
]);
export type FromHub = z.infer<typeof FromHub>;
export type StateMessage = z.infer<typeof State>;
export type ReplyMessage = z.infer<typeof Reply>;
export type AskMessage = z.infer<typeof Ask>;
export type NeedMessage = z.infer<typeof Need>;
export type OrderMessage = z.infer<typeof Order>;
export type PictureMessage = z.infer<typeof PicturePart>;
