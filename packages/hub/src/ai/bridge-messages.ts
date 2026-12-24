/** What the hub and its tool bridge say to each other over the local socket. */
import { z } from "zod";

/** The first message to the bridge. */
export const Offer = z.object({
  tools: z.array(
    z.object({
      name: z.string(),
      description: z.string(),
      inputSchema: z.looseObject({ type: z.literal("object") }),
    }),
  ),
});

export type Offer = z.infer<typeof Offer>;

export const Call = z.strictObject({ id: z.number().int(), name: z.string().max(100), input: z.unknown() });

export const Answer = z.object({
  id: z.number().int(),
  ok: z.boolean(),
  text: z.string(),
  picture: z.object({ format: z.string(), data: z.string() }).optional(),
});
export type Answer = z.infer<typeof Answer>;
