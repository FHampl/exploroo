/** The voice packs on this disk: which one is here, whether it can be used, installing and removing it. */
import { join } from "node:path";
import type { Health, Result, VoicePacks } from "@exploroo/core";
import {
  fileSize,
  freeSpace,
  makePrivateFolder,
  Refusal,
  readText,
  remove,
  toProblem,
  writeWhole,
} from "../platform/index.js";
import { downloadFile } from "./download.js";
import type { Machine } from "./machine.js";
import { bytesOf, type Pack } from "./pack-list.js";

/** Written last, so a pack without it is not complete. */
const MARK = "pack.json";
const SPARE = 200e6;
const TYPE = "Type your remarks. Everything else works the same.";
const INSTALL = "Install it in the panel or with exploroo voice install.";

export interface Installed {
  pack: Pack;
  folder: string;
}

export interface Offer {
  megabytes: number;
  credit: string;
}

export interface PackStoreParts {
  folder: string;
  packs: readonly Pack[];
  machine: Machine;
  /** Before files disappear, the engine must let go of them. */
  release(): Promise<void>;
  pauseMs?: number;
}

const megabytes = (bytes: number) => Math.round(bytes / 1e6);
const markOf = ({ id, commit }: Pack) => JSON.stringify({ id, commit });

export class PackStore implements VoicePacks {
  readonly #parts: PackStoreParts;
  #running: Promise<Result<undefined>> | undefined;
  #done = 0;
  readonly #watchers = new Set<(done: number) => void>();
  /** What the last look at the disk found. `undefined` before the first. */
  #isHere: boolean | undefined;

  constructor(parts: PackStoreParts) {
    this.#parts = parts;
  }

  /** Known to be missing, without looking. */
  get isMissing(): boolean {
    return this.#isHere === false;
  }

  async installed(language?: string): Promise<Installed | undefined> {
    for (const pack of this.#parts.packs) {
      const folder = this.#folderOf(pack);
      if (language !== undefined && !pack.languages.includes(language)) continue;
      if (!(await isComplete(pack, folder))) continue;
      this.#isHere = true;
      return { pack, folder };
    }
    this.#isHere = false;
    return undefined;
  }

  /** What an install would bring, to show before it starts. */
  offer(language: string): Offer | undefined {
    const pack = this.#fitting(language);
    return pack && { megabytes: megabytes(bytesOf(pack)), credit: pack.credit };
  }

  /** `beside`: the megabytes that the same install brings beside this pack. */
  async health(language: string, beside = 0): Promise<Health> {
    const { machine } = this.#parts;
    if (!machine.canListen) {
      return { ready: false, says: "Voice does not work on this kind of computer yet.", fix: TYPE };
    }
    if (this.#running) {
      const says = `The voice pack is downloading, ${Math.floor(this.#done * 100)}% is here.`;
      return { ready: false, says, fix: "You can type your remarks until then." };
    }
    const here = await this.installed(language);
    if (here) return { ready: true, says: `Voice is ready and stays on this device. ${here.pack.credit}` };
    const offer = this.offer(language);
    if (!offer) return { ready: false, says: "There is no voice pack for your language yet.", fix: TYPE };
    return {
      ready: false,
      says: `Voice needs a download of ${offer.megabytes + beside} MB, once.`,
      fix: INSTALL,
    };
  }

  /** A second call joins the download that runs. */
  async install(language: string, onProgress: (done: number) => void): Promise<Result<undefined>> {
    this.#watchers.add(onProgress);
    this.#running ??= this.#install(language)
      .then((): Result<undefined> => ({ ok: true, value: undefined }))
      .catch((error) => toProblem(error, "Installing the voice pack"))
      .finally(() => {
        this.#running = undefined;
        this.#watchers.clear();
      });
    return this.#running;
  }

  async remove(_language: string): Promise<Result<undefined>> {
    if (this.#running)
      return { ok: false, problem: "The voice pack is downloading.", fix: "Wait for its end." };
    try {
      await this.#parts.release();
      for (const pack of this.#parts.packs) await remove(this.#folderOf(pack));
      this.#isHere = false;
      return { ok: true, value: undefined };
    } catch (error) {
      return toProblem(error, "Deleting the voice pack");
    }
  }

  #folderOf(pack: Pack): string {
    return join(this.#parts.folder, pack.id);
  }

  #fitting(language: string): Pack | undefined {
    const { packs, machine } = this.#parts;
    return packs.find((pack) => pack.languages.includes(language) && pack.memory <= machine.memory);
  }

  async #install(language: string): Promise<void> {
    if (!this.#parts.machine.canListen) {
      throw new Refusal("Voice does not work on this kind of computer yet.", TYPE);
    }
    if (await this.installed(language)) return this.#tell(1);
    const pack = this.#fitting(language);
    if (!pack) throw new Refusal("There is no voice pack for your language yet.", TYPE);
    this.#done = 0;
    const folder = this.#folderOf(pack);
    await makePrivateFolder(folder);
    await this.#checkRoom(pack, folder);
    const whole = bytesOf(pack);
    let before = 0;
    for (const file of pack.files) {
      const onBytes = (here: number) => this.#tell((before + here) / whole);
      const { pauseMs } = this.#parts;
      const path = join(folder, file.name);
      await downloadFile({ file, path, onBytes, ...(pauseMs === undefined ? {} : { pauseMs }) });
      before += file.bytes;
    }
    await writeWhole(join(folder, "NOTICE.txt"), pack.notice);
    await writeWhole(join(folder, MARK), markOf(pack));
    this.#isHere = true;
  }

  async #checkRoom(pack: Pack, folder: string): Promise<void> {
    const sizes = pack.files.map(async ({ name, bytes }) => {
      const path = join(folder, name);
      const here = Math.max(await fileSize(path), await fileSize(`${path}.part`));
      return Math.max(0, bytes - here);
    });
    const needed = (await Promise.all(sizes)).reduce((sum, size) => sum + size, 0) + SPARE;
    const free = await freeSpace(folder);
    if (free === undefined || free >= needed) return;
    throw new Refusal(
      `The voice pack needs ${megabytes(needed)} MB, and this disk has ${megabytes(free)} MB free.`,
      "Make some room on this disk, then try again.",
    );
  }

  #tell(done: number): void {
    this.#done = done;
    for (const watcher of this.#watchers) watcher(done);
  }
}

async function isComplete(pack: Pack, folder: string): Promise<boolean> {
  const mark = await readText(join(folder, MARK), 10_000).catch(() => undefined);
  if (mark !== markOf(pack)) return false;
  const sizes = await Promise.all(pack.files.map(({ name }) => fileSize(join(folder, name))));
  return pack.files.every(({ bytes }, index) => sizes[index] === bytes);
}
