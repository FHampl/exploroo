/** Errors that reach the hub after the remark they came before still join it, until the AI has been given that remark. */
import { joinTrouble } from "./draft-parts.js";
import type { Journey } from "./journey.js";
import type { Thread, Threads } from "./threads.js";

/** Oldest remark first, so an error goes to the first remark that ended after it. `noted` writes the remark down again. */
export function joinLateTrouble(threads: Threads, journey: Journey, noted: (thread: Thread) => void): void {
  for (const thread of threads.open) {
    const isUnread = thread.stage === "queued" && thread.knownBy === undefined;
    if (!isUnread || thread.endedAt === undefined) continue;
    const seen = journey.seenUntil(thread.endedAt);
    if (seen.troubleTotal === 0) continue;
    thread.trouble = joinTrouble(thread.trouble, seen.trouble);
    thread.troubleTotal += seen.troubleTotal;
    noted(thread);
  }
}
