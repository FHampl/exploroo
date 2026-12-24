/** Changes to the settings: free ones at once with an undo, guarded ones only after the person's OK (CUS-2). */
import type { AskMessage, SettingChange, ToolInput } from "@exploroo/protocol";
import type { Result, ToolAnswer } from "../ports.js";
import type { Outcome } from "../settings/book.js";
import type { ShownChange } from "../settings/history.js";
import type { Asks } from "./asks.js";
import type { Shared } from "./shared.js";
import { SAYS, TELLS } from "./words.js";

type Applied = Extract<Outcome, { status: "applied" }>;

const SAVE_WITHIN_MS = 10_000;
const LONGEST_VALUE = 80;

function shown(value: unknown): string {
  if (value === null) return "removed";
  const text = typeof value === "string" ? `"${value}"` : (JSON.stringify(value) ?? "");
  return text.length > LONGEST_VALUE ? `${text.slice(0, LONGEST_VALUE)}…` : text;
}

/** `issue › priority › improvement is now "low"`, for the reply and its undo. */
export function describeChanges(changes: readonly SettingChange[]): string {
  return changes
    .map(({ path, value }) =>
      value === null ? `${path.join(" › ")} is removed` : `${path.join(" › ")} is now ${shown(value)}`,
    )
    .join(", ");
}

export interface ChangeParts {
  asks: Asks;
  /** The settings in force are others now. Everything that depends on them follows. */
  changed(): void;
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
    if (outcome.status === "applied") {
      const saved = await this.#keep(outcome, remarkId);
      return saved.ok ? { ok: true, text: TELLS.changed } : { ok: false, text: saved.problem };
    }
    this.#parts.asks.open({ kind: "change", message: this.#card(outcome.id, input.why, outcome.changes) });
    return { ok: true, text: TELLS.needsOk };
  }

  /** The person's own change in the panel. */
  async byPerson(changes: readonly SettingChange[]): Promise<Result<undefined>> {
    const outcome = this.#shared.ports.settings.propose(changes, "person");
    if (outcome.status === "applied") return this.#keep(outcome);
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
  async #keep({ changeId, changes }: Applied, remarkId?: string): Promise<Result<undefined>> {
    const { ports, talk } = this.#shared;
    const saved = await this.#save();
    if (!saved.ok) {
      ports.settings.undo(changeId);
      return { ok: false, problem: SAYS.settings.notSaved(saved.problem) };
    }
    const what = describeChanges(changes);
    this.#made.set(changeId, { what, ...(remarkId === undefined ? {} : { remarkId }) });
    const about = remarkId === undefined ? {} : { remarkId };
    talk.exploroo({
      id: changeId,
      ...about,
      text: `${SAYS.settings.changed(what)}.`,
      undo: { changeId, what },
    });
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
