/** The page of a logged issue in its own tracker, from the address the person gave for such pages. */
import type { IssueNames } from "../ports.js";

const NAME = /\{([a-z]+)\}/g;

/** Undefined when the tracker did not say the name that the address needs. Then its own link stays. */
export function issuePage(page: string | undefined, names: IssueNames = {}): string | undefined {
  if (page === undefined) return undefined;
  const wanted = [...page.matchAll(NAME)].map(([, name = ""]) => name);
  if (!wanted.every((name) => Object.hasOwn(names, name))) return undefined;
  const address = page.replace(NAME, (_all, name: string) => encodeURIComponent(names[name] ?? ""));
  return URL.canParse(address) ? address : undefined;
}
