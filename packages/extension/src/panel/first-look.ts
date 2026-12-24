/** Which drafts may be approved from the list: never the first to a destination until its exact text was on screen. */
import type { Draft } from "@exploroo/protocol";
import { canApprove } from "./reading.js";
import type { Store } from "./store.js";

export const isReady = (store: Store, draft: Draft) => canApprove(draft) && !store.busy.value.has(draft.id);

/** Tied to the fingerprint, because a changed draft sends another text. */
export function markSeen(store: Store, draft: Draft): void {
  if (store.seenPrints.peek().has(draft.fingerprint)) return;
  store.seenPrints.value = new Set([...store.seenPrints.peek(), draft.fingerprint]);
}

export const needsLook = (store: Store, draft: Draft) =>
  draft.firstHere === true && !store.seenPrints.value.has(draft.fingerprint);

export const canApproveUnopened = (store: Store, draft: Draft) =>
  isReady(store, draft) && !needsLook(store, draft);
