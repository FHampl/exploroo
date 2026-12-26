/** Adds one rendered issue to the end of a file, with its pictures beside it. */
import { dirname } from "node:path";
import type { CallOutcome } from "@exploroo/core";
import {
  appendTo,
  fileSize,
  makeFolder,
  readLimited,
  remove,
  toProblem,
  writeWhole,
} from "../platform/index.js";
import { type PlacedPicture, placeFor, placePictures } from "./place.js";

export interface FileDelivery {
  /** From the settings. */
  path: string;
  /** What a relative path starts from: the project folder. */
  folder: string;
  /** Rendered by the core. */
  text: string;
  pictures?: readonly PlacedPicture[];
  /** What stands in the file now, and gives its place to `text`. */
  replaces?: string;
}

const MAX_FILE = 50_000_000;

/** Only where the old text stands once, as it was written. Anything else is somebody's own work by now. */
async function replaceIn(file: string, was: string, text: string): Promise<CallOutcome> {
  const [before, after, ...more] = ((await readLimited(file, MAX_FILE))?.toString("utf8") ?? "").split(
    was.trimEnd(),
  );
  if (before === undefined || after === undefined || more.length > 0) {
    const problem =
      "This issue was changed in the file or is no longer there, so nothing was written. Open the file and change it there.";
    return { status: "refused", problem };
  }
  await writeWhole(file, `${before}${text.trimEnd()}${after}`, { private: false });
  return { status: "done", link: file, says: "Changed in the file" };
}

/** The pictures go first, so the text never points at a picture that is not there. */
export async function deliverToFile(delivery: FileDelivery): Promise<CallOutcome> {
  const written: string[] = [];
  let file = "";
  let before = 0;
  try {
    file = await placeFor(delivery.path, delivery.folder);
    before = await fileSize(file);
    if (delivery.replaces !== undefined) return await replaceIn(file, delivery.replaces, delivery.text);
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
