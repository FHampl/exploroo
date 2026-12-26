/** The one picture that is looked at: asked from the hub, put together from its pieces, and let go when closed. */
import type { Draft, FromHub, PictureMessage } from "@exploroo/protocol";
import type { Signal } from "@preact/signals";

export interface Viewed {
  draftId: string;
  pictureId: string;
  pieces: readonly string[];
  /** The address of the whole picture in this panel, once every piece is here. */
  url?: string;
  /** Why there is none. */
  missing?: string;
}

export type ViewedPicture = Signal<Viewed | undefined>;

function addressOf(pieces: readonly string[], type: string): string {
  const binary = atob(pieces.join(""));
  const bytes = Uint8Array.from(binary, (one) => one.charCodeAt(0));
  return URL.createObjectURL(new Blob([bytes], { type }));
}

/** Also lets go of the memory that the one before took. */
export function lookAt(viewed: ViewedPicture, next: Viewed | undefined): void {
  const before = viewed.peek()?.url;
  if (before && before !== next?.url) URL.revokeObjectURL(before);
  viewed.value = next;
}

/** Another panel may have asked, so only the pieces of the picture open here count, from the first one on. */
function takePiece(viewed: ViewedPicture, piece: PictureMessage): void {
  const open = viewed.peek();
  if (open?.pictureId !== piece.pictureId || open.url) return;
  if (piece.missing !== undefined) {
    lookAt(viewed, { ...open, missing: piece.missing });
    return;
  }
  if (piece.index !== 0 && piece.index !== open.pieces.length) return;
  const pieces = piece.index === 0 ? [piece.data] : [...open.pieces, piece.data];
  const whole = piece.isLast ? { url: addressOf(pieces, piece.format), pieces: [] } : { pieces };
  lookAt(viewed, { ...open, ...whole });
}

/** A picture that was open on a card does not stay open in the list the draft moves to. */
export function heard(viewed: ViewedPicture, before: readonly Draft[], message: FromHub): void {
  if (message.type === "picture") takePiece(viewed, message);
  if (message.type !== "draft") return;
  const { id, status } = message.draft;
  const left = status === "logged" || status === "dismissed";
  const was = before.find((draft) => draft.id === id)?.status;
  if (left && status !== was && viewed.peek()?.draftId === id) lookAt(viewed, undefined);
}
