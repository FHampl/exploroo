/** A picture the person asked to see, found where it lies now and sent to the panel in pieces (CTX-3.e). */
import type { Draft, PictureInfo } from "@exploroo/protocol";
import { picturePath } from "../delivery/values.js";
import type { PictureFile } from "../ports.js";
import type { Shared } from "./shared.js";
import { SAYS } from "./words.js";

const READ_WITHIN_MS = 5000;
/** The browser takes at most 1 MB from the hub at once. */
const PIECE = 500_000;

/** While the draft waits, the evidence store has it. Later only a copy that was left for the person, or placed. */
function find({ ports }: Shared, draft: Draft, info: PictureInfo, at: number) {
  if (draft.status !== "logged") return () => ports.evidence.read(info.id);
  const { picturesIn, link } = draft;
  if (picturesIn) return () => ports.leftPictures.read(picturesIn, at);
  if (!link || /^https?:/i.test(link)) return undefined;
  return () => ports.placedPicture(link, picturePath(info));
}

export async function showPicture(
  shared: Shared,
  draft: Draft | undefined,
  pictureId: string,
): Promise<void> {
  const at = draft?.pictures.findIndex(({ id }) => id === pictureId) ?? -1;
  const info = draft?.pictures[at];
  const read = draft && info && find(shared, draft, info, at);
  const picture: PictureFile | undefined = read
    ? await shared.guard.within("evidence.read", READ_WITHIN_MS, read, undefined)
    : undefined;
  const head = { type: "picture", pictureId, format: picture?.format ?? "image/png" } as const;
  if (!picture) return shared.send({ ...head, index: 0, data: "", isLast: true, missing: SAYS.picture.gone });
  const pieces = Math.ceil(picture.data.length / PIECE);
  for (let index = 0; index < pieces; index++) {
    const data = picture.data.slice(index * PIECE, (index + 1) * PIECE);
    shared.send({ ...head, index, data, isLast: index === pieces - 1 });
  }
}
