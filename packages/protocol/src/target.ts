/** What a person can point at: a page element, a control of a desktop app, or a drawn region. */
import { z } from "zod";

export const Box = z.strictObject({
  x: z.number(),
  y: z.number(),
  width: z.number().min(0),
  height: z.number().min(0),
});
export type Box = z.infer<typeof Box>;

const short = z.string().max(300);

export const Target = z.strictObject({
  kind: z.enum(["element", "accessibility", "region"]),
  role: short,
  name: short,
  /** Where it is, in view coordinates at the moment of pointing. */
  box: Box,
  selector: short.optional(),
  state: z.array(short).max(12).default([]),
  /** What stands around it, so "the total" can be told from another total. */
  around: z
    .strictObject({ heading: short, landmark: short, label: short, neighbours: z.array(short).max(6) })
    .partial()
    .optional(),
  testId: short.optional(),
  /** Only sent when the AI asks for more. */
  attributes: z.record(z.string(), short).optional(),
  styles: z.record(z.string(), short).optional(),
});
export type Target = z.infer<typeof Target>;

export const Mark = z.strictObject({
  number: z.number().int().min(1).max(20),
  target: Target,
  /** Milliseconds since the remark began. Places the mark beside the word spoken then. */
  at: z.number().min(0),
  how: z.enum(["picked", "drawn", "rested"]),
});
export type Mark = z.infer<typeof Mark>;
