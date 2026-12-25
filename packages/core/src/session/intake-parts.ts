/** What taking remarks needs from the rest of the engine. */
import type { Remark } from "../context/remark-recorder.js";
import type { KnownRemark } from "./known-remark.js";
import type { Phase } from "./live-remark.js";
import type { Finished } from "./remarks.js";
import type { Voice } from "./speak.js";
import type { Order } from "./spoken-order.js";

export interface IntakeParts {
  voice: Voice;
  /** Why a remark may not begin here and now, in words for the person. */
  refusal(begin: Phase<"begin">): string | undefined;
  rootOf(begin: Phase<"begin">): string;
  /**
   * `endedAt` is the surface's time, like the times of steps and errors. `lost` says what the speech engine
   * did not write down. Gives the remark the words joined.
   */
  finished(remark: Remark, root: string, endedAt: number, lost?: "all" | "end"): Finished;
  /** A remark the hub holds already under this id, from this run or from the one before. */
  known(id: string): KnownRemark | undefined;
  /** The person told the panel to do something. It is no remark for the AI (TLK-8.a). */
  ordered(order: Order, remarkId: string): void;
  /** The remark whose question is open now, if one is. */
  asked(): string | undefined;
}
