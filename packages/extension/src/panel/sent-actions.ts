/** What the person can do with an issue that was logged: read it, change it where it is, and bring its pictures there. */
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
    store.uploadingId.value = undefined;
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

/** The first time, the hub looks up how the tracker takes pictures and asks the person. */
export function sendPictures(store: Store, { id }: Draft): void {
  batch(() => {
    if (decide(store, { action: "send-pictures", draftId: id }, [id], LOOK_MS)) store.uploadingId.value = id;
  });
}

/** Never a card that the AI proposed. The card is open that asks if Exploroo may use what it found for this tracker. */
export const askAbout = (store: Store, { destination }: Draft, about: "changes" | "pictures") =>
  store.model.value.asks.find(
    (ask) =>
      ask.kind === "change" &&
      ask.isFound === true &&
      ask.changes.some(
        ({ path }) => JSON.stringify(path) === JSON.stringify(["destinations", destination.id, about]),
      ),
  );
