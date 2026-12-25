/** A site is named in a change by its origin, so the place it has in the list does not matter. */
import { copyJson, isRecord } from "../policy/same-json.js";

const INDEX = /^(0|[1-9]\d{0,3})$/;

/** A place in a list by its number. Every other name in a list of sites is an origin. */
export const isIndex = (name: string) => INDEX.test(name);

const has = (origin: string) => (item: unknown) => isRecord(item) && item.origin === origin;

export function byOrigin(list: readonly unknown[], origin: string): unknown {
  return list.find(has(origin));
}

/** True for `["sites", "https://shop.example", ...]`. Saying again what is there is no change then. */
export function namesSite(path: readonly string[]): boolean {
  const [list, name] = path;
  return list === "sites" && name !== undefined && !isIndex(name);
}

/** Adds the entry, fills in the one that is there, or takes it out. Gives the problem when there is one. */
export function putByOrigin(list: unknown[], origin: string, value: unknown): string | undefined {
  if (value === null) {
    for (let at = list.length - 1; at >= 0; at--) if (has(origin)(list[at])) list.splice(at, 1);
    return undefined;
  }
  if (!isRecord(value) || (Object.hasOwn(value, "origin") && value.origin !== origin)) {
    return "the value must be this site, such as { origin, readValues }.";
  }
  const at = list.findIndex(has(origin));
  const known = list[at];
  const entry = { ...(isRecord(known) ? known : {}), ...copyJson(value), origin };
  if (at < 0) list.push(entry);
  else list[at] = entry;
  return undefined;
}
