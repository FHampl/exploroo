/** Adding a tracker by picking a connector that the AI already has: what can be picked, and what was read from it. */
import { z } from "zod";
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

/** The tool that creates an issue, and what goes into its fields. Nothing is saved until the person says so. */
export const TrackerProposal = z.strictObject({
  from: ConnectorSource,
  tool: z.string().min(1).max(200),
  fields: z.record(z.string().max(200), FieldMapping),
  /** Fields the tool insists on and no issue can fill, such as a project. The person types them once. */
  missing: z.array(z.string().max(200)).max(40),
  /** What each of them is and where to find it, in the words of the AI or of the tool. Shown as plain text only. */
  help: z.record(z.string().max(200), z.string().max(400)).default({}),
});
export type TrackerProposal = z.infer<typeof TrackerProposal>;

/** Each one takes the place of the one before. */
export const Trackers = z.strictObject({
  type: z.literal("trackers"),
  /** What the hub does right now. */
  busy: z.enum(["finding", "reading"]).optional(),
  /** Not there before the first look has ended. */
  found: z.array(FoundConnector).max(200).optional(),
  /** The one that was picked. */
  picked: ConnectorSource.optional(),
  proposal: TrackerProposal.optional(),
  problem: z.string().max(1000).optional(),
});
export type TrackersMessage = z.infer<typeof Trackers>;
