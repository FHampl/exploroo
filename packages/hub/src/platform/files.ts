/** The only door to the disk: private and atomic writes, limited reads, appends that never lose what was there. */
import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { type FileHandle, lstat, mkdir, open, readdir, rename, rm, rmdir } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import { SYSTEM } from "./paths.js";
import { codeOf, Refusal } from "./refusal.js";

const PRIVATE_FILE = 0o600;
const PRIVATE_FOLDER = 0o700;
/** For files the person keeps, such as a report. The system's own mask still applies. */
const ORDINARY_FILE = 0o666;
const BUSY = new Set(["EPERM", "EBUSY", "EACCES"]);

export interface Written {
  /** Default true: only you can read it. False for files that belong to your project. */
  private?: boolean;
}

/** Creates one of Exploroo's own folders, or closes an existing one to everyone else. */
export async function makePrivateFolder(path: string): Promise<void> {
  await mkdir(path, { recursive: true, mode: PRIVATE_FOLDER });
  // Windows has no such modes and refuses to set them. Its files inherit the rights of your profile there.
  if (SYSTEM === "windows") return;
  const folder = await open(path, constants.O_RDONLY).catch(() => undefined);
  await folder?.chmod(PRIVATE_FOLDER).finally(() => folder.close());
}

export async function makeFolder(path: string): Promise<void> {
  await mkdir(path, { recursive: true });
}

/** Another program can hold the old file open for a moment on Windows. */
async function moveOver(from: string, to: string): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await rename(from, to);
    } catch (error) {
      if (attempt === 4 || !BUSY.has(codeOf(error) ?? "")) throw error;
      await pause(40);
    }
  }
}

/** The file holds either all of the old or all of the new content, also after a crash. */
export async function writeWhole(
  path: string,
  content: string | Uint8Array,
  how: Written = {},
): Promise<void> {
  const isPrivate = how.private ?? true;
  await mkdir(dirname(path), { recursive: true, ...(isPrivate ? { mode: PRIVATE_FOLDER } : {}) });
  const draft = join(dirname(path), `.${basename(path)}.${randomUUID()}.tmp`);
  try {
    await writeNew(draft, content, how);
    await moveOver(draft, path);
  } catch (error) {
    await rm(draft, { force: true });
    throw error;
  }
}

/** Removes what a crash left of `writeWhole`. Only for a file that nobody else is writing now. */
export async function removeCutOff(path: string): Promise<void> {
  const start = `.${basename(path)}.`;
  const isCutOff = (name: string) =>
    name.startsWith(start) && /^[0-9a-f-]{36}\.tmp$/.test(name.slice(start.length));
  for (const { name } of await listFolder(dirname(path)))
    if (isCutOff(name)) await remove(join(dirname(path), name));
}

/** Fails when the file exists already. */
export async function writeNew(path: string, content: string | Uint8Array, how: Written = {}): Promise<void> {
  const file = await open(path, "wx", (how.private ?? true) ? PRIVATE_FILE : ORDINARY_FILE);
  await writeAndClose(file, content);
}

async function writeAndClose(file: FileHandle, content: string | Uint8Array): Promise<void> {
  try {
    await file.writeFile(content);
    await file.sync();
  } finally {
    await file.close();
  }
}

/** Adds to the end. Refuses links, folders and devices, so a repository cannot point it at another file. */
export async function appendTo(path: string, text: string, how: Written = {}): Promise<void> {
  const found = await lstat(path).catch((error) => {
    if (codeOf(error) === "ENOENT") return undefined;
    throw error;
  });
  if (found && !found.isFile()) throw new Refusal("The path is a link or a folder, not a plain file.");
  const flags = constants.O_APPEND | constants.O_CREAT | constants.O_WRONLY | (constants.O_NOFOLLOW ?? 0);
  const file = await open(path, flags, (how.private ?? true) ? PRIVATE_FILE : ORDINARY_FILE);
  await writeAndClose(file, text);
}

/** `undefined` when there is no such file. Refuses anything larger than the limit. */
export async function readLimited(path: string, maxBytes: number): Promise<Buffer | undefined> {
  // Without O_NONBLOCK, opening a named pipe would wait forever.
  const file = await open(path, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0)).catch((error) => {
    if (codeOf(error) === "ENOENT") return undefined;
    throw error;
  });
  if (!file) return undefined;
  try {
    const { size } = await file.stat().then((stat) => {
      if (!stat.isFile()) throw new Refusal(`${basename(path)} is not a plain file.`);
      return stat;
    });
    if (size > maxBytes)
      throw new Refusal(`${basename(path)} is larger than the limit of ${maxBytes} bytes.`);
    const buffer = Buffer.alloc(size);
    const { bytesRead } = await file.read(buffer, 0, size, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await file.close();
  }
}

export async function readText(path: string, maxBytes: number): Promise<string | undefined> {
  return (await readLimited(path, maxBytes))?.toString("utf8");
}

export interface Entry {
  name: string;
  folder: boolean;
}

/** Links and special files are left out. A missing folder is an empty one. */
export async function listFolder(path: string): Promise<Entry[]> {
  const entries = await readdir(path, { withFileTypes: true }).catch((error) => {
    if (codeOf(error) === "ENOENT") return [];
    throw error;
  });
  return entries
    .filter((entry) => entry.isFile() || entry.isDirectory())
    .map((entry) => ({ name: entry.name, folder: entry.isDirectory() }));
}

/** Bytes of all files below a folder. Links are not followed. */
export async function folderSize(path: string): Promise<number> {
  const sizes = await Promise.all(
    (await listFolder(path)).map((entry) =>
      entry.folder ? folderSize(join(path, entry.name)) : fileSize(join(path, entry.name)),
    ),
  );
  return sizes.reduce((sum, size) => sum + size, 0);
}

/** Zero when the file is missing. */
export async function fileSize(path: string): Promise<number> {
  try {
    return (await lstat(path)).size;
  } catch (error) {
    if (codeOf(error) === "ENOENT") return 0;
    throw error;
  }
}

/**
 * Removes a file, or a folder with everything in it. A link is removed, never what it points to. Windows holds a folder
 * until the last program in it has ended, which takes a plug-in up to some seconds.
 */
export async function remove(path: string): Promise<void> {
  await rm(path, { recursive: true, force: true, maxRetries: 8 });
}

/** Leaves a folder alone that still holds something. */
export async function removeIfEmpty(folder: string): Promise<void> {
  await rmdir(folder).catch((error) => {
    if (!["ENOTEMPTY", "EEXIST", "ENOENT"].includes(codeOf(error) ?? "")) throw error;
  });
}

export async function moveFile(from: string, to: string): Promise<void> {
  await moveOver(from, to);
}
