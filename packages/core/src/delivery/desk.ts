/** Takes approved drafts to their destination, and never makes two issues from one approval. */
import type { Draft } from "@exploroo/protocol";
import type { CallOutcome, Result } from "../ports.js";
import type { ApprovalRecord } from "./approvals.js";
import type { DeskOptions, JournalEntry } from "./desk-ports.js";
import { DraftWrites } from "./desk-writes.js";
import { sealDraft } from "./fingerprint.js";
import type { Prepared } from "./prepare.js";

const NO_ANSWER = "The call left, but no answer came back. Check your tracker before sending again.";
const LEFT_UNANSWERED: CallOutcome = { status: "unknown", problem: NO_ANSWER };
const MAX_PROBLEM = 1000;
const MAX_LINK = 2000;
type Refusal = Extract<Result<never>, { ok: false }>;
type News = Pick<Draft, "status"> & Partial<Pick<Draft, "problem" | "link" | "preview" | "refusal">>;

const refuse = (problem: string): Refusal => ({ ok: false, problem });
const BUSY: Partial<Record<Draft["status"], string>> = {
  sending: "This draft is already on its way.",
  logged: "This draft is already logged.",
};

export class DeliveryDesk {
  readonly #options: DeskOptions;
  readonly #entries = new Map<string, JournalEntry>();
  readonly #writes: DraftWrites;

  constructor(options: DeskOptions) {
    this.#options = options;
    this.#writes = new DraftWrites(options.journal);
  }

  get drafts(): Draft[] {
    return [...this.#entries.values()].map(({ draft }) => draft);
  }

  get(id: string): Draft | undefined {
    return this.#entries.get(id)?.draft;
  }

  /**
   * Reads what an earlier run left. A draft that was on its way is never sent again by itself (ISS-5.d).
   * Every draft is known before the first is written again, so an approval that comes early finds its draft.
   */
  async restore(): Promise<Draft[]> {
    const isOver = ({ draft }: JournalEntry) => draft.status === "logged" || draft.status === "dismissed";
    const left = (await this.#options.journal.all()).filter(({ draft }) => !this.#entries.has(draft.id));
    const kept = left.filter((entry) => !isOver(entry));
    for (const { draft, attempts } of kept) {
      this.#entries.set(draft.id, { draft, attempts });
      // Sealed anew with its count of attempts, so a click from before the crash fits only if nothing has left since.
      if (draft.status === "sending") this.#tell(draft.id, this.#news(draft.id, LEFT_UNANSWERED));
      else this.#store(this.#seal(draft));
    }
    for (const { draft } of left.filter(isOver)) await this.#forget(draft.id).catch(() => undefined);
    for (const { draft } of kept) await this.#trySave(draft.id);
    return this.drafts;
  }

  /** Resolves when nothing is on its way to the disk any more. */
  readonly idle = () => this.#writes.idle();

  /**
   * Adds a draft, or puts an edited one in its place. What an earlier attempt ended with stays on it.
   * It is shown only when the disk has it: a draft a crash would take must not be there to approve (SPD-3.c).
   * The draft is in the desk even when the disk refuses it. The problem then says so.
   */
  async put(draft: Draft): Promise<Result<Draft>> {
    const known = this.#entries.get(draft.id);
    const busy = known && BUSY[known.draft.status];
    if (busy) return refuse(busy);
    const { problem: _problem, link: _link, ...content } = draft;
    const before = known?.draft;
    const problem = before?.problem === undefined ? {} : { problem: before.problem };
    const refusal = content.refusal ?? before?.refusal;
    const next: Draft = {
      ...content,
      ...problem,
      ...(refusal && { refusal }),
      status: before?.status ?? "waiting",
    };
    if (!known) this.#entries.set(draft.id, { draft: next, attempts: 0 });
    const sealed = this.#hold(this.#seal(next));
    const saved = await this.#trySave(draft.id);
    const shown = this.#entries.get(draft.id)?.draft;
    if (shown) this.#options.changed?.(shown);
    return saved
      ? { ok: true, value: sealed }
      : refuse("The draft could not be stored. It is lost if you close now.");
  }

  async dismiss(id: string): Promise<Result<void>> {
    const known = this.#entries.get(id);
    if (!known) return refuse("This draft is not here any more.");
    if (known.draft.status === "sending") return refuse("This draft is already on its way.");
    this.#entries.delete(id);
    this.#options.changed?.({ ...known.draft, status: "dismissed" });
    return this.#forget(id).then(
      () => ({ ok: true, value: undefined }),
      () =>
        refuse(
          "The draft is gone from the list, but the disk still holds it. It comes back after a restart.",
        ),
    );
  }

  /** For the person's own click. Resolves when the delivery has ended, well or not. */
  async approve(id: string, fingerprint: string): Promise<Result<Draft>> {
    const draft = this.#ready(id);
    if (!draft.ok) return draft;
    this.#options.approvals.grant(id, fingerprint);
    const approval = this.#options.approvals.take(draft.value, this.#attempts(id));
    return approval.ok ? this.#deliver(draft.value, approval.value) : approval;
  }

  /** Several at once. One that fails does not hold up the others. */
  approveAll(approved: readonly { id: string; fingerprint: string }[]): Promise<Result<Draft>[]> {
    return Promise.all(approved.map(({ id, fingerprint }) => this.approve(id, fingerprint)));
  }

  /** Only for a new draft to a destination whose approval the person switched off. */
  async sendWithoutApproval(id: string): Promise<Result<Draft>> {
    const draft = this.#ready(id);
    if (!draft.ok) return draft;
    if (this.#options.needsApproval(draft.value.destination.id) || draft.value.status !== "waiting") {
      return refuse("This draft needs your approval.");
    }
    return this.#deliver(draft.value, this.#options.approvals.standing(draft.value, this.#attempts(id)));
  }

  #ready(id: string): Result<Draft> {
    const known = this.#entries.get(id);
    if (!known) return refuse("This draft is not here any more.");
    const busy = BUSY[known.draft.status];
    return busy ? refuse(busy) : { ok: true, value: known.draft };
  }

  async #deliver(approved: Draft, approval: ApprovalRecord): Promise<Result<Draft>> {
    const { id } = approved;
    // Set before the first wait, so a second click finds the draft on its way.
    this.#tell(id, { status: "sending" });
    const prepared = await this.#prepare(approved);
    if (!prepared.ok) return this.#end(id, { status: "failed", problem: prepared.problem });
    const { preview, fields } = prepared.value;
    if (approved.preview !== undefined && approved.preview !== preview) {
      const problem =
        "The layout or the mapping changed after you saw it. Nothing was sent. Look at it again.";
      return this.#end(id, { status: "failed", problem, preview });
    }
    const entry = this.#entries.get(id);
    if (entry) entry.attempts += 1;
    if (!(await this.#trySave(id))) {
      const problem = "Nothing was sent, because the disk refused to note it. The draft is safe here.";
      return this.#end(id, { status: "failed", problem });
    }
    // The draft is on disk as `sending` and holds its remarks, so their own notes go before the call does.
    await this.#quietly(this.#options.beforeCall, approved);
    return this.#end(id, this.#news(id, await this.#call(approved, fields, approval)));
  }

  async #prepare(draft: Draft): Promise<Result<Prepared>> {
    try {
      const prepared = await this.#options.prepare(draft);
      return prepared.ok ? prepared : refuse(`Nothing was sent. ${prepared.problem}`);
    } catch {
      return refuse("Nothing was sent, because the destination could not be asked what it needs.");
    }
  }

  async #call(
    draft: Draft,
    fields: Record<string, unknown> | undefined,
    approval: ApprovalRecord,
  ): Promise<CallOutcome> {
    try {
      return await this.#options.courier.send(draft, fields, approval);
    } catch {
      return { status: "unknown", problem: NO_ANSWER };
    }
  }

  #news(id: string, outcome: CallOutcome): News {
    if (outcome.status === "done") {
      const link = outcome.link && outcome.link.length <= MAX_LINK ? { link: outcome.link } : {};
      return { status: "logged", ...link };
    }
    const attempts = this.#attempts(id);
    const count = attempts > 1 ? ` This was attempt ${attempts}.` : "";
    const cut = (text = outcome.problem) => text.slice(0, MAX_PROBLEM - count.length) + count;
    const draft = this.get(id);
    if (outcome.status === "unknown" || !draft) return { status: "unknown", problem: cut() };
    const { problem, refusal } = this.#options.explain?.(draft, outcome) ?? {};
    return { status: "failed", problem: cut(problem), ...(refusal && { refusal }) };
  }

  /** "Logged" is said last: when the person reads it, nothing of the issue is on this disk any more (SPD-3.a). */
  async #end(id: string, news: News): Promise<Result<Draft>> {
    if (news.status === "logged") {
      // An entry that cannot be removed says `sending`, so a restart asks instead of sending again.
      await this.#forget(id).catch(() => undefined);
      const known = this.#entries.get(id)?.draft;
      if (known) await this.#quietly(this.#options.beforeLogged, { ...known, ...news });
      return { ok: true, value: this.#tell(id, news) };
    }
    this.#tell(id, news);
    await this.#trySave(id);
    return refuse(news.problem ?? NO_ANSWER);
  }

  #tell(id: string, news: News): Draft {
    const known = this.#entries.get(id);
    if (!known) throw new Error("A draft left the desk while it was being delivered.");
    const { problem: _old, refusal: _answer, ...rest } = known.draft;
    return this.#store(this.#seal({ ...rest, ...news }));
  }

  #attempts(id: string): number {
    return this.#entries.get(id)?.attempts ?? 0;
  }

  /** Every attempt has its own fingerprint, so a click counts only for the card it was made on (ISS-5.d). */
  #seal(draft: Draft): Draft {
    return sealDraft(draft, this.#options.fingerprint, this.#attempts(draft.id));
  }

  #store(draft: Draft): Draft {
    this.#hold(draft);
    this.#options.changed?.(draft);
    return draft;
  }

  #hold(draft: Draft): Draft {
    const known = this.#entries.get(draft.id);
    this.#entries.set(draft.id, { draft, attempts: known?.attempts ?? 0 });
    return draft;
  }

  /** A hook has its own time limit. One that fails holds nothing up. */
  async #quietly(hook: ((draft: Draft) => Promise<void>) | undefined, draft: Draft): Promise<void> {
    await hook?.(draft).catch(() => undefined);
  }

  #trySave(id: string): Promise<boolean> {
    return this.#writes.save(id, this.#entries.get(id));
  }

  #forget(id: string): Promise<void> {
    return this.#writes.forget(id);
  }
}
