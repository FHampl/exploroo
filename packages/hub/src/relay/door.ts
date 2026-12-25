/** The small file that says where the hub can be reached. It holds a token that lets in one relay, once. */
import { join } from "node:path";
import { z } from "zod";
import { listFolder, readText } from "../platform/files.js";

export const Door = z.object({
  pid: z.number().int().positive(),
  address: z.string(),
  /** Empty while the hub is closing. */
  token: z.string(),
  /** When the hub's program was built. A hub from before this was written has none. */
  builtAt: z.number().int().nonnegative().optional(),
});
export type Door = z.infer<typeof Door>;

/** What the relay of a newer Exploroo says to an older hub. The hub ends once no issue is on its way. */
export const MAKE_ROOM = { type: "make-room" } as const;

export interface FoundDoor {
  file: string;
  number: number;
  /** Missing while the file is being written, or when a crash cut it off. */
  door: Door | undefined;
}

const NAME = /^door-(\d{1,15})\.json$/;

export const doorFile = (folder: string, number: number) => join(folder, `door-${number}.json`);

export async function readDoor(file: string): Promise<Door | undefined> {
  try {
    return Door.parse(JSON.parse((await readText(file, 10_000)) ?? ""));
  } catch {
    return undefined;
  }
}

/** Newest first. More than one is there only after a crash. */
export async function findDoors(folder: string): Promise<FoundDoor[]> {
  const numbers = (await listFolder(folder))
    .map(({ name }) => Number(NAME.exec(name)?.[1] ?? 0))
    .filter((number) => number > 0)
    .sort((a, b) => b - a);
  return Promise.all(
    numbers.map(async (number) => {
      const file = doorFile(folder, number);
      return { file, number, door: await readDoor(file) };
    }),
  );
}
