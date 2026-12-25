/** Decides which paths a delivery to a file may write. */
import type { DestinationSettings } from "@exploroo/protocol";

/** Pictures lie in this folder beside the Markdown file that links them. */
export const PICTURE_FOLDER = "exploroo-pictures";

const forward = (path: string) => path.replaceAll("\\", "/");

function isPlainRemainder(remainder: string): boolean {
  return remainder.split("/").every((part) => /^[^:\p{Cc}]+$/u.test(part) && part !== "." && part !== "..");
}

function isInside(folder: string, path: string): boolean {
  const start = folder === "" || folder.endsWith("/") ? folder : `${folder}/`;
  return path.startsWith(start) && isPlainRemainder(path.slice(start.length));
}

/** True for the destination's own file, its pictures, or anything inside the report folder. */
export function belongsTo(destination: DestinationSettings, path: string): boolean {
  if (destination.kind === "connector" || destination.kind === "plugin") return false;
  const wanted = forward(path);
  if (destination.kind === "report")
    return destination.folder !== "" && isInside(forward(destination.folder), wanted);
  const file = forward(destination.path);
  const folder = file.slice(0, file.lastIndexOf("/") + 1);
  return wanted === file || isInside(`${folder}${PICTURE_FOLDER}`, wanted);
}
