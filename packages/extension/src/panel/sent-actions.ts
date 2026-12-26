/** What the person can do with an issue that was logged: read it, and change it where it is. */
import type { Draft, DraftText } from "@exploroo/protocol";
import { batch } from "@preact/signals";
import { decide, LOOK_MS } from "./actions.js";
import type { Store } from "./store.js";

/** A second press closes it again. */
export function readSent(store: Store, id: string): void {
  batch(() => {
    const isOpen = store.openedId.value === id;
    store.openedId.value = isOpen ? undefined : id;
    store.changingId.value = undefined;
  });
}

/** The text opens at once, or as soon as the person has allowed how this tracker changes an issue. */
export function editSent(store: Store, { id, changing }: Draft): void {
  batch(() => {
    if (changing?.can === "ask" && !decide(store, { action: "learn-changes", draftId: id }, [id], LOOK_MS))
      return;
    store.openedId.value = id;
    store.changingId.value = id;
  });
}

export function saveSent(store: Store, { id, text: before, change }: Draft, text: DraftText): void {
  batch(() => {
    // With an earlier change still open, the old text is news too: it takes that change back.
    const isSame = (!change || change.status === "done") && JSON.stringify(before) === JSON.stringify(text);
    if (isSame || decide(store, { action: "change-issue", draftId: id, text }, [id]))
      store.changingId.value = undefined;
  });
}

export function sendChange(store: Store, { id, change }: Draft): void {
  if (change?.fingerprint)
    decide(store, { action: "send-change", draftId: id, fingerprint: change.fingerprint }, [id]);
}

export const dropChange = (store: Store, { id }: Draft) =>
  void decide(store, { action: "drop-change", draftId: id }, [id]);
