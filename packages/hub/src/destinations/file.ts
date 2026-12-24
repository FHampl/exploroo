/** Adds one rendered issue to the end of a file, with its pictures beside it. */
import { dirname } from "node:path";
import type { CallOutcome } from "@exploroo/core";
import { appendTo, fileSize, makeFolder, remove, toProblem } from "../platform/index.js";
import { type PlacedPicture, placeFor, placePictures } from "./place.js";

export interface FileDelivery {
  /** From the settings. */
  path: string;
  /** What a relative path starts from: the project folder. */
  folder: string;
  /** Rendered by the core. */
  text: string;
  pictures?: readonly PlacedPicture[];
}

/** The pictures go first, so the text never points at a picture that is not there. */
export async function deliverToFile(delivery: FileDelivery): Promise<CallOutcome> {
  const written: string[] = [];
  let file = "";
  let before = 0;
  try {
    file = await placeFor(delivery.path, delivery.folder);
    await makeFolder(dirname(file));
    before = await fileSize(file);
    await placePictures(file, delivery.pictures ?? [], written);
    const gap = before > 0 ? "\n" : "";
    await appendTo(file, `${gap}${delivery.text.trimEnd()}\n`, { private: false });
    return { status: "done", link: file, says: `Added to ${delivery.path}` };
  } catch (error) {
    const { problem } = toProblem(error, `Writing to ${delivery.path}`);
    if (file && (await fileSize(file).catch(() => before)) !== before) {
      return { status: "unknown", problem: `${problem} Part of the issue may be in the file.` };
    }
    for (const path of written) await remove(path).catch(() => {});
    return { status: "refused", problem };
  }
}
