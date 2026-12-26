/** The folder where pictures wait to be uploaded by hand. They go after a week, and there are never more than the cap. */
import { join } from "node:path";
import { inTurn, type LeftPictures, type Picture, type PictureFile, type Result } from "@exploroo/core";
import {
  folderSize,
  isInside,
  listFolder,
  makePrivateFolder,
  openFolder,
  Refusal,
  readLimited,
  realPlace,
  remove,
  removeIfEmpty,
  toProblem,
  writeNew,
} from "../platform/index.js";

const KEPT_DAYS = 7;
const DAY_MS = 86_400_000;
/** `2026-12-25 174205 The total is wrong`. Only what is named like this is ever deleted. */
const FOLDER = /^(\d{4})-(\d\d)-(\d\d) (\d\d)(\d\d)(\d\d) /;
const PICTURE = /^picture-\d{1,2}\.(png|jpg)$/;
const KINDS = [
  ["png", "image/png"],
  ["jpg", "image/jpeg"],
] as const;
const MOST_READ = 20_000_000;

const two = (value: number) => String(value).padStart(2, "0");

/** The person's own clock, because the person reads it. */
function stamp(at: Date): string {
  const day = [at.getFullYear(), two(at.getMonth() + 1), two(at.getDate())].join("-");
  return `${day} ${two(at.getHours())}${two(at.getMinutes())}${two(at.getSeconds())}`;
}

function leftAt(name: string): number | undefined {
  const [, year, month, day, hour, minute, second] = (FOLDER.exec(name) ?? []).map(Number);
  if (year === undefined || month === undefined) return undefined;
  return new Date(year, month - 1, day, hour, minute, second).getTime();
}

/** Letters, numbers and spaces, so no title can lead elsewhere or make the folder look like a program. */
const plain = (title: string) =>
  title
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .slice(0, 60)
    .trim() || "issue";

export function createLeftPictures(folder: string, capBytes: () => number, now = Date.now): LeftPictures {
  const next = inTurn();
  /** What the person put there stays, and so does the folder around it. */
  const clear = async (name: string) => {
    const one = join(folder, name);
    for (const file of await listFolder(one)) if (PICTURE.test(file.name)) await remove(join(one, file.name));
    await removeIfEmpty(one);
  };
  const tidy = async (room = 0) => {
    const all = (await listFolder(folder)).filter((one) => one.folder && leftAt(one.name) !== undefined);
    for (const { name } of all.sort((a, b) => a.name.localeCompare(b.name))) {
      const isOld = now() - (leftAt(name) ?? 0) > KEPT_DAYS * DAY_MS;
      if (isOld || (await folderSize(folder)) + room > capBytes()) await clear(name);
    }
  };
  const leave = async (title: string, pictures: readonly Picture[]): Promise<Result<string>> => {
    const files = pictures.map(({ data, format }, at) => ({
      name: `picture-${at + 1}.${format === "image/png" ? "png" : "jpg"}`,
      bytes: Buffer.from(data, "base64"),
    }));
    await tidy(files.reduce((sum, { bytes }) => sum + bytes.length, 0));
    const start = `${stamp(new Date(now()))} ${plain(title)}`;
    const taken = new Set((await listFolder(folder)).map(({ name }) => name));
    let name = start;
    for (let count = 2; taken.has(name); count++) name = `${start} ${count}`;
    await makePrivateFolder(join(folder, name));
    for (const file of files) await writeNew(join(folder, name, file.name), file.bytes);
    return { ok: true, value: join(folder, name) };
  };
  /** Only from a folder of ours, and only a file named as we name them. */
  const read = async (path: string, at: number): Promise<PictureFile | undefined> => {
    const place = await realPlace(path);
    if (!isInside(await realPlace(folder), place)) return undefined;
    for (const [kind, format] of KINDS) {
      const bytes = await readLimited(join(place, `picture-${at + 1}.${kind}`), MOST_READ);
      if (bytes) return { format, data: bytes.toString("base64") };
    }
    return undefined;
  };
  return {
    read: (path, at) => read(path, at).catch(() => undefined),
    leave: (title, pictures) =>
      next(() => leave(title, pictures)).catch((error) =>
        toProblem(error, "Putting the pictures in a folder"),
      ),
    tidy: () => next(() => tidy()),
    async show(path) {
      try {
        const place = await realPlace(path);
        const isThere = (await listFolder(place)).length > 0;
        if (!isInside(await realPlace(folder), place) || !isThere) {
          throw new Refusal(`These pictures are gone. Exploroo keeps them for ${KEPT_DAYS} days.`);
        }
        await openFolder(place);
        return { ok: true, value: undefined };
      } catch (error) {
        return toProblem(error, "Opening the folder");
      }
    },
  };
}
