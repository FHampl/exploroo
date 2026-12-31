/** Changes to the settings: free ones at once with an undo, guarded ones only after the person's OK (CUS-2). */
import type { AskMessage, SettingChange, ToolInput } from "@exploroo/protocol";
import { visibleOnly } from "../context/text.js";
import type { Result, ToolAnswer } from "../ports.js";
import type { Outcome } from "../settings/book.js";
import type { ShownChange } from "../settings/history.js";
import type { Asks } from "./asks.js";
import type { Shared } from "./shared.js";
import { SAYS, TELLS } from "./words.js";

type Applied = Extract<Outcome, { status: "applied" }>;
/** How an applied change is told: beside which remark, and in which words. */
type Told = { remarkId?: string; words?: ChangeWords };

const SAVE_WITHIN_MS = 10_000;
const isPlain = (value: unknown) => ["string", "number", "boolean"].includes(typeof value);

/** A plain value in words. A group of fields gives nothing: its content is long, and not for every reader. */
/** Plain values are named whole: a person who can take a change back must be able to read all of it. */
function shown(value: unknown): string | undefined {
  if (typeof value === "string") return `"${visibleOnly(value)}"`;
  if (isPlain(value)) return String(value);
  if (!Array.isArray(value) || !value.every(isPlain)) return undefined;
  return value.length === 0 ? "empty" : visibleOnly(value.join(", "));
}

function describe({ path, value, before }: ShownChange): string {
  const where = path.join(" › ");
  if (value === null) return `${where} is removed`;
  const plain = shown(value);
  if (plain !== undefined) return `${where} is now ${plain}`;
  return before === undefined ? `${where} is added` : `${where} is changed`;
}

/** `issue › priority › improvement is now "low"`, for the reply and its undo. */
export function describeChanges(changes: readonly ShownChange[]): string {
  return changes.map(describe).join(", ");
}

/** Said in place of the list of changes, where one sentence tells it better. */
export interface ChangeWords {
  said: string;
  /** For the undo: what is taken back. */
  what: string;
}

export interface ChangeParts {
  asks: Asks;
  /** The settings in force are others now. Everything that depends on them follows. */
  changed(): void;
  /** The person asked for what is already so. They get an answer all the same. */
  same(): void;
}

export class Changes {
  readonly #shared: Shared;
  readonly #parts: ChangeParts;
  /** What each change did, in words, for the reply that takes its place after an undo. */
  readonly #made = new Map<string, { what: string; remarkId?: string }>();

  constructor(shared: Shared, parts: ChangeParts) {
    this.#shared = shared;
    this.#parts = parts;
  }

  /** `propose_settings_change`. The gate decides: at once, only with the person's OK, or not at all. */
  async propose(input: ToolInput<"propose_settings_change">, remarkId: string): Promise<ToolAnswer> {
    const outcome = this.#shared.ports.settings.propose(input.changes, "ai");
    if (outcome.status === "refused") return { ok: false, text: outcome.problem };
    if (outcome.status === "unchanged") return { ok: true, text: TELLS.unchanged };
    if (outcome.status === "applied") {
      const saved = await this.#keep(outcome, { remarkId });
      return saved.ok ? { ok: true, text: TELLS.changed } : { ok: false, text: saved.problem };
    }
    this.#parts.asks.open({ kind: "change", message: this.#card(outcome.id, input.why, outcome.changes) });
    return { ok: true, text: TELLS.needsOk };
  }

  /** Something was found out for the person and needs their yes. The gate decides as if the AI had proposed it. Gives the id of the card. */
  ask(changes: readonly SettingChange[], { title, why }: { title: string; why: string }): Result<string> {
    const outcome = this.#shared.ports.settings.propose(changes, "ai");
    if (outcome.status !== "needs-approval")
      return { ok: false, problem: outcome.status === "refused" ? outcome.problem : SAYS.settings.askGone };
    const message = { ...this.#card(outcome.id, why, outcome.changes), title, isFound: true as const };
    this.#parts.asks.open({ kind: "change", message });
    return { ok: true, value: outcome.id };
  }

  /** The person's own change in the panel. */
  async byPerson(changes: readonly SettingChange[], words?: ChangeWords): Promise<Result<undefined>> {
    const outcome = this.#shared.ports.settings.propose(changes, "person");
    if (outcome.status === "applied") return this.#keep(outcome, words ? { words } : {});
    if (outcome.status === "unchanged") {
      this.#parts.same();
      return { ok: true, value: undefined };
    }
    return { ok: false, problem: outcome.status === "refused" ? outcome.problem : SAYS.settings.askGone };
  }

  /** The person's click on an approval card. */
  async answer(askId: string, allow: boolean): Promise<void> {
    const { ports } = this.#shared;
    if (!this.#parts.asks.close(askId)) return;
    if (!allow) return void ports.settings.decline(askId);
    const outcome = ports.settings.approve(askId);
    const kept = outcome.status === "applied" ? await this.#keep(outcome) : undefined;
    if (kept?.ok) return;
    const refused = outcome.status === "refused" ? outcome.problem : SAYS.settings.askGone;
    this.#shared.talk.exploroo({ id: ports.clock.id("reply"), text: kept?.problem ?? refused });
  }

  async undo(changeId: string): Promise<void> {
    const { ports, talk } = this.#shared;
    const made = this.#made.get(changeId);
    const what = made?.what ?? "";
    const about = made?.remarkId === undefined ? {} : { remarkId: made.remarkId };
    const back = ports.settings.undo(changeId);
    if (!back.ok) {
      // The change stays, and so does its undo, with the reason beside it.
      talk.exploroo({
        id: changeId,
        ...about,
        text: `${SAYS.settings.changed(what)}. ${back.problem}`,
        undo: { changeId, what },
      });
      return;
    }
    const saved = await this.#save();
    const note = saved.ok ? "" : ` ${SAYS.settings.undoNotSaved(saved.problem)}`;
    talk.exploroo({ id: changeId, ...about, text: `${SAYS.settings.takenBack(what)}.${note}` });
    this.#made.delete(changeId);
    this.#parts.changed();
  }

  /** Writes the file. A change that cannot be written is taken back, so memory and disk agree. */
  async #keep({ changeId, changes }: Applied, told: Told = {}): Promise<Result<undefined>> {
    const { ports, talk } = this.#shared;
    const saved = await this.#save();
    if (!saved.ok) {
      ports.settings.undo(changeId);
      return { ok: false, problem: SAYS.settings.notSaved(saved.problem) };
    }
    const what = told.words?.what ?? describeChanges(changes);
    const about = told.remarkId === undefined ? {} : { remarkId: told.remarkId };
    this.#made.set(changeId, { what, ...about });
    const text = told.words?.said ?? `${SAYS.settings.changed(what)}.`;
    talk.exploroo({ id: changeId, ...about, text, undo: { changeId, what } });
    this.#parts.changed();
    return { ok: true, value: undefined };
  }

  #save(): Promise<Result<undefined>> {
    const { guard, ports } = this.#shared;
    const late: Result<undefined> = { ok: false, problem: "The disk did not answer." };
    return guard.within("settings.save", SAVE_WITHIN_MS, () => ports.saveSettings(ports.settings.file), late);
  }

  #card(id: string, why: string, changes: readonly ShownChange[]): AskMessage {
    return {
      type: "ask",
      id,
      kind: "change",
      title: SAYS.settings.askTitle(changes.length),
      why,
      open: true,
      changes: changes.map(({ path, value, before }) => ({ path, value, before: before ?? null })),
    };
  }
}
