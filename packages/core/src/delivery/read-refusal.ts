/** Reads what a tracker answered when it did not take an issue: which fields it wants, and what it accepts there. */
import type { Want } from "@exploroo/protocol";
import { visibleOnly } from "../context/text.js";
import { isRecord, type JsonObject } from "../policy/same-json.js";

export type ReadWant = Omit<Want, "canFill">;

export interface ReadRefusal {
  /** In plain words, without the data around them. */
  says: string;
  wants: ReadWant[];
}

const MOST_WANTS = 20;
const MOST_OPTIONS = 200;
const MAX_DEPTH = 12;
const MAX_SAYS = 600;

/** The names that trackers give to these things, best first. */
const FIELD = ["field", "fieldId", "path", "param", "parameter", "property", "loc", "pointer"];
const NAME = ["name", "fieldName", "label", "title", "displayName"];
const REASON = ["reason", "message", "msg", "error", "description", "detail"];
const OPTIONS = ["allowedValues", "allowed_values", "allowed", "options", "choices", "validValues", "enum"];
const LABEL = ["value", "name", "label", "displayName", "title", "key", "id"];
const GROUPS = ["errors", "fieldErrors", "field_errors"];
const SAID = ["message", "errorMessages", "messages", "error", "errors", "detail", "reason"];

const short = (text: string, most: number) => {
  const clean = visibleOnly(text).replace(/\s+/g, " ").trim();
  return clean.length > most ? `${clean.slice(0, most - 1)}…` : clean;
};

function textAt(from: JsonObject, names: readonly string[]): string | undefined {
  for (const name of names) {
    const found = Object.hasOwn(from, name) ? from[name] : undefined;
    if (typeof found === "string" && found.trim()) return found;
  }
  return undefined;
}

/** Data inside a sentence, as in `Bad Request. {"errors": …}`. */
function dataIn(text: string): unknown {
  const starts = [text.indexOf("{"), text.indexOf("[")].filter((at) => at >= 0).sort((a, b) => a - b);
  for (const from of starts) {
    const to = text.lastIndexOf(text[from] === "{" ? "}" : "]");
    try {
      return JSON.parse(text.slice(from, to + 1));
    } catch {
      // Not data from here. The other bracket may begin some.
    }
  }
  return undefined;
}

/** The last word of a path to a field, or the word itself. */
function lastWord(name: string, found: unknown): string | undefined {
  const last = Array.isArray(found) ? found.findLast((part) => typeof part === "string") : found;
  if (typeof last !== "string") return undefined;
  // The address of the request, and no field.
  if (name === "path" && last === found && last.startsWith("/")) return undefined;
  const word = last.trim().split(/[/.]/).findLast(Boolean);
  return word && word.length <= 200 ? word : undefined;
}

function fieldOf(item: JsonObject): string | undefined {
  for (const name of FIELD) {
    const word = Object.hasOwn(item, name) ? lastWord(name, item[name]) : undefined;
    if (word) return word;
  }
  return undefined;
}

function optionOf(raw: unknown): Want["options"][number] | undefined {
  if (typeof raw === "string" || typeof raw === "number")
    return { label: short(String(raw), 200), value: raw };
  if (!isRecord(raw)) return undefined;
  const { id } = raw;
  const label = textAt(raw, LABEL) ?? (typeof id === "number" ? String(id) : undefined);
  if (label === undefined) return undefined;
  const isNamed = typeof id === "string" || typeof id === "number";
  // The id alone names it for good. Everything else about it may change.
  return { label: short(label, 200), value: isNamed ? { id } : (raw as Want["options"][number]["value"]) };
}

function optionsOf(item: JsonObject): Want["options"] {
  const list = OPTIONS.map((name) => item[name]).find(Array.isArray) ?? [];
  return list.flatMap((raw: unknown) => optionOf(raw) ?? []).slice(0, MOST_OPTIONS);
}

function takesOf(item: JsonObject): Want["takes"] {
  const shape = [item.expectedShape, item.schema, item.expected].find(isRecord);
  const type = shape?.type ?? item.type;
  if (type === "array") return "list";
  return type === "number" || type === "integer" ? "number" : "text";
}

function wantOf(item: JsonObject): ReadWant | undefined {
  const field = fieldOf(item);
  const reason = textAt(item, REASON);
  if (field === undefined || (reason === undefined && optionsOf(item).length === 0)) return undefined;
  const name = short(textAt(item, NAME) ?? field, 200);
  return { field, name, reason: short(reason ?? "", 500), options: optionsOf(item), takes: takesOf(item) };
}

/** `{"errors": {"title": "is missing"}}`, or a list of such sentences. */
function wantsInGroup(group: unknown): ReadWant[] {
  if (!isRecord(group)) return [];
  return Object.entries(group).flatMap(([field, said]) => {
    const reason = Array.isArray(said) ? said.find((one) => typeof one === "string") : said;
    if (typeof reason !== "string" || !field || field.length > 200) return [];
    return [{ field, name: field, reason: short(reason, 500), options: [], takes: "text" as const }];
  });
}

/** Two reports of one field become one: the one that says more wins, and the name for people is kept. */
function join(known: ReadWant | undefined, found: ReadWant): ReadWant {
  if (!known) return found;
  const [more, less] = found.options.length > known.options.length ? [found, known] : [known, found];
  const name = more.name === more.field ? less.name : more.name;
  return { ...more, name, reason: more.reason || less.reason };
}

class Reading {
  readonly wants = new Map<string, ReadWant>();
  readonly said: string[] = [];

  visit(value: unknown, depth = 0): void {
    if (depth > MAX_DEPTH) return;
    if (typeof value === "string") this.#text(value, depth);
    else if (Array.isArray(value)) for (const item of value) this.visit(item, depth + 1);
    else if (isRecord(value)) this.#record(value, depth);
  }

  #text(text: string, depth: number): void {
    const data = dataIn(text);
    if (data !== undefined) this.visit(data, depth + 1);
  }

  #record(record: JsonObject, depth: number): void {
    const want = wantOf(record);
    const groups = GROUPS.flatMap((name) => wantsInGroup(record[name]));
    for (const one of [...(want ? [want] : []), ...groups]) {
      if (this.wants.size < MOST_WANTS || this.wants.has(one.field))
        this.wants.set(one.field, join(this.wants.get(one.field), one));
    }
    for (const name of SAID) this.#hear(record[name]);
    for (const inner of Object.values(record)) this.visit(inner, depth + 1);
  }

  #hear(said: unknown): void {
    for (const one of Array.isArray(said) ? said : [said]) {
      const text = typeof one === "string" ? short(one.split(/[{[]/)[0] ?? "", MAX_SAYS) : "";
      if (text.length > 3 && !this.said.includes(text)) this.said.push(text);
    }
  }
}

const isSentence = (text: string) => (/[.!?…]$/.test(text) ? text : `${text}.`);

/** "Service area is required", also where the tracker says only "Required". */
function sentence({ name, reason }: ReadWant): string {
  if (!reason) return isSentence(`${name} does not fit`);
  return isSentence(reason.toLowerCase().includes(name.toLowerCase()) ? reason : `${name}: ${reason}`);
}

export function readRefusal(answer: string): ReadRefusal {
  const reading = new Reading();
  reading.visit(answer);
  const wants = [...reading.wants.values()];
  if (wants.length > 0) return { wants, says: short(wants.map(sentence).join(" "), MAX_SAYS) };
  const [first] = reading.said;
  const outside = dataIn(answer) === undefined ? answer : (answer.split(/[{[]/)[0] ?? "");
  const says = first ?? short(outside, MAX_SAYS);
  return { wants, says: says ? isSentence(says) : "" };
}
