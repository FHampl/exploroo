/** For files too large to hold in memory: append piece by piece, checksum, and the space left on the disk. */
import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { open, statfs } from "node:fs/promises";
import { dirname } from "node:path";
import { codeOf, Refusal } from "./refusal.js";

export interface GrowingFile {
  /** What was there already. */
  readonly size: number;
  add(part: Uint8Array): Promise<void>;
  close(): Promise<void>;
}

/** Only you can read the file. Refuses links, folders and devices. */
export async function appendBytes(path: string): Promise<GrowingFile> {
  const flags = constants.O_APPEND | constants.O_CREAT | constants.O_WRONLY | (constants.O_NOFOLLOW ?? 0);
  const file = await open(path, flags, 0o600).catch((error) => {
    if (codeOf(error) !== "ELOOP") throw error;
    throw new Refusal("The path is a link, not a plain file.");
  });
  const found = await file.stat();
  if (!found.isFile()) {
    await file.close();
    throw new Refusal("The path is not a plain file.");
  }
  return { size: found.size, add: (part) => file.appendFile(part), close: () => file.close() };
}

/** In hexadecimal. `undefined` when there is no such file. */
export async function sha256Of(path: string): Promise<string | undefined> {
  const file = await open(path).catch((error) => {
    if (codeOf(error) === "ENOENT") return undefined;
    throw error;
  });
  if (!file) return undefined;
  const hash = createHash("sha256");
  for await (const part of file.createReadStream({ highWaterMark: 1 << 20 })) hash.update(part);
  return hash.digest("hex");
}

/** Bytes you can still write there. The folder may not exist yet. `undefined` when the system does not say. */
export async function freeSpace(folder: string): Promise<number | undefined> {
  try {
    const { bavail, bsize } = await statfs(folder);
    return bavail * bsize;
  } catch (error) {
    const parent = dirname(folder);
    return codeOf(error) === "ENOENT" && parent !== folder ? freeSpace(parent) : undefined;
  }
}
