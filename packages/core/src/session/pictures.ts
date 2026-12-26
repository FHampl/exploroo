/** The pictures of open remarks: kept under the cap, put on their drafts, and gone when no draft needs them (SPD-3.a). */
import type { EvidenceMessage, PictureInfo } from "@exploroo/protocol";
import type { Picture, Result } from "../ports.js";
import type { Shared } from "./shared.js";
import type { Thread } from "./threads.js";
import { SAYS } from "./words.js";

type PictureEvidence = Extract<EvidenceMessage, { kind: "picture" }>;

const KEEP_WITHIN_MS = 10_000;
const DROP_WITHIN_MS = 10_000;
const COUNT_WITHIN_MS = 3000;
const MOST_PER_REMARK = 10;
const THUMBNAIL = "data:image/jpeg;base64,";

/** What an AI is given of a picture: the small copy, when the picture itself is larger. */
export function forAi({ format, data, width, height, forAi: small }: Picture): Picture {
  return { format, data, width, height, ...small };
}

export interface PictureParts {
  /** Is a remark still open, or held by a draft that is not sent or dismissed yet? */
  isNeeded(remarkId: string): boolean;
  /** A stored picture belongs on the drafts of its remark and in the journal. */
  stored(thread: Thread, picture: PictureInfo): Promise<void>;
}

export class Pictures {
  readonly #shared: Shared;
  readonly #parts: PictureParts;
  #usedBytes = 0;

  constructor(shared: Shared, parts: PictureParts) {
    this.#shared = shared;
    this.#parts = parts;
  }

  get usedBytes(): number {
    return this.#usedBytes;
  }

  /** The surface painted over sensitive fields before it sent this. A store that is full keeps the remark (SPD-3.b). */
  async keep(thread: Thread, evidence: PictureEvidence): Promise<void> {
    const { guard, ports, talk } = this.#shared;
    const { format, data, width, height, thumbnail, forAi } = evidence;
    const picture: Picture = { format, data, width, height, ...(forAi && { forAi }) };
    if (thread.stage === "queued") thread.fresh = picture;
    const late: Result<string> = { ok: false, problem: SAYS.picture.late };
    const keep = () => ports.evidence.keep(thread.id, picture);
    const kept = await guard.within("evidence.keep", KEEP_WITHIN_MS, keep, late);
    if (!kept.ok) {
      const text = [kept.problem, kept.fix, SAYS.picture.notKept].filter(Boolean).join(" ");
      talk.exploroo({ id: ports.clock.id("reply"), remarkId: thread.id, text });
      return;
    }
    const small = thumbnail?.startsWith(THUMBNAIL) ? { thumbnail } : {};
    const info: PictureInfo = { id: kept.value, format, width, height, ...small };
    if (thread.pictures.length < MOST_PER_REMARK) thread.pictures.push(info);
    await this.#parts.stored(thread, info);
    this.release([thread.id]);
  }

  read(pictureId: string): Promise<Picture | undefined> {
    return this.#shared.ports.evidence.read(pictureId);
  }

  /** Deletes the pictures of remarks that nothing needs any more. */
  release(remarkIds: readonly string[]): void {
    const { guard, ports } = this.#shared;
    const gone = remarkIds.filter((id) => !this.#parts.isNeeded(id));
    const drop = () => (gone.length === 0 ? Promise.resolve() : ports.evidence.drop(gone));
    void guard.within("evidence.drop", DROP_WITHIN_MS, drop, undefined).then(() => this.count());
  }

  /** The same, waited for: an issue is called logged only when its pictures are off the disk (SPD-3.a). */
  async drop(remarkIds: readonly string[]): Promise<void> {
    if (remarkIds.length === 0) return;
    const { guard, ports } = this.#shared;
    await guard.within("evidence.drop", DROP_WITHIN_MS, () => ports.evidence.drop([...remarkIds]), undefined);
    this.count();
  }

  /** What a crash left behind goes, except for remarks that still wait. */
  async tidy(openRemarkIds: readonly string[]): Promise<void> {
    const { guard, ports } = this.#shared;
    const tidy = () => ports.evidence.dropAllExcept(openRemarkIds);
    await guard.within("evidence.tidy", DROP_WITHIN_MS, tidy, undefined);
    guard.run("pictures.tidy", () => ports.leftPictures.tidy());
    this.count();
  }

  /** Looks how much disk is in use, for the overview. */
  count(): void {
    const { guard, ports } = this.#shared;
    void guard
      .within("evidence.used", COUNT_WITHIN_MS, () => ports.evidence.usedBytes(), this.#usedBytes)
      .then((used) => {
        if (used === this.#usedBytes) return;
        this.#usedBytes = used;
        this.#shared.touch();
      });
  }
}
