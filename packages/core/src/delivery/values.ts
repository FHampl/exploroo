/** What each placeholder stands for, once as plain text for a field and once as Markdown for a layout. */
import type { Draft, Kind, PictureInfo, Trouble } from "@exploroo/protocol";
import { PICTURE_FOLDER } from "../policy/files.js";
import { entry } from "../policy/same-json.js";
import { code, inline, oneLine, prose, quote } from "./markdown.js";

export const PLACEHOLDERS = [
  "title",
  "kind",
  "happened",
  "expected",
  "steps",
  "address",
  "page",
  "element",
  "errors",
  "words",
  "priority",
  "labels",
] as const;
export type Placeholder = (typeof PLACEHOLDERS)[number];
export type Values = Record<Placeholder, string>;

/** Errors named one by one. A page in trouble can produce hundreds. */
export const MAX_ERRORS = 10;
const MAX_ERROR_TEXT = 300;

type Write = (text: string) => string;

function clip(text: string): string {
  const letters = [...oneLine(text)];
  return letters.length > MAX_ERROR_TEXT
    ? `${letters.slice(0, MAX_ERROR_TEXT).join("")}...`
    : letters.join("");
}

const TROUBLE_NAMES = { console: "Console error", uncaught: "Uncaught error", request: "Failed request" };

function errorLine(trouble: Trouble, write: Write): string {
  const call = [trouble.method, trouble.address].filter(Boolean).join(" ");
  const answer = trouble.status === undefined ? "" : ` answered ${trouble.status}`;
  const about = trouble.kind === "request" && call ? ` ${write(clip(call))}${answer}` : "";
  return `- ${TROUBLE_NAMES[trouble.kind]}${about}: ${write(clip(trouble.message))}`;
}

function errorList(draft: Draft, write: Write): string {
  const lines = draft.trouble.slice(-MAX_ERRORS).map((trouble) => errorLine(trouble, write));
  const more = draft.trouble.length - lines.length;
  return [...lines, ...(more > 0 ? [`- and ${more} earlier`] : [])].join("\n");
}

function elements(draft: Draft, write: Write): string {
  return draft.words
    .flatMap(({ marks }) => marks)
    .map(({ number, target }) => {
      const name = target.name ? ` "${target.name}"` : "";
      const selector = target.selector ? ` (${write(target.selector)})` : "";
      return `[${number}] ${write(`${target.role}${name}`)}${selector}`;
    })
    .join(", ");
}

const numbered = (steps: readonly string[], write: Write) =>
  steps
    .map((step) => oneLine(step).replace(/^\d{1,3}[.)]\s+/, ""))
    .filter((step) => step !== "")
    .map((step, index) => `${index + 1}. ${write(step)}`)
    .join("\n");

export function plainValues(draft: Draft): Values {
  const { text, place, words } = draft;
  return {
    title: text.title,
    kind: text.kind,
    happened: text.happened,
    expected: text.expected,
    steps: numbered(text.steps, oneLine),
    address: place.address,
    page: place.title,
    element: elements(draft, oneLine),
    errors: errorList(draft, oneLine),
    words: words.map((said) => said.text).join("\n\n"),
    priority: text.priority,
    labels: text.labels.join(", "),
  };
}

export function markdownValues(draft: Draft, names?: Readonly<Record<Kind, string>>): Values {
  const { text, place, words } = draft;
  return {
    title: inline(text.title),
    kind: inline(names?.[text.kind] ?? text.kind),
    happened: prose(text.happened),
    expected: prose(text.expected),
    steps: numbered(text.steps, inline),
    address: code(place.address),
    page: code(place.title),
    element: elements(draft, code),
    errors: errorList(draft, code),
    words: words.map((said) => quote(said.text)).join("\n\n"),
    priority: text.priority,
    labels: text.labels.map(inline).join(", "),
  };
}

/** Where a picture lies, seen from the Markdown file. The hub writes it to the same place. */
export function picturePath({ id, format }: Pick<PictureInfo, "id" | "format">): string {
  const name = id.replace(/[^A-Za-z0-9_-]/g, "-");
  return `${PICTURE_FOLDER}/${name || "picture"}.${format === "image/png" ? "png" : "jpg"}`;
}

const PLACEHOLDER = /\{([A-Za-z][A-Za-z_]*)\}/g;

export const placeholdersIn = (text: string) =>
  [...text.matchAll(PLACEHOLDER)].map((found) => found[1] ?? "");

export function unknownPlaceholder(text: string, known: readonly string[]): string | undefined {
  const wrong = placeholdersIn(text).find((name) => !known.includes(name));
  if (wrong === undefined) return undefined;
  return `There is no placeholder {${wrong}}. You can use ${known.map((name) => `{${name}}`).join(", ")}.`;
}

/** Fills each placeholder once. A line whose placeholders are all empty is left out. */
export function fillText(text: string, values: Readonly<Record<string, string>>): string {
  const lines = text.split(/\r?\n/).flatMap((line) => {
    const names = placeholdersIn(line);
    if (names.length > 0 && names.every((name) => !entry(values, name))) return [];
    return [line.replace(PLACEHOLDER, (_whole, name: string) => entry(values, name) ?? "")];
  });
  return lines.join("\n");
}
