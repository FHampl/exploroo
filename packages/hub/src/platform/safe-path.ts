/** Joins a path from outside text to a folder, and refuses anything that would leave that folder. */
import { lstat, realpath } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { codeOf, Refusal } from "./refusal.js";

const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;
// Control characters, and what Windows gives a second meaning, a hidden stream above all.
// biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what this refuses.
const UNSAFE = /[\u0000-\u001f<>:"|?*]/;

/** One plain file or folder name that means the same on every system. */
export function isPlainName(name: string): boolean {
  return (
    name.length > 0 &&
    name.length <= 200 &&
    !UNSAFE.test(name) &&
    !/[\\/]/.test(name) &&
    !/^\.{1,2}$/.test(name) &&
    !/[. ]$/.test(name) &&
    !RESERVED.test(name)
  );
}

/** The real place of a path whose last parts may not exist yet. */
export async function realPlace(path: string): Promise<string> {
  try {
    return await realpath(path);
  } catch (error) {
    if (codeOf(error) !== "ENOENT") throw error;
    // A link that points nowhere yet would be created through, so it counts as unsafe.
    if (await isLink(path)) throw new Refusal("The path goes through a link that points nowhere.");
    const parent = dirname(path);
    return parent === path ? path : join(await realPlace(parent), basename(path));
  }
}

export async function isLink(path: string): Promise<boolean> {
  try {
    return (await lstat(path)).isSymbolicLink();
  } catch (error) {
    if (codeOf(error) === "ENOENT") return false;
    throw error;
  }
}

export function isInside(folder: string, path: string): boolean {
  const way = relative(folder, path);
  return way !== ".." && !way.startsWith(`..${sep}`) && !isAbsolute(way);
}

/** The full path of `wanted` inside `folder`, links followed. Throws when it would end up outside. */
export async function pathInside(folder: string, wanted: string): Promise<string> {
  const parts = wanted.split(/[\\/]/).filter((part) => part !== "" && part !== ".");
  if (isAbsolute(wanted) || /^[\\/]/.test(wanted) || parts.length === 0 || !parts.every(isPlainName)) {
    throw new Refusal(
      "The path is not a plain path inside the folder.",
      "Use a path such as docs/issues.md.",
    );
  }
  const base = await realPlace(resolve(folder));
  const path = await realPlace(join(base, ...parts));
  if (!isInside(base, path)) throw new Refusal("The path leads out of the folder through a link.");
  return path;
}
