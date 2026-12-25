/** Every change of a draft before it is sent: handed in by the AI, corrected, edited, merged, given a picture. */
import { Draft, type DraftText, type PictureInfo, type ToolInput } from "@exploroo/protocol";
import type { Departed } from "../context/card.js";
import type { DeliveryDesk } from "../delivery/desk.js";
import { sameJson } from "../policy/same-json.js";
import type { Result, ToolAnswer } from "../ports.js";
import {
  correctedDraft,
  freshDraft,
  joinPictures,
  testDraft,
  textFor,
  type Undressed,
} from "./draft-parts.js";
import type { Dresser } from "./dresser.js";
import { inTurn } from "./guard.js";
import { mergeDrafts } from "./merge.js";
import { Rewrites } from "./rewrites.js";
import type { Shared } from "./shared.js";
import { allMarks, type Thread } from "./threads.js";
import { SAYS, TELLS } from "./words.js";

type Handed = ToolInput<"submit_issue_draft">;

export interface DraftParts {
  desk: DeliveryDesk;
  dresser: Dresser;
  thread(remarkId: string): Thread | undefined;
  /** These remarks may no longer need their pictures. */
  release(remarkIds: readonly string[]): void;
}

/** `draft` is set when the draft is on the desk although the disk refused it. */
export type Put = Result<Draft> & { draft?: Draft };

const refuse = (text: string): ToolAnswer => ({ ok: false, text });
/** Still the person's to change. One that is on its way, logged or of unknown outcome is not. */
export const isOpen = (draft: Draft) => draft.status === "waiting" || draft.status === "failed";

/** How many dismissed drafts are remembered for a panel that still shows one. */
const MOST_LEFT = 50;

export class Drafts {
  readonly #shared: Shared;
  readonly #parts: DraftParts;
  readonly #rewrites: Rewrites;
  readonly #left = new Map<string, Draft>();
  /** Drafts that were dismissed or logged since the AI was last given a card. */
  #departed: Departed[] = [];
  /** One change after the other, so that two never write over each other. */
  readonly #inTurn = inTurn();

  constructor(shared: Shared, parts: DraftParts) {
    this.#shared = shared;
    this.#parts = parts;
    this.#rewrites = new Rewrites(shared);
  }

  /** Notes a draft that was dismissed or logged. A dismissed one is kept as it was shown last, without its pictures. */
  left(draft: Draft): void {
    const how = draft.status === "logged" ? "logged" : "dismissed";
    const others = this.#departed.filter(({ id }) => id !== draft.id).slice(1 - MOST_LEFT);
    this.#departed = [...others, { id: draft.id, title: draft.text.title, how }];
    if (how === "logged") return;
    this.#left.delete(draft.id);
    this.#left.set(draft.id, { ...draft, status: "dismissed", pictures: [] });
    const [oldest] = this.#left.keys();
    if (this.#left.size > MOST_LEFT && oldest !== undefined) this.#left.delete(oldest);
  }

  lastKnown(id: string): Draft | undefined {
    return this.#left.get(id);
  }

  /** For the AI's next card, which says it once: these drafts of yours are gone. */
  takeDeparted(): Departed[] {
    const departed = this.#departed;
    this.#departed = [];
    return departed;
  }

  /** The session is over, and so is the memory of what left during it. */
  forgetLeft(): void {
    this.#left.clear();
    this.#rewrites.forget();
    this.#departed = [];
  }

  /** `submit_issue_draft`. A draft that names a waiting one takes its place, but never one that left (ISS-5.a). */
  submit(input: Handed, raw: unknown): Promise<ToolAnswer> {
    return this.#inTurn(async () => {
      const before = input.replaces === undefined ? undefined : this.#parts.desk.get(input.replaces);
      const made = this.#make(input, raw);
      if (!made.ok) return refuse(made.problem);
      const put = await this.#put(made.value);
      if (!put.ok && put.draft === undefined) return refuse(put.problem);
      this.#rewrites.taken(made.value, this.#parts.thread(input.remarkId), put.ok ? before : undefined);
      return {
        ok: true,
        text: put.ok ? this.#onDesk(put.value, before === undefined) : TELLS.notStored(made.value.id),
      };
    });
  }

  #onDesk({ id, destination }: Draft, isNew: boolean): string {
    const goesAtOnce = isNew && this.#shared.settings().destinations[destination.id]?.approval === false;
    // Only where the person switched approval off. The desk and the gate check that again.
    if (goesAtOnce) void this.#parts.desk.sendWithoutApproval(id);
    return goesAtOnce ? TELLS.goesAtOnce(id) : TELLS.onDesk(id);
  }

  /** The person's own edit. Their words stay as they were (ISS-3.a). */
  edit(draftId: string, text: DraftText): Promise<Put> {
    return this.#inTurn(async () => {
      const draft = this.#parts.desk.get(draftId);
      if (!draft) return { ok: false, problem: SAYS.draft.gone };
      return this.#put({ ...draft, text });
    });
  }

  /** The settings fill these fields now, by their names, so every draft that was refused over them says so. */
  filled(destinationId: string, values: ReadonlyMap<string, string>): Promise<void> {
    return this.#inTurn(async () => {
      for (const draft of this.#parts.desk.drafts) {
        const wants = draft.refusal?.wants.map((want) => {
          const now = values.get(want.field);
          return now === undefined ? want : { ...want, now };
        });
        if (!isOpen(draft) || !draft.refusal || !wants || draft.destination.id !== destinationId) continue;
        await this.#put({ ...draft, refusal: { ...draft.refusal, wants } });
      }
    });
  }

  /** A test issue for the tracker in use, so its first real one meets no surprise (CHO-2.h). */
  test(place: Draft["place"]): Promise<Put> {
    return this.#inTurn(() => this.#put(testDraft(this.#shared.ports.clock.id("draft"), place)));
  }

  /** Puts a draft back as it was before a remark changed it. False when the change is none of a draft. */
  undo(changeId: string): Promise<boolean> {
    return this.#inTurn(async () => {
      const before = this.#rewrites.takeBefore(changeId);
      if (!before) return false;
      const now = this.#parts.desk.get(before.id);
      const put = now && isOpen(now) ? await this.#put(before) : undefined;
      if (now && put?.ok) this.#parts.release(now.remarkIds);
      const what = SAYS.draft.named(before.text.title);
      const text = put?.ok ? `${SAYS.settings.takenBack(what)}.` : SAYS.draft.gone;
      this.#shared.talk.exploroo({ id: changeId, text });
      return true;
    });
  }

  /** In line with the other changes, so a picture that comes late never brings a dismissed draft back. */
  dismiss(draftId: string): Promise<Result<void>> {
    return this.#inTurn(() => this.#parts.desk.dismiss(draftId));
  }

  /** A picture that came after the draft was made. */
  attach(remarkId: string, picture: PictureInfo): Promise<void> {
    return this.#inTurn(async () => {
      for (const draft of this.#parts.desk.drafts) {
        const isMissing = !draft.pictures.some(({ id }) => id === picture.id);
        if (!isOpen(draft) || !draft.remarkIds.includes(remarkId) || !isMissing) continue;
        await this.#put({ ...draft, pictures: joinPictures(draft.pictures, [picture]) });
      }
    });
  }

  /** The settings changed: waiting drafts get the destination, the exact text and the fingerprint of now (CHO-1.c). */
  refresh(): Promise<void> {
    return this.#inTurn(async () => {
      for (const draft of this.#parts.desk.drafts) {
        if (!isOpen(draft)) continue;
        const dressed = await this.#parts.dresser.dress(draft);
        const now = this.#parts.desk.get(draft.id);
        if (!now || !isOpen(now)) continue;
        const isSame = sameJson({ ...dressed, fingerprint: "" }, { ...now, fingerprint: "" });
        if (!isSame) await this.#parts.desk.put(dressed);
      }
    });
  }

  /** The originals are dismissed only after the merged draft is stored. */
  merge(draftIds: readonly string[]): Promise<Result<Draft>> {
    return this.#inTurn(async () => {
      const { desk } = this.#parts;
      const drafts = [...new Set(draftIds)].flatMap((id) => desk.get(id) ?? []);
      if (drafts.length < 2 || drafts.length !== new Set(draftIds).size || !drafts.every(isOpen)) {
        return { ok: false, problem: SAYS.draft.mergeOnlyWaiting };
      }
      const merged = mergeDrafts(this.#shared.ports.clock.id("draft"), drafts);
      if (!merged.ok) return merged;
      const put = await this.#put(merged.value);
      if (!put.ok) {
        if (put.draft) await desk.dismiss(put.draft.id);
        return { ok: false, problem: SAYS.draft.mergeNotStored };
      }
      for (const draft of drafts) await desk.dismiss(draft.id);
      return put;
    });
  }

  #make(input: Handed, raw: unknown): Result<Undressed> {
    const thread = this.#parts.thread(input.remarkId);
    if (!thread) return { ok: false, problem: TELLS.noRemark };
    const known = allMarks(thread).map(({ number }) => number);
    if (!input.marks.every((number) => known.includes(number))) {
      return { ok: false, problem: TELLS.marks(known) };
    }
    const settings = this.#shared.settings();
    if (input.replaces === undefined) {
      const id = this.#shared.ports.clock.id("draft");
      return { ok: true, value: freshDraft(id, thread, textFor(input, raw, settings), input.marks) };
    }
    const before = this.#parts.desk.get(input.replaces);
    const waiting = this.#parts.desk.drafts.filter(isOpen).map(({ id }) => id);
    if (!before) return { ok: false, problem: TELLS.noSuchDraft(waiting) };
    if (!isOpen(before)) return { ok: false, problem: TELLS.draftBusy };
    const first = this.#rewrites.readFirst(before, thread);
    if (first) return { ok: false, problem: first };
    const text = textFor(input, raw, settings, before);
    return { ok: true, value: correctedDraft(before, thread, text, input.marks) };
  }

  async #put(bare: Undressed): Promise<Put> {
    const dressed = Draft.safeParse(await this.#parts.dresser.dress(bare));
    if (!dressed.success) {
      this.#shared.log.note("draft.unfit");
      return { ok: false, problem: TELLS.failed };
    }
    const { desk } = this.#parts;
    const before = desk.get(bare.id);
    const hasLeft = before?.status === "sending" || before?.status === "logged";
    const put = await desk.put(dressed.data);
    if (put.ok || hasLeft) return put;
    // The desk holds a draft even when the disk refuses it.
    const draft = desk.get(bare.id);
    return draft ? { ...put, draft } : put;
  }
}
