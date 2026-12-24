/** The two journals of what is not delivered yet: drafts, and remarks that are not drafted. */
import { dirname, join } from "node:path";
import { type Journal, type JournalEntry, KeptRemark, type RemarkJournal } from "@exploroo/core";
import { Draft } from "@exploroo/protocol";
import { z } from "zod";
import { openJournal } from "../storage/index.js";

const Entry = z.strictObject({ draft: Draft, attempts: z.number().int().min(0) });

export interface Pending {
  drafts: Journal;
  remarks: RemarkJournal;
  /** Entries of an earlier run that could not be read. A copy of the file lies beside it. */
  damaged: number;
  isDelivering(): boolean;
}

export async function openPending(draftsFile: string): Promise<Pending> {
  const [drafts, remarks] = await Promise.all([
    openJournal<JournalEntry>(draftsFile, Entry),
    openJournal<KeptRemark>(join(dirname(draftsFile), "remarks.jsonl"), KeptRemark),
  ]);
  return {
    drafts: {
      put: (entry) => drafts.put(entry.draft.id, entry),
      all: async () => drafts.all(),
      remove: (id) => drafts.remove(id),
    },
    remarks: {
      put: (remark) => remarks.put(remark.id, remark),
      all: async () => remarks.all(),
      remove: (id) => remarks.remove(id),
    },
    damaged: drafts.damaged + remarks.damaged,
    isDelivering: () => drafts.all().some(({ draft }) => draft.status === "sending"),
  };
}
