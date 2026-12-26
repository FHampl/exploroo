/** Pictures of open remarks, under a hard cap, gone as soon as their issue is delivered or dismissed. */
import { createHash, randomUUID } from "node:crypto";
import { join } from "node:path";
import { inTurn, type Picture, type Result } from "@exploroo/core";
import {
  folderSize,
  listFolder,
  makePrivateFolder,
  readLimited,
  remove,
  toProblem,
  writeWhole,
} from "../platform/index.js";

export interface EvidenceStore {
  /** Gives the picture's id. Refuses past the cap and keeps nothing then. */
  keep(remarkId: string, picture: Picture): Promise<Result<string>>;
  read(pictureId: string): Promise<Picture | undefined>;
  /** Ids of a remark's pictures, oldest first. For picking up after a crash. */
  picturesOf(remarkId: string): Promise<string[]>;
  /** Call on delivery and on dismissal. */
  drop(remarkIds: readonly string[]): Promise<void>;
  /** Removes pictures whose remark is no longer open, left behind by a crash, and files cut off by one. */
  dropAllExcept(openRemarkIds: readonly string[]): Promise<void>;
  usedBytes(): Promise<number>;
}

/**
 * `id.time-WIDTHxHEIGHT.kind`, where the id begins with the fingerprint of its remark. The copy for an AI has the same
 * name with its own size and `.ai` before the kind.
 */
const FILE = /^([0-9a-f]{16}-[0-9a-f]{8})\.(\d{13})-(\d{1,5})x(\d{1,5})(\.ai)?\.(png|jpg)$/;

interface Kept {
  id: string;
  name: string;
  at: number;
  width: number;
  height: number;
  format: Picture["format"];
  isForAi: boolean;
}

/** Remark ids come from the surface, so they never become a file name as they are. */
const prefixOf = (remarkId: string) => createHash("sha256").update(remarkId).digest("hex").slice(0, 16);

function describe(name: string): Kept | undefined {
  const [, id, at, width, height, forAi, kind] = FILE.exec(name) ?? [];
  if (!id) return undefined;
  const format = kind === "png" ? "image/png" : "image/jpeg";
  const size = { width: Number(width), height: Number(height) };
  return { id, name, at: Number(at), ...size, format, isForAi: forAi !== undefined };
}

type Sized = Pick<Picture, "data" | "width" | "height">;

const megabytes = (bytes: number) => `${Math.round(bytes / 1_000_000)} MB`;

export function createEvidenceStore(folder: string, capBytes: () => number): EvidenceStore {
  const next = inTurn();
  const keep = async (remarkId: string, picture: Picture): Promise<Result<string>> => {
    const { format, forAi } = picture;
    const id = `${prefixOf(remarkId)}-${randomUUID().slice(0, 8)}`;
    const at = Date.now();
    const file = ({ data, width, height }: Sized, mark: string) => ({
      name: `${id}.${at}-${Math.round(width)}x${Math.round(height)}${mark}.${format === "image/png" ? "png" : "jpg"}`,
      bytes: Buffer.from(data, "base64"),
    });
    // The picture comes last, so that one that is there always has its copy beside it.
    const files = [...(forAi ? [file(forAi, ".ai")] : []), file(picture, "")];
    const cap = capBytes();
    if ((await folderSize(folder)) + files.reduce((sum, { bytes }) => sum + bytes.length, 0) > cap) {
      return {
        ok: false,
        problem: `The picture was not kept. Open remarks may use ${megabytes(cap)} of disk, and that is full.`,
        fix: "Approve or dismiss waiting drafts, or raise the limit in the settings.",
      };
    }
    if (!files.every(({ name }) => FILE.test(name)))
      return { ok: false, problem: "The picture has no valid size, so it was not kept." };
    await makePrivateFolder(folder);
    for (const { name, bytes } of files) await writeWhole(join(folder, name), bytes);
    return { ok: true, value: id };
  };
  const all = async () =>
    (await listFolder(folder)).flatMap(({ name }) => describe(name) ?? []).sort((a, b) => a.at - b.at);
  const sized = async ({ name, width, height }: Kept): Promise<Sized | undefined> => {
    const bytes = await readLimited(join(folder, name), 20_000_000);
    return bytes && { data: bytes.toString("base64"), width, height };
  };
  const keepOnly = async (isOpen: (name: string) => boolean) => {
    for (const { name } of await listFolder(folder)) if (!isOpen(name)) await remove(join(folder, name));
  };
  return {
    keep: (remarkId, picture) =>
      next(() => keep(remarkId, picture)).catch((error) => toProblem(error, "Keeping the picture")),
    async read(pictureId) {
      const found = (await all()).filter(({ id }) => id === pictureId);
      const kept = found.find(({ isForAi }) => !isForAi);
      const picture = kept && (await sized(kept));
      if (!picture) return undefined;
      const copy = found.find(({ isForAi }) => isForAi);
      const forAi = copy && (await sized(copy));
      return { format: kept.format, ...picture, ...(forAi && { forAi }) };
    },
    async picturesOf(remarkId) {
      const prefix = `${prefixOf(remarkId)}-`;
      const own = (await all()).filter(({ isForAi }) => !isForAi);
      return own.map(({ id }) => id).filter((id) => id.startsWith(prefix));
    },
    drop: (remarkIds) =>
      next(async () => {
        const done = new Set(remarkIds.map(prefixOf));
        await keepOnly((name) => !done.has(name.slice(0, 16)));
      }),
    dropAllExcept: (openRemarkIds) =>
      next(async () => {
        const open = new Set(openRemarkIds.map(prefixOf));
        await keepOnly((name) => open.has(name.slice(0, 16)) && describe(name) !== undefined);
      }),
    usedBytes: () => folderSize(folder),
  };
}
