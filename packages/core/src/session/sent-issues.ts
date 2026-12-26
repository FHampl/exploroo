/** Logged issues the person opens again: can one be changed, how its tracker does that, and the one call for it (ISS-7). */
import { type Changing, type Draft, DraftText, type IssueChange } from "@exploroo/protocol";
import { visibleOnlyIn } from "../context/text.js";
import type { Approvals } from "../delivery/approvals.js";
import type { DeliveryDesk } from "../delivery/desk.js";
import { sameJson } from "../policy/same-json.js";
import type { CallOutcome, Result } from "../ports.js";
import type { Asks } from "./asks.js";
import { ChangeLearner } from "./change-learner.js";
import { ChangeMaker, type Made } from "./change-maker.js";
import { changingOf } from "./changing.js";
import type { SessionCourier } from "./courier.js";
import type { Dresser } from "./dresser.js";
import type { Changes } from "./settings-changes.js";
import type { Shared } from "./shared.js";
import { SAYS } from "./words.js";

const MOST_MAYBE = 5;

type Refused = Extract<Result<never>, { ok: false }>;

export interface SentParts {
  desk: DeliveryDesk;
  dresser: Dresser;
  courier: SessionCourier;
  approvals: Approvals;
  asks: Pick<Asks, "get">;
  changes(): Pick<Changes, "ask">;
}

const refuse = (problem: string): Refused => ({ ok: false, problem });
const DONE = { ok: true, value: undefined } as const;

export class SentIssues {
  readonly #shared: Shared;
  readonly #parts: SentParts;
  readonly #learning: ChangeLearner;
  readonly #maker: ChangeMaker;
  /** By draft, the texts of changes without a clear answer. The tracker may have one of them. */
  readonly #maybe = new Map<string, DraftText[]>();

  constructor(shared: Shared, parts: SentParts) {
    this.#shared = shared;
    this.#parts = parts;
    this.#learning = new ChangeLearner(shared, parts);
    this.#maker = new ChangeMaker(shared, parts);
  }

  changing(draft: Draft): Changing {
    const { id } = draft.destination;
    return changingOf(draft, {
      sent: this.#parts.courier.sentAs(draft.id),
      destination: this.#maker.destination(id),
      isInReport: this.#parts.courier.isInReport(draft.id),
      cannot: (connector) => this.#learning.cannot(connector),
    });
  }

  /** Looks how the tracker of this issue changes one, and asks the person before that is ever used. */
  async learn(draftId: string): Promise<Result<undefined>> {
    const draft = this.#parts.desk.get(draftId);
    if (draft?.status !== "logged") return refuse(SAYS.draft.gone);
    const { id, label } = draft.destination;
    const connector = this.#maker.destination(id);
    if (connector?.kind === "connector" && this.changing(draft).can === "ask") {
      const learned = await this.#learning.learn({ id, label, connector });
      if (!learned.ok) return learned;
    }
    this.refresh();
    // The panel waits for the issue before it lets the button be pressed again.
    this.#parts.desk.amend(draftId, {});
    return DONE;
  }

  /** The settings are others now, so what can be changed may be too. */
  refresh(): void {
    const { desk } = this.#parts;
    for (const draft of desk.drafts) {
      if (draft.status !== "logged") continue;
      const changing = this.changing(draft);
      if (!sameJson(changing, draft.changing)) desk.amend(draft.id, { changing });
    }
  }

  /** The person saved a new text. That is their yes, except where the exact call has never been shown. */
  async change(draftId: string, wanted: DraftText): Promise<Result<undefined>> {
    const draft = this.#ready(draftId);
    if (!draft.ok) return this.#kept(draftId, wanted, draft);
    const text = DraftText.safeParse(visibleOnlyIn(wanted));
    if (!text.success) return this.#kept(draftId, wanted, refuse(SAYS.change.unfit));
    if (sameJson(text.data, draft.value.text) && !this.#maybe.has(draftId)) {
      this.drop(draftId);
      return DONE;
    }
    const made = await this.#maker.make(draft.value, text.data, this.#maybe.get(draftId));
    if (!made.ok) return this.#failed(draftId, text.data, made.problem);
    if (await this.#isKnown(draft.value)) return this.#deliver(draftId, made.value);
    this.#show(draftId, made.value);
    return DONE;
  }

  /** The person saw the exact call. It is made again here, and must be the same. */
  async send(draftId: string, fingerprint: string): Promise<Result<undefined>> {
    const draft = this.#ready(draftId);
    if (!draft.ok) return draft;
    const { change } = draft.value;
    if (change?.status !== "waiting") return refuse(SAYS.change.moved);
    const made = await this.#maker.make(draft.value, change.text, this.#maybe.get(draftId));
    if (!made.ok) return this.#failed(draftId, change.text, made.problem);
    if (this.#print(draftId, made.value) === fingerprint) return this.#deliver(draftId, made.value);
    this.#show(draftId, made.value, SAYS.change.moved);
    return DONE;
  }

  drop(draftId: string): void {
    const draft = this.#parts.desk.get(draftId);
    if (draft?.change?.status !== "sending") this.#tell(draftId, undefined);
  }

  #ready(draftId: string): Result<Draft> {
    const draft = this.#parts.desk.get(draftId);
    if (draft?.status !== "logged") return refuse(SAYS.draft.gone);
    if (draft.change?.status === "sending") return refuse(SAYS.change.busy);
    const changing = this.changing(draft);
    return changing.can === "yes" ? { ok: true, value: draft } : refuse(changing.why ?? SAYS.change.gone);
  }

  /** Only a tracker has a call to look at. In a file the issue itself is what is seen. */
  async #isKnown(draft: Draft): Promise<boolean> {
    const how = this.#maker.how(draft);
    return how === undefined || this.#parts.dresser.wasChangedAt(draft.destination.id, how);
  }

  async #deliver(draftId: string, made: Made): Promise<Result<undefined>> {
    // Read again: what took time meanwhile may have let another change go first.
    const ready = this.#ready(draftId);
    if (!ready.ok) return ready;
    const draft = ready.value;
    const { text, preview, stays } = made;
    this.#tell(draftId, { status: "sending", text, preview, stays });
    const outcome = await this.#call({ ...draft, text }, made);
    if (outcome.status === "unknown")
      this.#maybe.set(draftId, [...(this.#maybe.get(draftId) ?? []), text].slice(-MOST_MAYBE));
    if (outcome.status !== "done") {
      this.#tell(draftId, {
        status: outcome.status === "refused" ? "failed" : "unknown",
        text,
        preview,
        stays,
        problem: outcome.problem.slice(0, 1000),
      });
      return DONE;
    }
    const how = this.#maker.how(draft);
    if (how) await this.#parts.dresser.noteChanged(draft.destination.id, how);
    this.#maybe.delete(draftId);
    const change = { status: "done", text, preview, stays } as const;
    // What stands in a file now is this text. For a tracker the first call stays what it was.
    this.#parts.desk.amend(draftId, { text, change, ...(how ? {} : { preview }) });
    return DONE;
  }

  async #call(draft: Draft, { fields, preview }: Made): Promise<CallOutcome> {
    const { approvals, courier } = this.#parts;
    const { id } = draft.destination;
    const connector = this.#maker.destination(id);
    if (connector?.kind !== "connector")
      return courier.rewrite(draft, approvals.change(draft, preview, draft.id));
    const issue = this.#maker.issueOf(draft, connector);
    if (!connector.changes || !fields || issue === undefined)
      return { status: "refused", problem: SAYS.change.gone };
    const call = { destinationId: id, settings: connector, tool: connector.changes.tool, fields };
    return courier.connect({ ...call, isChange: true }, approvals.change(draft, preview, String(issue)));
  }

  #show(draftId: string, made: Made, problem?: string): void {
    const { text, preview, stays } = made;
    const fingerprint = this.#print(draftId, made);
    this.#tell(draftId, {
      status: "waiting",
      text,
      preview,
      stays,
      fingerprint,
      ...(problem && { problem }),
    });
  }

  /** What the person typed stays on the issue, unless an earlier change of it is still on its way. */
  #kept(draftId: string, wanted: DraftText, why: Refused): Result<undefined> {
    const draft = this.#parts.desk.get(draftId);
    const isFree = draft?.status === "logged" && draft.change?.status !== "sending";
    return isFree ? this.#failed(draftId, wanted, why.problem) : why;
  }

  #failed(draftId: string, text: DraftText, problem: string): Result<undefined> {
    this.#tell(draftId, { status: "failed", text, stays: [], problem: problem.slice(0, 1000) });
    return DONE;
  }

  #tell(draftId: string, change: IssueChange | undefined): void {
    this.#parts.desk.amend(draftId, { change });
  }

  #print = (draftId: string, { preview }: Made) => this.#shared.ports.fingerprint(`${draftId}\n${preview}`);
}
