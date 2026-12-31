/** The page of a logged issue in its own tracker, from the address the person gave for such pages. */
import type { CallOutcome, IssueNames } from "../ports.js";

const NAME = /\{([a-z]+)\}/g;

/** Undefined when the tracker did not say the name that the address needs. Then its own link stays. */
export function issuePage(page: string | undefined, names: IssueNames = {}): string | undefined {
  if (page === undefined) return undefined;
  const wanted = [...page.matchAll(NAME)].map(([, name = ""]) => name);
  if (!wanted.every((name) => Object.hasOwn(names, name))) return undefined;
  try {
    const address = page.replace(NAME, (_all, name: string) => encodeURIComponent(names[name] ?? ""));
    // A name such as `..` would lead to another page there.
    return wanted.some((name) => /^\.*$/.test(String(names[name]))) ? undefined : new URL(address) && address;
  } catch {
    // Half a character, or not an address after all. The issue is logged, whatever its name looks like.
    return undefined;
  }
}

/** With a page elsewhere than the link, the link leads to a copy, and a number in it is the copy's own. */
export function namesFrom(
  { issue, said, link }: Extract<CallOutcome, { status: "done" }>,
  page: string | undefined,
): IssueNames | undefined {
  const isCopy = page !== undefined && link !== undefined && URL.parse(link)?.host !== URL.parse(page)?.host;
  return isCopy ? said : issue;
}
