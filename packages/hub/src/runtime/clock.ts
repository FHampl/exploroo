/** The time and fresh ids. */
import { randomUUID } from "node:crypto";
import type { Clock } from "@exploroo/core";

export const systemClock: Clock = { now: Date.now, id: (prefix) => `${prefix}-${randomUUID()}` };
