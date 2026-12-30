/** The exact call that a draft becomes, as a few lines a person reads at a glance. The whole of it stays one press away. */
import { visible } from "./safe.js";

export interface CallLine {
  name: string;
  value: string;
  /** Characters that the line leaves out. */
  more: number;
}

const LONGEST = 120;
type Group = Record<string, unknown>;
/** What a tracker calls a value that is only a number to it: `{ field_7: "Service area: Billing" }`. */
export type Says = Readonly<Record<string, string>>;

const isGroup = (value: unknown): value is Group =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** `issueTypeName` and `issue_type` are names for programs. */
function readable(name: string): string {
  const words = visible(name)
    .replace(/([a-z\d])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim();
  return words === "" ? name : words.charAt(0).toUpperCase() + words.slice(1).toLowerCase();
}

/** On one line. The headings of a longer text become the words before a colon. */
const flat = (text: string) =>
  text
    .replace(/(?:^|\n)\s*#{1,6} +(.+)/g, " $1:")
    .replace(/\s+/g, " ")
    .trim();

/** Cut between words, so that nothing reads as another word. */
function line(name: string, value: unknown): CallLine {
  const text = flat(visible(typeof value === "string" ? value : JSON.stringify(value)));
  if (text.length <= LONGEST) return { name, value: text, more: 0 };
  const start = text.slice(0, LONGEST).replace(/\s+\S*$/, "");
  return { name, value: `${start} …`, more: text.length - start.length };
}

const isPlainList = (value: unknown): value is unknown[] =>
  Array.isArray(value) && value.every((one) => typeof one !== "object");

/** The name and the value as the tracker's own list had them when the person chose. */
function saidFor(field: string, says: Says): CallLine | undefined {
  const said = Object.hasOwn(says, field) ? says[field] : undefined;
  const [, name, value] = /^(.+?): (.+)$/s.exec(said ?? "") ?? [];
  return name && value ? line(visible(name), value) : undefined;
}

function linesOf(fields: Group, says: Says, within = ""): CallLine[] {
  return Object.entries(fields).flatMap(([field, value]) => {
    const said = saidFor(field, says);
    if (said) return said;
    const label = within ? `${within}, ${readable(field)}` : readable(field);
    if (isGroup(value) && Object.keys(value).length > 0) return linesOf(value, says, label);
    return line(label, isPlainList(value) ? value.join(", ") : value);
  });
}

/** The braces of the fields stand at the start of a line only where they begin and end: a text has its line breaks escaped. */
const END = "\n}\n\n";

/** What the hub says under a call, such as that its pictures follow. */
export function noteUnder(preview: string): string {
  const at = preview.indexOf(END);
  return at < 0 ? "" : preview.slice(at + END.length);
}

/** `undefined` for what is no call, such as the text of a file, and for a call too long to be shown whole. */
export function readCall(preview: string, says: Says = {}): CallLine[] | undefined {
  const at = preview.indexOf("\n{");
  if (at < 1 || preview.slice(0, at).includes("\n")) return undefined;
  try {
    const end = preview.indexOf(END);
    const fields: unknown = JSON.parse(preview.slice(at + 1, end < 0 ? undefined : end + 2));
    return isGroup(fields) ? linesOf(fields, says) : undefined;
  } catch {
    return undefined;
  }
}
