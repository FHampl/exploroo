/** Any plain JSON value, under a name of its own so that other packages can speak of it. */
import { z } from "zod";

export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
export const Json: z.ZodType<Json> = z.json();
