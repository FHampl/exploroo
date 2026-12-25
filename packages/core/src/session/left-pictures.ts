/** Pictures that a tracker does not take: once its issue is logged, they lie in a folder for the person to upload. */
import type { Draft } from "@exploroo/protocol";
import { entry } from "../policy/same-json.js";
import type { Picture, Result } from "../ports.js";
import type { Shared } from "./shared.js";
import { SAYS } from "./words.js";

const READ_WITHIN_MS = 5000;
const LEAVE_WITHIN_MS = 10_000;

/** Those that can still be read, each with what the draft says about it. */
export async function picturesOf({ guard, ports }: Shared, draft: Draft) {
  const found: { info: Draft["pictures"][number]; picture: Picture }[] = [];
  for (const info of draft.pictures) {
    const read = () => ports.evidence.read(info.id);
    const picture = await guard.within("evidence.read", READ_WITHIN_MS, read, undefined);
    if (picture) found.push({ info, picture });
  }
  return found;
}

/** Gives the folder. Nothing when the destination got the pictures itself, or there are none. */
export async function leavePictures(shared: Shared, draft: Draft): Promise<Pick<Draft, "picturesIn">> {
  const { guard, ports, talk, settings } = shared;
  if (entry(settings().destinations, draft.destination.id)?.kind !== "connector") return {};
  const pictures = (await picturesOf(shared, draft)).map(({ picture }) => picture);
  if (pictures.length === 0) return {};
  const late: Result<string> = { ok: false, problem: SAYS.picture.late };
  const leave = () => ports.leftPictures.leave(draft.text.title, pictures);
  const left = await guard.within("pictures.leave", LEAVE_WITHIN_MS, leave, late);
  if (left.ok) return { picturesIn: left.value };
  talk.exploroo({ id: ports.clock.id("reply"), text: SAYS.picture.notLeft(left.problem) });
  return {};
}
