/** One value for each kind of issue, as a single value that holds `{kind}` with the tracker's words for it. */
import type { Kind } from "@exploroo/protocol";
import { isRecord, sameJson } from "../policy/same-json.js";

export type ByKind = Readonly<Record<Kind, unknown>>;

export interface Joined {
  value: unknown;
  /** Empty when all kinds have the same value. */
  translate: Record<string, string>;
}

const KINDS = ["bug", "improvement", "question"] as const;

const each = (values: ByKind, part: (value: unknown) => unknown): ByKind => ({
  bug: part(values.bug),
  improvement: part(values.improvement),
  question: part(values.question),
});

/** Undefined when they differ in more than one text, because one `{kind}` cannot say both. */
export function joinKinds(values: ByKind): Joined | undefined {
  let translate: Record<string, string> = {};
  let isClear = true;
  const join = (parts: ByKind): unknown => {
    const { bug } = parts;
    const all = KINDS.map((kind) => parts[kind]);
    if (all.every((one) => sameJson(one, bug))) return bug;
    if (isRecord(bug) && all.every((one) => isRecord(one) && sameJson(Object.keys(one), Object.keys(bug))))
      return Object.fromEntries(
        Object.keys(bug).map((name) => [name, join(each(parts, (one) => (one as typeof bug)[name]))]),
      );
    if (Array.isArray(bug) && all.every((one) => Array.isArray(one) && one.length === bug.length))
      return bug.map((_, place) => join(each(parts, (one) => (one as unknown[])[place])));
    const words = Object.fromEntries(KINDS.map((kind) => [kind, String(parts[kind])]));
    const isNew = Object.keys(translate).length === 0;
    isClear &&= all.every((one) => typeof one === "string") && (isNew || sameJson(translate, words));
    translate = words;
    return "{kind}";
  };
  const value = join(values);
  return isClear ? { value, translate } : undefined;
}
