/** Holds the settings in force. Every change passes the gate and the schema, and can be undone. */
import { SettingChange, type Settings } from "@exploroo/protocol";
import { z } from "zod";
import type { PolicyGate } from "../policy/gate.js";
import type { Author } from "../policy/requests.js";
import { copyJson, type JsonObject, sameJson } from "../policy/same-json.js";
import type { Clock, Result } from "../ports.js";
import { namesSite } from "./by-origin.js";
import { valueAt, withChanges } from "./edit.js";
import { History, type PastChange, type ShownChange } from "./history.js";
import { narrow, type ProjectFile, readProject } from "./narrow.js";
import { defaultSettings, explain, parseJson, pollutedPath, readSettings } from "./read.js";

/** `unchanged`: a site named by its origin is already as asked. Nothing was noted, and nothing is to undo. */
export type Outcome =
  | { status: "applied"; changeId: string; changes: ShownChange[] }
  | { status: "unchanged" }
  | { status: "needs-approval"; id: string; changes: ShownChange[] }
  | { status: "refused"; problem: string };

export interface BookOptions {
  gate: Pick<PolicyGate, "decide">;
  clock: Clock;
}

const Changes = z.array(SettingChange).min(1).max(20);
const MAX_WAITING = 20;

const refused = (problem: string): Outcome => ({ status: "refused", problem });

function frozen<T>(value: T): T {
  if (typeof value === "object" && value !== null) {
    for (const inner of Object.values(value)) frozen(inner);
    Object.freeze(value);
  }
  return value;
}

const NONE_IN_USE =
  "No settings of yours are in use, so your sites and masks are not known and no session starts until the file is right.";

export class SettingsBook {
  readonly #options: BookOptions;
  readonly #history = new History();
  readonly #waiting = new Map<string, ShownChange[]>();
  #file: JsonObject = {};
  #own: Settings = defaultSettings();
  #current: Settings = frozen(defaultSettings());
  #project: { folder: string; file: ProjectFile } | undefined;
  #broken: string | undefined;
  #hasGood = false;
  #mistake = "Your settings are not loaded yet.";

  constructor(options: BookOptions) {
    this.#options = options;
  }

  /** What is in force: your file, the built-in entries, and a trusted project on top. */
  get current(): Settings {
    return this.#current;
  }

  /** What belongs in your settings file. Write it after every applied change and undo. */
  get file(): JsonObject {
    return copyJson(this.#file);
  }

  get history(): PastChange[] {
    return this.#history.list();
  }

  /**
   * False until one `load` has succeeded. Until then the built-in settings are in force, without your sites and
   * without your masks, so no session may start on them.
   */
  get hasGood(): boolean {
    return this.#hasGood;
  }

  /** Where the file is wrong now, in words for the person. */
  get mistake(): string {
    return this.#mistake;
  }

  /** Text or parsed JSON. A broken file changes nothing: the last good settings stay in use, when there are any. */
  load(raw: unknown): Result<Settings> {
    const json = parseJson(raw);
    const read = json.ok ? readSettings(json.value) : json;
    if (!json.ok || !read.ok) {
      this.#mistake = `Your settings file has a mistake at ${read.ok ? "" : read.problem}`;
      this.#broken = `${this.#mistake} ${this.#hasGood ? "The last good settings stay in use." : NONE_IN_USE}`;
      return { ok: false, problem: this.#broken, fix: "Correct the file and save it again." };
    }
    this.#hasGood = true;
    this.#broken = undefined;
    this.#use(json.value, read.value);
    return { ok: true, value: this.#current };
  }

  /** Has an effect only while `folder` is among your trusted folders. */
  loadProject(folder: string, raw: unknown): Result<{ trusted: boolean; ignored: string[] }> {
    const read = readProject(raw);
    this.#project = read.ok ? { folder, file: read.value } : undefined;
    this.#refresh();
    if (!read.ok) {
      return { ok: false, problem: `The project's settings are not used. Mistake at ${read.problem}` };
    }
    return { ok: true, value: { trusted: this.#trusts(folder), ignored: read.value.ignored } };
  }

  propose(changes: readonly SettingChange[], by: Author): Outcome {
    if (pollutedPath(changes))
      return refused("The change holds a name that is not allowed. Nothing was changed.");
    const parsed = Changes.safeParse(changes);
    if (!parsed.success) return refused(`This is not a list of changes. ${explain(parsed.error)}`);
    const verdict = this.#options.gate.decide({ kind: "settings-change", by, changes: parsed.data });
    if (verdict.verdict === "deny") return refused(verdict.why);
    const next = this.#tryOut(parsed.data);
    if (!next.ok) return refused(next.problem);
    const isSame = parsed.data.every(({ path }) => namesSite(path)) && sameJson(next.value.own, this.#own);
    if (isSame) return { status: "unchanged" };
    if (verdict.verdict === "allow") return this.#apply(parsed.data, by);
    if (this.#waiting.size >= MAX_WAITING) {
      return refused("Too many changes are waiting already. Answer those first.");
    }
    const id = this.#options.clock.id("ask");
    const shown = this.#withBefore(parsed.data);
    this.#waiting.set(id, shown);
    return { status: "needs-approval", id, changes: shown };
  }

  /** Call only for the person's own click or key press. */
  approve(id: string): Outcome {
    const waiting = this.#waiting.get(id);
    this.#waiting.delete(id);
    if (!waiting) return refused("This change is no longer waiting. Nothing was changed.");
    const moved = waiting.find(({ path, before }) => !sameJson(valueAt(this.#own, path), before));
    if (moved) {
      return refused(`${moved.path.join(".")} was changed since you were asked. Ask for the change again.`);
    }
    const changes = waiting.map(({ path, value }) => ({ path, value }));
    const verdict = this.#options.gate.decide({ kind: "settings-change", by: "person", changes });
    return verdict.verdict === "allow" ? this.#apply(changes, "ai") : refused(verdict.why);
  }

  decline(id: string): boolean {
    return this.#waiting.delete(id);
  }

  /** Only the person undoes. */
  undo(changeId: string): Result<Settings> {
    if (this.#broken) return { ok: false, problem: this.#broken };
    const back = this.#history.without(changeId, this.#file, this.#own);
    if (!back.ok) return back;
    const read = readSettings(back.value);
    if (!read.ok) return { ok: false, problem: `Undoing this no longer fits. ${read.problem}` };
    this.#history.markUndone(changeId);
    this.#use(copyJson(back.value), read.value);
    return { ok: true, value: this.#current };
  }

  #trusts(folder: string): boolean {
    return this.#own.trustedFolders.includes(folder);
  }

  #use(file: JsonObject, own: Settings): void {
    this.#file = file;
    this.#own = own;
    this.#refresh();
  }

  #refresh(): void {
    const project = this.#project;
    const trusted = project !== undefined && this.#trusts(project.folder);
    this.#current = frozen(copyJson(narrow(this.#own, project?.file.settings, trusted)));
  }

  #withBefore(changes: readonly SettingChange[]): ShownChange[] {
    return changes.map((change) => {
      const before = valueAt(this.#own, change.path);
      return before === undefined ? change : { ...change, before: copyJson(before) };
    });
  }

  #tryOut(changes: readonly SettingChange[]): Result<{ file: JsonObject; own: Settings }> {
    // Writing now would overwrite what the person is in the middle of correcting.
    if (this.#broken) return { ok: false, problem: this.#broken };
    const file = withChanges(this.#file, this.#own, changes);
    if (!file.ok) return file;
    const own = readSettings(file.value);
    return own.ok ? { ok: true, value: { file: file.value, own: own.value } } : own;
  }

  #apply(changes: readonly SettingChange[], by: Author): Outcome {
    const next = this.#tryOut(changes);
    if (!next.ok) return refused(next.problem);
    const id = this.#options.clock.id("change");
    const shown = this.#withBefore(changes);
    const at = this.#options.clock.now();
    const files = { fileBefore: this.#file, fileAfter: next.value.file };
    this.#history.add({ id, at, by, changes: shown, undone: false, ...files });
    this.#use(next.value.file, next.value.own);
    return { status: "applied", changeId: id, changes: copyJson(shown) };
  }
}
