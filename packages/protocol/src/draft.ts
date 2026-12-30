/** A drafted issue, from the first words to the link in the tracker. */
import { z } from "zod";
import { Place, Step, Trouble } from "./journey.js";
import { Json } from "./json.js";
import { Mark } from "./target.js";

export const Kind = z.enum(["bug", "improvement", "question"]);
export type Kind = z.infer<typeof Kind>;

export const Priority = z.enum(["low", "normal", "high", "urgent"]);
export type Priority = z.infer<typeof Priority>;

/** The part a person can edit, and the part an approval is bound to. */
export const DraftText = z.strictObject({
  kind: Kind,
  title: z.string().trim().min(3).max(200),
  happened: z.string().trim().min(1).max(4000),
  expected: z.string().trim().max(4000).default(""),
  steps: z.array(z.string().max(500)).max(30).default([]),
  priority: Priority.default("normal"),
  labels: z.array(z.string().max(60)).max(10).default([]),
});
export type DraftText = z.infer<typeof DraftText>;

/** Your own words, never changed by anyone. `[1]` in the text stands for mark 1. */
export const Words = z.strictObject({
  text: z.string().max(8000),
  spoken: z.boolean(),
  marks: z.array(Mark).max(20),
});
export type Words = z.infer<typeof Words>;

export const PictureInfo = z.strictObject({
  id: z.string(),
  format: z.enum(["image/png", "image/jpeg"]),
  width: z.number(),
  height: z.number(),
  /** A small JPEG as a data address, for the card in the panel. */
  thumbnail: z.string().startsWith("data:image/jpeg;base64,").max(60_000).optional(),
});
export type PictureInfo = z.infer<typeof PictureInfo>;

export const DraftStatus = z.enum(["waiting", "sending", "logged", "failed", "unknown", "dismissed"]);
export type DraftStatus = z.infer<typeof DraftStatus>;

/** One field that a tracker insists on, read from its refusal. Every word in it is data from the tracker. */
export const Want = z.strictObject({
  /** As the tracker calls it in a call. */
  field: z.string().min(1).max(200),
  /** As its people call it. */
  name: z.string().min(1).max(200),
  reason: z.string().max(500).default(""),
  /** What it accepts, when it says so. `value` is what goes into the call. */
  options: z
    .array(z.strictObject({ label: z.string().max(200), value: Json }))
    .max(200)
    .default([]),
  takes: z.enum(["text", "number", "list"]).default("text"),
  /** False for a field that an issue fills already, such as the title. */
  canFill: z.boolean(),
  /** What the person chose for it since. */
  now: z.string().max(500).optional(),
});
export type Want = z.infer<typeof Want>;

/** What a tracker answered when it did not take the issue. */
export const Refusal = z.strictObject({
  wants: z.array(Want).max(20),
  /** Its own words, for whoever looks after the tracker. */
  answer: z.string().max(4000),
});
export type Refusal = z.infer<typeof Refusal>;

/** Can a logged issue be changed from here? `ask` while nobody has looked how its tracker does that. */
export const Changing = z.strictObject({
  can: z.enum(["yes", "ask", "no"]),
  /** Why not, for the person. */
  why: z.string().max(500).optional(),
});
export type Changing = z.infer<typeof Changing>;

/** The latest change of an issue that was logged before. The issue itself stays logged, whatever comes of it. */
export const IssueChange = z.strictObject({
  /** `waiting` for a look at the exact call, only for the first change in a tracker. */
  status: z.enum(["waiting", "sending", "done", "failed", "unknown"]),
  /** What the person wants it to say. */
  text: DraftText,
  /** The exact call or file text. */
  preview: z.string().max(20_000).optional(),
  /** Names the exact call, for the person's yes to it. */
  fingerprint: z.string().optional(),
  /** Parts that the tracker has no field for, so they stay as they were. */
  stays: z.array(DraftText.keyof()).default([]),
  problem: z.string().max(1000).optional(),
});
export type IssueChange = z.infer<typeof IssueChange>;

/** The pictures of a logged issue on their way to its tracker. The issue stays logged, whatever comes of it. */
export const PictureUpload = z.strictObject({
  /** `asked` while a card asks if they may be uploaded there. `cannot` when the tracker has no way to take them. */
  status: z.enum(["asked", "sending", "done", "failed", "cannot"]),
  problem: z.string().max(1000).optional(),
});
export type PictureUpload = z.infer<typeof PictureUpload>;

export const Draft = z.strictObject({
  id: z.string(),
  remarkIds: z.array(z.string()).min(1),
  text: DraftText,
  /** Fingerprint of text, evidence and destination. An approval names it, so a changed draft needs a new one. */
  fingerprint: z.string(),
  words: z.array(Words).min(1),
  place: Place,
  path: z.array(Step).max(200),
  trouble: z.array(Trouble).max(50),
  pictures: z.array(PictureInfo).max(10),
  destination: z.strictObject({ id: z.string(), label: z.string() }),
  /** What the destination cannot take, in words the panel shows before you approve. */
  staysBehind: z.array(z.string()).default([]),
  /** The exact call or file text, shown on request and always for the first issue to a destination. */
  preview: z.string().max(20_000).optional(),
  /** Set for the first issue to a destination. The panel then opens the preview before the approval. */
  firstHere: z.boolean().optional(),
  status: DraftStatus,
  link: z.string().max(2000).optional(),
  /** The folder with the pictures of a logged issue whose destination takes none, for the person to upload. */
  picturesIn: z.string().max(2000).optional(),
  upload: PictureUpload.optional(),
  problem: z.string().max(1000).optional(),
  refusal: Refusal.optional(),
  /** Made by the person's press to see if a tracker takes issues. */
  isTest: z.boolean().optional(),
  /** Only for a logged one. */
  changing: Changing.optional(),
  change: IssueChange.optional(),
});
export type Draft = z.infer<typeof Draft>;
