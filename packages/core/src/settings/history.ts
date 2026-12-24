/** Remembers the last changes to the settings file and takes one back exactly. */
import type { SettingChange } from "@exploroo/protocol";
import type { Author } from "../policy/requests.js";
import { type JsonObject, sameJson } from "../policy/same-json.js";
import type { Result } from "../ports.js";
import { valueAt, withChanges } from "./edit.js";

const KEPT = 50;

/** `before` is missing when nothing was set there. */
export type ShownChange = SettingChange & { before?: unknown };

export interface PastChange {
  id: string;
  at: number;
  by: Author;
  changes: ShownChange[];
  undone: boolean;
}

interface Kept extends PastChange {
  fileBefore: JsonObject;
  fileAfter: JsonObject;
}

export class History {
  #kept: Kept[] = [];

  add(change: Kept): void {
    this.#kept = [...this.#kept, change].slice(-KEPT);
  }

  list(): PastChange[] {
    return this.#kept.map(({ fileBefore: _before, fileAfter: _after, ...shown }) => shown);
  }

  /** The file as it was. When other things changed since, only the values of this change go back. */
  without(id: string, file: JsonObject, known: unknown): Result<JsonObject> {
    const past = this.#kept.find((change) => change.id === id);
    if (!past) return { ok: false, problem: "This change is too old to undo. Set the value again instead." };
    if (past.undone) return { ok: false, problem: "This change was already undone." };
    if (sameJson(file, past.fileAfter)) return { ok: true, value: past.fileBefore };
    const touched = past.changes.find(
      ({ path }) => !sameJson(valueAt(file, path), valueAt(past.fileAfter, path)),
    );
    if (touched) {
      const problem = `${touched.path.join(".")} was changed again since then. Undo the later change first.`;
      return { ok: false, problem };
    }
    const back = [...past.changes].reverse().map(({ path, before }) => ({ path, value: before ?? null }));
    return withChanges(file, known, back as SettingChange[]);
  }

  markUndone(id: string): void {
    const past = this.#kept.find((change) => change.id === id);
    if (past) past.undone = true;
  }
}
