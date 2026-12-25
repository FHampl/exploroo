/** Puts single changes into the raw settings file, leaving everything else as the person wrote it. */
import type { SettingChange } from "@exploroo/protocol";
import { copyJson, isRecord, type JsonObject } from "../policy/same-json.js";
import type { Result } from "../ports.js";
import { byOrigin, isIndex, putByOrigin } from "./by-origin.js";
import { isKnownPath } from "./schema.js";

type Container = JsonObject | unknown[];

const isContainer = (value: unknown): value is Container => isRecord(value) || Array.isArray(value);

/** In a list, a name that is no number is the origin of the entry that is meant. */
const isNamed = (container: unknown, name: string): container is unknown[] =>
  Array.isArray(container) && !isIndex(name);

function read(container: unknown, name: string): unknown {
  if (isNamed(container, name)) return byOrigin(container, name);
  if (!isContainer(container) || !Object.hasOwn(container, name)) return undefined;
  return (container as JsonObject)[name];
}

export function valueAt(root: unknown, path: readonly string[]): unknown {
  return path.reduce(read, root);
}

/** Built-in AIs and destinations stay built in: only the entry you change is written to your file. */
const MAPS_WITH_BUILT_INS = new Set(["ais", "destinations"]);

/** What a part that is missing in the file starts from. */
function seed(known: unknown, path: readonly string[]): Container {
  const value = valueAt(known, path);
  if (!isContainer(value) || MAPS_WITH_BUILT_INS.has(path.join("."))) return {};
  return copyJson(value);
}

function remove(container: Container, name: string): boolean {
  if (!Object.hasOwn(container, name)) return false;
  if (Array.isArray(container)) container.splice(Number(name), 1);
  else delete container[name];
  return true;
}

/** Goes to where the last name of the path lives, and makes the parts of the file that are missing on the way. */
function containerOf(root: JsonObject, known: unknown, path: readonly string[]): Container | undefined {
  let here: Container = root;
  for (const [depth, name] of path.slice(0, -1).entries()) {
    const found = read(here, name);
    if (isNamed(here, name)) {
      // An entry named by its origin is there or it is not: nothing is made up for it.
      if (!isContainer(found)) return undefined;
      here = found;
      continue;
    }
    const next = isContainer(found) ? found : seed(known, path.slice(0, depth + 1));
    (here as JsonObject)[name] = next;
    here = next;
  }
  return here;
}

function apply(root: JsonObject, known: unknown, change: SettingChange): string | undefined {
  const where = change.path.join(".");
  const last = change.path.at(-1);
  if (last === undefined || !isKnownPath(change.path)) return `${where}: there is no such setting.`;
  const here = containerOf(root, known, change.path);
  if (!here) return `${where}: this site is not in your list.`;
  if (isNamed(here, last)) {
    const problem = putByOrigin(here, last, change.value);
    return problem === undefined ? undefined : `${where}: ${problem}`;
  }
  if (change.value === null)
    return remove(here, last) ? undefined : `${where}: there is nothing of yours to remove.`;
  if (Array.isArray(here) && Number(last) > here.length) return `${where}: the list is not that long.`;
  (here as JsonObject)[last] = copyJson(change.value);
  return undefined;
}

/** `known` is what is in force from this file, defaults included. The given file is never touched. */
export function withChanges(
  file: JsonObject,
  known: unknown,
  changes: readonly SettingChange[],
): Result<JsonObject> {
  const next = copyJson(file);
  for (const change of changes) {
    const problem = apply(next, known, change);
    if (problem) return { ok: false, problem };
  }
  return { ok: true, value: next };
}
