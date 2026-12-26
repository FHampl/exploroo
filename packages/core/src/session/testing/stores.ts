/** Journals and an evidence store that live in memory, and can be told to fail like a full or broken disk. */
import type { Journal, JournalEntry } from "../../delivery/desk-ports.js";
import type { Picture, Result } from "../../ports.js";
import type { KeptRemark } from "../kept-remark.js";
import type { EvidenceStore, LeftPictures, RemarkJournal } from "../ports.js";

const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

export class MemoryDrafts implements Journal {
  readonly disk = new Map<string, JournalEntry>();
  isBroken = false;

  async put(entry: JournalEntry): Promise<void> {
    if (this.isBroken) throw new Error("disk full");
    this.disk.set(entry.draft.id, copy(entry));
  }

  async all(): Promise<JournalEntry[]> {
    if (this.isBroken) throw new Error("disk unreadable");
    return [...this.disk.values()].map(copy);
  }

  async remove(draftId: string): Promise<void> {
    if (this.isBroken) throw new Error("disk full");
    this.disk.delete(draftId);
  }
}

export class MemoryRemarks implements RemarkJournal {
  readonly disk = new Map<string, unknown>();
  isBroken = false;

  async put(remark: KeptRemark): Promise<void> {
    if (this.isBroken) throw new Error("disk full");
    this.disk.set(remark.id, copy(remark));
  }

  async all(): Promise<KeptRemark[]> {
    return [...this.disk.values()].map(copy) as KeptRemark[];
  }

  async remove(remarkId: string): Promise<void> {
    this.disk.delete(remarkId);
  }
}

export class MemoryEvidence implements EvidenceStore {
  readonly kept = new Map<string, { remarkId: string; picture: Picture }>();
  capBytes = 1_000_000;
  #count = 0;

  async keep(remarkId: string, picture: Picture): Promise<Result<string>> {
    const used = await this.usedBytes();
    if (used + picture.data.length > this.capBytes) {
      return { ok: false, problem: "The picture was not stored, because the evidence store is full." };
    }
    this.#count += 1;
    const id = `picture-${this.#count}`;
    this.kept.set(id, { remarkId, picture });
    return { ok: true, value: id };
  }

  async read(pictureId: string): Promise<Picture | undefined> {
    return this.kept.get(pictureId)?.picture;
  }

  async drop(remarkIds: readonly string[]): Promise<void> {
    for (const [id, { remarkId }] of this.kept) if (remarkIds.includes(remarkId)) this.kept.delete(id);
  }

  async dropAllExcept(openRemarkIds: readonly string[]): Promise<void> {
    for (const [id, { remarkId }] of this.kept) if (!openRemarkIds.includes(remarkId)) this.kept.delete(id);
  }

  async usedBytes(): Promise<number> {
    return [...this.kept.values()].reduce((sum, { picture }) => sum + picture.data.length, 0);
  }
}

/** Which destinations an issue went to, as the hub keeps it across restarts. */
export class MemoryDelivered {
  readonly keys = new Set<string>();
  readonly before = async (key: string) => this.keys.has(key);
  readonly note = async (key: string) => void this.keys.add(key);
}

/** Folders for the person, by their path, and which of them were shown. */
export class MemoryLeftPictures implements LeftPictures {
  readonly folders = new Map<string, readonly Picture[]>();
  readonly shown: string[] = [];
  isBroken = false;

  async leave(title: string, pictures: readonly Picture[]): Promise<Result<string>> {
    if (this.isBroken) return { ok: false, problem: "The disk is full." };
    const folder = `/uploads/${title}`;
    this.folders.set(folder, pictures);
    return { ok: true, value: folder };
  }

  async read(folder: string, at: number): Promise<Picture | undefined> {
    return this.folders.get(folder)?.[at];
  }

  async show(folder: string): Promise<Result<undefined>> {
    this.shown.push(folder);
    return this.folders.has(folder)
      ? { ok: true, value: undefined }
      : { ok: false, problem: "They are gone." };
  }

  async tidy(): Promise<void> {}
}
