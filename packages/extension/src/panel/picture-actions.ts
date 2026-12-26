/** The person's press on a small picture. */
import { decide } from "./actions.js";
import { lookAt } from "./picture.js";
import type { Store } from "./store.js";

/** A second press on the same picture puts it away. One that never came is asked for again. */
export function lookAtPicture(store: Store, draftId: string, pictureId: string): void {
  const open = store.viewed.value;
  const isShown = open?.draftId === draftId && open.pictureId === pictureId;
  if (isShown && !open.missing && !store.unanswered.value.has(pictureId)) {
    lookAt(store.viewed, undefined);
    return;
  }
  if (decide(store, { action: "see-picture", draftId, pictureId }, [pictureId]))
    lookAt(store.viewed, { draftId, pictureId, pieces: [] });
}
