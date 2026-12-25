/** An unfinished remark as it lies in the journal, so a crash or a closed browser loses none (SPD-3.c). */
import { PictureInfo, Place, Step, Trouble, View, Words } from "@exploroo/protocol";
import { z } from "zod";

const SaidRemark = z.strictObject({
  id: z.string(),
  mode: z.enum(["voice", "text"]),
  place: Place,
  view: View,
  about: z.strictObject({ kind: z.enum(["ask", "draft"]), id: z.string() }).exactOptional(),
  startedAt: z.number(),
  words: Words,
  handsFree: z.literal(true).exactOptional(),
});

/** What the person said in one go. An answer to a question joins the remark it belongs to. */
const Said = z.strictObject({
  /** The id the surface gave these words. Pictures and elements are asked for under it. */
  surfaceId: z.string(),
  /** How far its mark numbers were moved, so that they follow the marks said before. */
  offset: z.number().int().min(0),
  remark: SaidRemark,
});
export type Said = z.infer<typeof Said>;

export const KeptRemark = z.strictObject({
  id: z.string(),
  said: z.array(Said).min(1).max(20),
  /** The waiting draft it corrects. */
  corrects: z.string().exactOptional(),
  /** The question its newest words answer. */
  question: z.string().exactOptional(),
  path: z.array(Step).max(200),
  trouble: z.array(Trouble).max(50),
  troubleTotal: z.number().int().min(0),
  pictures: z.array(PictureInfo).max(10),
});
export type KeptRemark = z.infer<typeof KeptRemark>;
