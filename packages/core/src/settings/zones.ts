/** Which settings the AI may change by itself. Fixed in code, so no setting can move the line. */
import { isKnownPath } from "./schema.js";

export type Zone = "free" | "guarded" | "unknown";

const FREE: readonly (readonly string[])[] = [
  ["issue", "words"],
  ["issue", "priority"],
  ["issue", "labels"],
  ["reply"],
  ["speech", "voice"],
];

/**
 * Everything that is not on the free list needs your OK. `unknown` is treated like `guarded`.
 * `issue.habits` and `issue.template` are guarded: they are words to every later AI and in every later issue.
 */
export function zoneOf(path: readonly string[]): Zone {
  if (!isKnownPath(path)) return "unknown";
  return FREE.some((free) => free.every((name, index) => path[index] === name)) ? "free" : "guarded";
}
