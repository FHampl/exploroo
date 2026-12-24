/** The path through the app: where you were, what you did, what went wrong. */
import { z } from "zod";

export const Place = z.strictObject({
  /** The allowed site, or the app's identity on a desktop surface. */
  origin: z.string().max(300),
  /** Without query values and fragment. */
  address: z.string().max(1000),
  title: z.string().max(300),
});
export type Place = z.infer<typeof Place>;

export const View = z.strictObject({ width: z.number(), height: z.number(), scale: z.number().positive() });
export type View = z.infer<typeof View>;

export const Step = z.strictObject({
  at: z.number(),
  kind: z.enum(["open", "navigate", "click", "change", "submit"]),
  place: Place,
  target: z.strictObject({ role: z.string().max(100), name: z.string().max(300) }).optional(),
});
export type Step = z.infer<typeof Step>;

export const Trouble = z.strictObject({
  at: z.number(),
  kind: z.enum(["console", "uncaught", "request"]),
  message: z.string().max(2000),
  address: z.string().max(1000).optional(),
  status: z.number().int().optional(),
  method: z.string().max(10).optional(),
});
export type Trouble = z.infer<typeof Trouble>;
