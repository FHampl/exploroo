/** Makes sure that one hub serves a data folder, also after a crash, and keeps the door through which relays enter. */
import { setTimeout as pause } from "node:timers/promises";
import {
  codeOf,
  isRunning,
  joinLocalSocket,
  makePrivateFolder,
  remove,
  writeNew,
  writeWhole,
} from "../platform/index.js";
import { type Door, doorFile, type FoundDoor, findDoors, readDoor } from "../relay/door.js";

export interface Claim {
  /** Puts the token for the next relay on the door. */
  open(token: string): Promise<void>;
  /** Tells relays to wait, and other hubs not to start yet. */
  closing(): Promise<void>;
  release(): Promise<void>;
}

const LOOK_EVERY_MS = 100;
/** A door that is being written is complete long before this. */
const WRITTEN_WITHIN_MS = 500;
/** A living hub changes its door or lets someone in within this time. */
const ANSWERS_WITHIN_MS = 2000;
const CLOSES_WITHIN_MS = 6000;

const isSame = (a: Door | undefined, b: Door | undefined) => JSON.stringify(a) === JSON.stringify(b);

/** Its process number can belong to another program by now, so a hub counts only when it answers at its door. */
async function isServed({ file, door: found }: FoundDoor): Promise<boolean> {
  if (!found) {
    await pause(WRITTEN_WITHIN_MS);
    return (await readDoor(file)) !== undefined;
  }
  const until = Date.now() + (found.token ? ANSWERS_WITHIN_MS : CLOSES_WITHIN_MS);
  while (isRunning(found.pid) && Date.now() < until) {
    if (!isSame(await readDoor(file), found)) return true;
    const line = found.token
      ? await joinLocalSocket(found.address, found.token).catch(() => undefined)
      : undefined;
    if (line) {
      line.close();
      return true;
    }
    await pause(LOOK_EVERY_MS);
  }
  return false;
}

async function anyServed(doors: FoundDoor[]): Promise<boolean> {
  return (await Promise.all(doors.map(isServed))).includes(true);
}

/** `undefined` when another hub serves this folder. */
export async function claimFolder(folder: string, first: Omit<Door, "pid">): Promise<Claim | undefined> {
  await makePrivateFolder(folder);
  const before = await findDoors(folder);
  if (await anyServed(before)) return undefined;
  const number = Math.max(0, ...before.map((one) => one.number)) + 1;
  const file = doorFile(folder, number);
  const door: Door = { pid: process.pid, ...first };
  try {
    await writeNew(file, JSON.stringify(door));
  } catch (error) {
    if (codeOf(error) === "EEXIST") return undefined;
    throw error;
  }
  // Someone slower may have judged by an older look at the folder. Whoever sees another one then steps back.
  const left = new Set(before.map((one) => one.number));
  const others = (await findDoors(folder)).filter((one) => one.number !== number && !left.has(one.number));
  if (await anyServed(others)) {
    await remove(file);
    return undefined;
  }
  await Promise.all(before.map((one) => remove(one.file)));
  const write = (token: string) => writeWhole(file, JSON.stringify({ ...door, token }));
  return { open: write, closing: () => write(""), release: () => remove(file) };
}
