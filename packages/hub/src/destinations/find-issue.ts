/** Finds what a tracker calls the issue it has just made, without knowing any tracker. A wrong name would change another issue. */
import type { IssueNames } from "@exploroo/core";

const NAMES: Readonly<Record<string, string>> = {
  id: "id",
  issueid: "id",
  ticketid: "id",
  taskid: "id",
  key: "key",
  issuekey: "key",
  number: "number",
  issuenumber: "number",
  iid: "iid",
  gid: "gid",
  identifier: "identifier",
};
/** What an answer may be wrapped in. An id anywhere else belongs to something else, such as the project. */
const WRAPS = ["result", "structuredContent", "data", "issue", "ticket", "task", "item"];
const MAX_NAME = 200;
const MAX_WRAPS = 4;
const KEY = /^[A-Z][A-Z0-9_]{0,30}-[0-9]{1,10}$/;

type Fields = Record<string, unknown>;
const isFields = (value: unknown): value is Fields =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function namesIn(answer: Fields): IssueNames | undefined {
  const found = Object.entries(answer).flatMap(([field, value]): [string, string | number][] => {
    const name = NAMES[field.toLowerCase().replace(/[^a-z]/g, "")];
    const isPlain = Number.isSafeInteger(value) || (typeof value === "string" && value !== "");
    if (!name || !isPlain || String(value).length > MAX_NAME) return [];
    return [[name, value as string | number]];
  });
  return found.length > 0 ? Object.fromEntries(found) : undefined;
}

function namesOf(answer: unknown): IssueNames | undefined {
  let here = answer;
  for (let depth = 0; depth <= MAX_WRAPS && isFields(here); depth++) {
    const fields: Fields = here;
    const names = namesIn(fields);
    if (names) return names;
    const inner = WRAPS.filter((wrap) => isFields(fields[wrap]));
    // Two of them, and nobody can say which one is the issue.
    here = inner.length === 1 ? fields[inner[0] ?? ""] : undefined;
  }
  return undefined;
}

function asJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** `…/browse/ABC-7` and `…/issues/7` name the issue as well. */
function namesInLink(link: string | undefined): IssueNames | undefined {
  const last =
    URL.parse(link ?? "")
      ?.pathname.split("/")
      .findLast(Boolean) ?? "";
  if (KEY.test(last)) return { key: last };
  return /^[0-9]{1,15}$/.test(last) ? { number: Number(last) } : undefined;
}

/**
 * `said` leaves out what only the link says. It can lead to a copy of the issue elsewhere, and then its number is not
 * the tracker's own.
 */
export function findIssue(
  structured: unknown,
  texts: readonly string[],
  link: string | undefined,
): { issue?: IssueNames; said?: IssueNames } {
  const said = [structured, ...texts.map(asJson)].map(namesOf).find(Boolean);
  const inLink = namesInLink(link);
  if (!said && !inLink) return {};
  return { issue: { ...inLink, ...said }, ...(said && { said }) };
}
