/** Where a file destination may write: inside the project folder, or at a full path the person set. */
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join } from "node:path";
import type { Picture, PictureFile } from "@exploroo/core";
import {
  isPlainName,
  makeFolder,
  pathInside,
  Refusal,
  readLimited,
  realPlace,
  writeNew,
} from "../platform/index.js";

const MAX_PICTURE = 50_000_000;

/** A picture and where the rendered text looks for it. */
export interface PlacedPicture {
  /** Seen from the file with the text, such as `pictures/p1.png`. The core's `picturePath` gives it. */
  path: string;
  picture: Picture;
}

/**
 * A relative path stays inside `folder`, links included. A full path, or one that starts with `~/`, can only come from
 * the person's own settings, because the core lets a project's settings narrow and never widen.
 */
export async function placeFor(path: string, folder: string): Promise<string> {
  const full = path.startsWith("~/") ? join(homedir(), path.slice(2)) : path;
  if (!isAbsolute(full)) return pathInside(folder, path);
  if (!isPlainName(basename(full)))
    throw new Refusal("The file name is not valid.", "Use a name such as issues.md.");
  return join(await realPlace(dirname(full)), basename(full));
}

/** Puts the pictures beside the file. Adds each new one to `placed`. One that is there already is never replaced. */
export async function placePictures(
  file: string,
  pictures: readonly PlacedPicture[],
  placed: string[],
): Promise<void> {
  for (const { path, picture } of pictures) {
    const place = await pathInside(dirname(file), path);
    const bytes = Buffer.from(picture.data, "base64");
    // Left by an attempt that was cut off.
    if ((await readLimited(place, MAX_PICTURE))?.equals(bytes)) continue;
    await makeFolder(dirname(place));
    await writeNew(place, bytes, { private: false });
    placed.push(place);
  }
}

/** A picture that lies beside a file, where `placePictures` put it. */
export async function placedPicture(file: string, path: string): Promise<PictureFile | undefined> {
  const bytes = await readLimited(await pathInside(dirname(file), path), MAX_PICTURE);
  const format = path.endsWith(".png") ? "image/png" : "image/jpeg";
  return bytes && { format, data: bytes.toString("base64") };
}
