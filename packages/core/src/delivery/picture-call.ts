/** Fills the two calls that bring one picture to an issue, and reads the link out of the answer to the first. */
import type { FieldMapping, PictureSettings } from "@exploroo/protocol";
import { isRecord, type JsonObject } from "../policy/same-json.js";
import type { Picture, Result } from "../ports.js";
import { withTexts } from "./mapping.js";

export interface PictureFacts {
  name: string;
  type: Picture["format"];
  /** In bytes. */
  size: number;
  issue: string | number;
}

/** Where the file goes. The address is as good as a key, so it never gets into a text for the person or the log. */
export interface UploadLink {
  address: string;
  headers: Record<string, string>;
}

type Fields = Record<string, unknown>;

/** An answer is searched only this far, and one value of it may be only this long. */
const MAX_DEPTH = 5;
const MAX_OBJECTS = 1000;
const MAX_VALUE = 20_000;
const MAX_HEADERS = 30;
const squeeze = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");
/** `attachments` takes what an answer calls `attachment`. */
const single = (name: string) => squeeze(name).replace(/s$/, "");

/** All objects of an answer, the outermost first. */
function objectsIn(answer: unknown): JsonObject[] {
  const found: JsonObject[] = [];
  let level: unknown[] = [answer];
  for (let depth = 0; depth < MAX_DEPTH && level.length > 0; depth++) {
    const objects = level.flat().filter(isRecord).slice(0, MAX_OBJECTS);
    for (const one of objects) found.push(one);
    level = objects.flatMap((one) => Object.values(one)).slice(0, MAX_OBJECTS);
  }
  return found.slice(0, MAX_OBJECTS);
}

/** Short enough to hand on, and without the upload link, which is as good as a key. */
function mayBeHandedOn(value: unknown, link: string | undefined): boolean {
  try {
    const text = JSON.stringify(value);
    return (
      text.length <= MAX_VALUE && (link === undefined || !text.includes(JSON.stringify(link).slice(1, -1)))
    );
  } catch {
    // Nested too deep to be written down.
    return false;
  }
}

function named(answer: unknown, name: string): unknown {
  const link = linkIn(answer)?.address;
  for (const same of [squeeze, single]) {
    for (const object of objectsIn(answer)) {
      const key = Object.keys(object).find((one) => same(one) === same(name));
      const value = key === undefined ? null : object[key];
      if (value !== null && mayBeHandedOn(value, link)) return value;
    }
  }
  return undefined;
}

const ALONE = /^\{([^{}]+)\}$/;

function fillOne(mapping: FieldMapping, facts: PictureFacts, answer: unknown): Result<unknown> {
  let missing: string | undefined;
  const fill = (text: string): unknown => {
    const name = ALONE.exec(text)?.[1];
    if (name === undefined) return text;
    if (Object.hasOwn(facts, name)) return facts[name as keyof PictureFacts];
    const found = name.startsWith("answer.") ? named(answer, name.slice("answer.".length)) : undefined;
    if (found === undefined) missing = name;
    return found;
  };
  const value = "text" in mapping ? fill(mapping.text) : withTexts(mapping.value, fill);
  if (missing === undefined) return { ok: true, value };
  return { ok: false, problem: `Its answer does not hold ${missing.replace("answer.", "")}.` };
}

function fillAll(fields: Record<string, FieldMapping>, facts: PictureFacts, answer: unknown): Result<Fields> {
  const filled: Fields = {};
  for (const [name, mapping] of Object.entries(fields)) {
    const one = fillOne(mapping, facts, answer);
    if (!one.ok) return one;
    filled[name] = one.value;
  }
  return { ok: true, value: filled };
}

export const startFields = ({ start }: PictureSettings, facts: PictureFacts): Result<Fields> =>
  fillAll(start.fields, facts, undefined);

export function finishFields(
  { finish }: PictureSettings,
  facts: PictureFacts,
  answer: unknown,
): Result<Fields> {
  const filled = fillAll(finish.fields, facts, answer);
  return filled.ok ? { ok: true, value: { ...filled.value, [finish.issue]: facts.issue } } : filled;
}

const LINKS = ["uploadurl", "signedurl", "presignedurl", "puturl", "signeduploadurl", "presigneduploadurl"];
const INSIDE = ["uploadrequest", "upload", "request"];
/** What storage asks for beside a file. Anything else could tell the receiver to do more than take one. */
const FILE_HEADERS =
  /^(content-(type|md5|disposition|encoding|language)|cache-control|if-none-match|x-(amz|goog|ms|oss|cos)-[a-z0-9-]+)$/i;
const MAX_HEADER = 2000;

/** The object with the link, and the link. */
function linkIn(answer: unknown): { beside: JsonObject; address: string } | undefined {
  for (const object of objectsIn(answer)) {
    for (const [key, value] of Object.entries(object)) {
      if (LINKS.includes(squeeze(key)) && typeof value === "string")
        return { beside: object, address: value };
      const isInside = INSIDE.includes(squeeze(key)) && isRecord(value) && typeof value.url === "string";
      if (isInside) return { beside: value, address: String(value.url) };
    }
  }
  return undefined;
}

/** As an object, or as a list of `{ key, value }` or `{ name, value }`. */
function headersIn(headers: unknown): [string, string][] {
  const pairs = Array.isArray(headers)
    ? headers.filter(isRecord).map((one) => [one.key ?? one.name, one.value])
    : Object.entries(isRecord(headers) ? headers : {});
  return pairs
    .filter((pair): pair is [string, string] => pair.every((part) => typeof part === "string"))
    .filter(([name, value]) => FILE_HEADERS.test(name) && value.length <= MAX_HEADER)
    .slice(0, MAX_HEADERS);
}

/** Only for a link that takes the plain file with a PUT. */
export function uploadLink(answer: unknown, { type }: Pick<PictureFacts, "type">): Result<UploadLink> {
  const found = linkIn(answer);
  if (!found) return { ok: false, problem: "Its answer holds no link to send the picture to." };
  const { beside, address } = found;
  const isPut = typeof beside.method !== "string" || beside.method.toUpperCase() === "PUT";
  if (!isPut || isRecord(beside.fields) || isRecord(beside.formData))
    return { ok: false, problem: "Its link wants the picture in a way that Exploroo does not know." };
  const headers = headersIn(beside.headers);
  const hasType = headers.some(([name]) => name.toLowerCase() === "content-type");
  return {
    ok: true,
    value: { address, headers: Object.fromEntries(hasType ? headers : [["Content-Type", type], ...headers]) },
  };
}

/** Stands under the exact call of a draft, so the approval covers what follows it. */
export const picturesNote = ({ start, finish }: PictureSettings, amount: number): string =>
  `\n\nOnce it is logged, ${amount === 1 ? "its picture is" : `its ${amount} pictures are`} uploaded with ${start.tool} and ${finish.tool}.`;

/** A tracker may repeat a link with its signature in what it says. Nothing of it is for the panel. */
export const withoutLinks = (text: string): string => text.replace(/https?:\/\/\S+/gi, "(a link)");
