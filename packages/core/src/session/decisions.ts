/** What the person decided in the panel, each taken to the part that carries it out. */
import type { Decision } from "@exploroo/protocol";
import type { Result } from "../ports.js";
import type { Parts } from "./assemble.js";
import { showPicture } from "./shown-pictures.js";
import { SAYS } from "./words.js";

type Choice<A extends Decision["action"]> = Extract<Decision, { action: A }>;
type Refusal = Extract<Result<never>, { ok: false }>;

function draftsOf(decision: Decision): string[] {
  if (decision.action === "approve") return decision.drafts.map(({ id }) => id);
  if (decision.action === "merge") return decision.draftIds;
  const isAboutOne = [
    "edit",
    "fill",
    "change-issue",
    "send-change",
    "learn-changes",
    "send-pictures",
  ].includes(decision.action);
  return isAboutOne && "draftId" in decision ? [decision.draftId] : [];
}

export class Decisions {
  readonly #parts: Parts;

  constructor(parts: Parts) {
    this.#parts = parts;
  }

  /** Begins at once. What takes time goes on behind, and its failure stops nothing else. */
  take(decision: Decision): void {
    const { shared } = this.#parts;
    const isSafe =
      shared.ports.settings.hasGood ||
      ["dismiss", "forget", "open", "show-pictures", "see-picture", "drop-change", "pass"].includes(
        decision.action,
      );
    if (isSafe) shared.guard.run(`decision.${decision.action}`, () => this.#carryOut(decision));
    else this.#noSettings(decision);
  }

  /**
   * Only the built-in settings are in force. Nothing is sent, drafted or changed on them as if they were the
   * person's: the destination and the masks would be wrong. Throwing something away needs no settings.
   */
  #noSettings(decision: Decision): void {
    const { shared, desk, state } = this.#parts;
    // The panel waits for these before it lets the buttons be pressed again.
    for (const draft of draftsOf(decision).flatMap((id) => desk.get(id) ?? []))
      shared.send({ type: "draft", draft });
    shared.talk.exploroo({
      id: shared.ports.clock.id("reply"),
      text: SAYS.session.noSettings(shared.ports.settings.mistake),
    });
    state.resend();
  }

  async #carryOut(decision: Decision): Promise<unknown> {
    const { changes, remarks, health, state } = this.#parts;
    switch (decision.action) {
      case "approve":
        return this.#approve(decision);
      case "edit":
        return this.#edit(decision);
      case "merge":
        return this.#merge(decision);
      case "dismiss":
        return this.#dismiss(decision);
      case "pass":
        return this.#parts.orders.passed(decision.why);
      case "answer":
        return this.#answer(decision);
      case "change":
        return this.#change(decision);
      case "undo":
        return (await this.#parts.drafts.undo(decision.changeId)) || changes.undo(decision.changeId);
      case "retry":
        return remarks.retry(decision.remarkId);
      case "forget":
        return remarks.forget(decision.remarkId);
      case "open":
        return this.#open(decision);
      case "show-pictures":
        return this.#showPictures(decision);
      case "see-picture":
        return showPicture(this.#parts.shared, this.#parts.desk.get(decision.draftId), decision.pictureId);
      case "change-issue":
        return this.#changed(decision.draftId, this.#parts.sent.change(decision.draftId, decision.text));
      case "send-change":
        return this.#changed(decision.draftId, this.#parts.sent.send(decision.draftId, decision.fingerprint));
      case "drop-change":
        return this.#parts.sent.drop(decision.draftId);
      case "learn-changes":
        return this.#changed(decision.draftId, this.#parts.sent.learn(decision.draftId));
      case "send-pictures":
        return this.#changed(decision.draftId, this.#parts.uploads.send(decision.draftId));
      case "fill":
        return this.#fill(decision);
      case "test-destination":
        return this.#test();
      case "find-trackers":
        return this.#parts.trackers.find();
      case "read-tracker":
        return this.#parts.trackers.read(decision.from);
      case "install-voice":
        health.installVoice();
        // The panel waits for a state before it lets the button be pressed again.
        return state.resend();
    }
  }

  /** SEC-4: only this decision of the person sends, and only the text it was given for. */
  async #approve({ drafts, spoken }: Choice<"approve">): Promise<void> {
    if (spoken) this.#parts.orders.obeyed();
    const results = await this.#parts.desk.approveAll(drafts);
    results.forEach((result, index) => {
      const id = drafts[index]?.id;
      if (!result.ok && id !== undefined) this.#refused(id, result);
    });
    if (spoken) this.#parts.orders.approved(results);
  }

  async #edit({ draftId, text }: Choice<"edit">): Promise<void> {
    const edited = await this.#parts.drafts.edit(draftId, text);
    if (edited.ok) return;
    const problem = edited.draft ? SAYS.draft.notStored : SAYS.draft.notChanged(edited.problem);
    this.#refused(draftId, { ok: false, problem });
  }

  async #fill({ draftId, values }: Choice<"fill">): Promise<void> {
    const draft = this.#parts.desk.get(draftId);
    const filled = draft
      ? await this.#parts.refusals.fill(draft, values)
      : ({ ok: false, problem: SAYS.draft.gone } as const);
    if (!filled.ok) this.#refused(draftId, filled);
  }

  async #test(): Promise<void> {
    const { shared, journey, drafts } = this.#parts;
    const put = await drafts.test({ origin: journey.origin ?? "", address: "", title: "" });
    if (!put.ok) shared.talk.exploroo({ id: shared.ports.clock.id("reply"), text: put.problem });
  }

  async #merge({ draftIds }: Choice<"merge">): Promise<void> {
    const { shared, desk, drafts } = this.#parts;
    const merged = await drafts.merge(draftIds);
    if (merged.ok) return;
    for (const draft of draftIds.flatMap((id) => desk.get(id) ?? [])) shared.send({ type: "draft", draft });
    shared.talk.exploroo({ id: shared.ports.clock.id("reply"), text: merged.problem });
  }

  async #dismiss({ draftIds, spoken }: Choice<"dismiss">): Promise<void> {
    if (spoken) this.#parts.orders.obeyed();
    let done = 0;
    for (const id of draftIds) {
      const dismissed = await this.#parts.drafts.dismiss(id);
      if (dismissed.ok) done += 1;
      else this.#refused(id, dismissed);
    }
    if (spoken) this.#parts.orders.dismissed(done);
  }

  async #answer({ askId, allow }: Choice<"answer">): Promise<void> {
    const { shared, asks, changes, plugins, remarks } = this.#parts;
    const ask = asks.get(askId);
    if (ask?.kind === "change") {
      await changes.answer(askId, allow);
      return this.#parts.uploads.settle();
    }
    if (ask?.kind === "plugin") return plugins.answer(askId, allow);
    if (ask?.kind !== "question") return;
    // A question is answered in words. "No" means: go on without an answer.
    if (allow) shared.send(ask.message);
    else remarks.skip(askId);
  }

  async #change({ changes }: Choice<"change">): Promise<void> {
    const { shared } = this.#parts;
    const changed = await this.#parts.changes.byPerson(changes);
    if (!changed.ok) shared.talk.exploroo({ id: shared.ports.clock.id("reply"), text: changed.problem });
  }

  /** What came of a change is told on the issue itself. This is for one that did not get that far. */
  async #changed(draftId: string, work: Promise<Result<undefined>>): Promise<void> {
    const done = await work;
    if (!done.ok) this.#refused(draftId, done);
  }

  /** Only a logged draft's own file opens. A web address is the browser's to open. */
  async #open({ draftId }: Choice<"open">): Promise<void> {
    const { shared, desk } = this.#parts;
    const draft = desk.get(draftId);
    if (draft?.status !== "logged" || !draft.link || /^https?:/i.test(draft.link)) return;
    this.#opened(await shared.ports.openFile(draft.link));
  }

  async #showPictures({ draftId }: Choice<"show-pictures">): Promise<void> {
    const { shared, desk } = this.#parts;
    const folder = desk.get(draftId)?.picturesIn;
    if (folder) this.#opened(await shared.ports.leftPictures.show(folder));
  }

  #opened(opened: Result<undefined>): void {
    if (opened.ok) return;
    const { shared } = this.#parts;
    const text = [opened.problem, opened.fix].filter(Boolean).join(" ");
    shared.talk.exploroo({ id: shared.ports.clock.id("reply"), text });
  }

  /**
   * Says why nothing happened, and shows the draft again so the panel stops waiting for it.
   * A draft that left is shown as dismissed, for a panel that did not hear of it.
   */
  #refused(draftId: string, { problem, fix }: Refusal): void {
    const { shared, desk, drafts } = this.#parts;
    const draft = desk.get(draftId) ?? drafts.lastKnown(draftId);
    // A delivery that failed is told on the draft itself.
    if (draft?.problem === problem) return;
    if (draft) shared.send({ type: "draft", draft });
    shared.talk.exploroo({
      id: shared.ports.clock.id("reply"),
      text: [problem, fix].filter(Boolean).join(" "),
    });
  }
}
