/** Adding a tracker by picking a connector that the AI already has: what can be picked, and what was read from it. */
import { z } from "zod";
import { Json } from "./json.js";
import { FieldMapping } from "./settings.js";

/** A connector by its name in the AI. `folder` is there when it was added for one folder only. */
export const ConnectorSource = z.strictObject({
  name: z.string().min(1).max(200),
  folder: z.string().max(1000).optional(),
});
export type ConnectorSource = z.infer<typeof ConnectorSource>;

/** `signedOut` when the AI itself says that it cannot use the connector now. */
export const FoundConnector = ConnectorSource.extend({ signedOut: z.boolean().default(false) });
export type FoundConnector = z.infer<typeof FoundConnector>;

const Name = z.string().min(1).max(200);

/** Something the tracker wants for every issue and nobody could say yet. The person says it once. */
export const TrackerAsk = z.strictObject({
  /** The field of the tool, or the one inside `group`, which takes the fields that the tool does not name. */
  field: Name,
  group: Name.optional(),
  /** As its people call it. */
  name: Name,
  /** What it is and where to find it, in the words of the AI or of the tool. Shown as plain text only. */
  help: z.string().max(400).default(""),
  /** What the tracker accepts, when it says so. `value` is what goes into the call. */
  options: z
    .array(z.strictObject({ label: Name, value: Json }))
    .max(200)
    .default([]),
  /** False when the tool itself does without it. */
  required: z.boolean().default(true),
});
export type TrackerAsk = z.infer<typeof TrackerAsk>;

/** A field filled the way this person already logs issues there. */
export const Learned = z.strictObject({
  /** The field in `fields` that holds it. */
  at: Name,
  name: Name,
  /** The value in words. */
  says: z.string().max(500),
  /** Where the AI got it from, such as a note. Shown as plain text only. */
  from: z.string().max(200),
  /** The same field to choose anew, when the tracker has a list for it. Without a choice it stays as learned. */
  other: TrackerAsk.optional(),
});
export type Learned = z.infer<typeof Learned>;

/** The tool that creates an issue, and what goes into its fields. Nothing is saved until the person says so. */
export const TrackerProposal = z.strictObject({
  from: ConnectorSource,
  tool: z.string().min(1).max(200),
  fields: z.record(z.string().max(200), FieldMapping),
  /** What no issue can fill, such as a project. */
  asks: z.array(TrackerAsk).max(40).default([]),
  learned: z.array(Learned).max(40).default([]),
});
export type TrackerProposal = z.infer<typeof TrackerProposal>;

/** Each one takes the place of the one before. */
export const Trackers = z.strictObject({
  type: z.literal("trackers"),
  /** What the hub does right now. While it is `learning`, there is a proposal already. */
  busy: z.enum(["finding", "reading", "learning"]).optional(),
  /** Not there before the first look has ended. */
  found: z.array(FoundConnector).max(200).optional(),
  /** The one that was picked. */
  picked: ConnectorSource.optional(),
  proposal: TrackerProposal.optional(),
  problem: z.string().max(1000).optional(),
});
export type TrackersMessage = z.infer<typeof Trackers>;
