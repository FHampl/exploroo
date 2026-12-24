/** A drafted issue, from the first words to the link in the tracker. */
import { z } from "zod";
import { Place, Step, Trouble } from "./journey.js";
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
  problem: z.string().max(1000).optional(),
});
export type Draft = z.infer<typeof Draft>;
