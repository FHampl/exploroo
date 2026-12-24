/** Pictures of open remarks, under a hard cap, gone as soon as their issue is delivered or dismissed. */
import { createHash, randomUUID } from "node:crypto";
import { join } from "node:path";
import type { Picture, Result } from "@exploroo/core";
import {
  folderSize,
  listFolder,
  makePrivateFolder,
  readLimited,
  remove,
  toProblem,
  writeWhole,
} from "../platform/index.js";
import { inTurn } from "./in-turn.js";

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

/** `id.time-WIDTHxHEIGHT.kind`, where the id begins with the fingerprint of its remark. */
const FILE = /^([0-9a-f]{16}-[0-9a-f]{8})\.(\d{13})-(\d{1,5})x(\d{1,5})\.(png|jpg)$/;

interface Kept {
  id: string;
  name: string;
  at: number;
  width: number;
  height: number;
  format: Picture["format"];
}

/** Remark ids come from the surface, so they never become a file name as they are. */
const prefixOf = (remarkId: string) => createHash("sha256").update(remarkId).digest("hex").slice(0, 16);

function describe(name: string): Kept | undefined {
  const [, id, at, width, height, kind] = FILE.exec(name) ?? [];
  if (!id) return undefined;
  const format = kind === "png" ? "image/png" : "image/jpeg";
  return { id, name, at: Number(at), width: Number(width), height: Number(height), format };
}

const megabytes = (bytes: number) => `${Math.round(bytes / 1_000_000)} MB`;

export function createEvidenceStore(folder: string, capBytes: () => number): EvidenceStore {
  const next = inTurn();
  const keep = async (remarkId: string, picture: Picture): Promise<Result<string>> => {
    const bytes = Buffer.from(picture.data, "base64");
    const cap = capBytes();
    if ((await folderSize(folder)) + bytes.length > cap) {
      return {
        ok: false,
        problem: `The picture was not kept. Open remarks may use ${megabytes(cap)} of disk, and that is full.`,
        fix: "Approve or dismiss waiting drafts, or raise the limit in the settings.",
      };
    }
    const id = `${prefixOf(remarkId)}-${randomUUID().slice(0, 8)}`;
    const size = `${Math.round(picture.width)}x${Math.round(picture.height)}`;
    const name = `${id}.${Date.now()}-${size}.${picture.format === "image/png" ? "png" : "jpg"}`;
    if (!FILE.test(name)) return { ok: false, problem: "The picture has no valid size, so it was not kept." };
    await makePrivateFolder(folder);
    await writeWhole(join(folder, name), bytes);
    return { ok: true, value: id };
  };
  const all = async () =>
    (await listFolder(folder)).flatMap(({ name }) => describe(name) ?? []).sort((a, b) => a.at - b.at);
  const keepOnly = async (isOpen: (name: string) => boolean) => {
    for (const { name } of await listFolder(folder)) if (!isOpen(name)) await remove(join(folder, name));
  };
  return {
    keep: (remarkId, picture) =>
      next(() => keep(remarkId, picture)).catch((error) => toProblem(error, "Keeping the picture")),
    async read(pictureId) {
      const kept = (await all()).find(({ id }) => id === pictureId);
      const bytes = kept && (await readLimited(join(folder, kept.name), 20_000_000));
      if (!bytes) return undefined;
      const { format, width, height } = kept;
      return { format, data: bytes.toString("base64"), width, height };
    },
    async picturesOf(remarkId) {
      const prefix = `${prefixOf(remarkId)}-`;
      return (await all()).map(({ id }) => id).filter((id) => id.startsWith(prefix));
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
