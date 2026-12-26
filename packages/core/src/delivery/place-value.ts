/** Finds where the value of a wanted field goes in the call: a field of the tool, or inside the one that takes the rest. */
import type { ConnectorSettings, FieldMapping, Want } from "@exploroo/protocol";
import { entry, isRecord, type JsonObject } from "../policy/same-json.js";
import { textsOf } from "./mapping.js";
import { alternatives, fieldsOf } from "./tool-schema.js";
import { placeholdersIn } from "./values.js";

type Fields = ConnectorSettings["fields"];

export interface Chosen {
  want: Pick<Want, "field" | "name">;
  value: unknown;
  /** The value in words, for a field that takes only text. */
  label: string;
  /** What the person reads for it, when that is not the label. */
  says?: string;
}

const plain = (name: string) => name.toLowerCase().replace(/[^a-z\d]/g, "");
/** A tool may ask for the name or the id of what its tracker calls by one word: `issueTypeName` for "Issue Type". */
const ENDS = ["", "name", "id", "key"] as const;

interface Place {
  name: string;
  end: (typeof ENDS)[number];
}

function placeIn(names: readonly string[], { field, name: called }: Chosen["want"]): Place | undefined {
  if (names.includes(field)) return { name: field, end: "" };
  const wanted = [field, called].map(plain).filter(Boolean);
  for (const end of ENDS) {
    const name = names.find((one) => wanted.some((word) => plain(one) === word + end));
    if (name !== undefined) return { name, end };
  }
  return undefined;
}

/** The field that the settings already send for it, under this name or a longer one. */
export const sentAs = (fields: Fields, want: Chosen["want"]): string | undefined =>
  placeIn(Object.keys(fields), want)?.name;

/** An issue fills it by itself, so one value for every issue would be wrong. */
export function isFilledByIssue(fields: Fields, want: Chosen["want"]): boolean {
  const mapping = entry(fields, sentAs(fields, want) ?? want.field);
  return mapping !== undefined && textsOf(mapping).some((text) => placeholdersIn(text).length > 0);
}

/** A group of fields that names none, as trackers have for the fields each team adds. */
export function isOpenGroup(schema: unknown, root: unknown): boolean {
  return alternatives(schema, root).some(
    (one) =>
      one.type === "object" &&
      one.additionalProperties !== false &&
      Object.keys(isRecord(one.properties) ? one.properties : {}).length === 0,
  );
}

const LIKELY = /custom|additional|extra|other|fields/i;

/** Where the fields go that the tool does not name. Nothing when that is not clear. */
export function groupFor(inputSchema: unknown): string | undefined {
  const { properties } = fieldsOf(inputSchema);
  const open = Object.keys(properties).filter((name) => isOpenGroup(properties[name], inputSchema));
  return open.find((name) => LIKELY.test(name)) ?? (open.length === 1 ? open[0] : undefined);
}

const saysOf = ({ want, label, says = label }: Chosen) => ({
  [want.field]: `${want.name}: ${says}`.slice(0, 500),
});

function inGroup(known: FieldMapping | undefined, chosen: Chosen): FieldMapping {
  const { want, value } = chosen;
  const before = known && "value" in known && isRecord(known.value) ? known : undefined;
  return {
    ...before,
    value: { ...(before?.value as JsonObject), [want.field]: value } as Extract<
      FieldMapping,
      { value: unknown }
    >["value"],
    says: { ...before?.says, ...saysOf(chosen) },
  };
}

/** What this field takes of a chosen value: its id where it asks for one, its words where it holds only text. */
function valueFor({ name, end }: Place, { value, label }: Chosen, inputSchema: unknown): unknown {
  if (!isRecord(value)) return value;
  const part = end === "id" || end === "key" ? value[end] : undefined;
  if (typeof part === "string") return part;
  const { properties } = fieldsOf(inputSchema);
  const isText = alternatives(properties[name], inputSchema).some(({ type }) => type === "string");
  return end !== "" || isText ? label : value;
}

/** The fields that change, or nothing when no place for the value is known. */
export function placeValue(fields: Fields, chosen: Chosen, inputSchema: unknown): Fields | undefined {
  const { want } = chosen;
  const place =
    placeIn(Object.keys(fields), want) ?? placeIn(Object.keys(fieldsOf(inputSchema).properties), want);
  if (place) {
    const value = valueFor(place, chosen, inputSchema);
    const mapping: FieldMapping =
      typeof value === "string" ? { text: value } : { value: value as never, says: saysOf(chosen) };
    return { [place.name]: mapping };
  }
  // The person's own settings say it too, also when the tool cannot be read now.
  const used = Object.keys(fields).find((name) => {
    const mapping = entry(fields, name);
    return mapping !== undefined && "value" in mapping && isRecord(mapping.value);
  });
  const group = groupFor(inputSchema) ?? used;
  return group === undefined ? undefined : { [group]: inGroup(entry(fields, group), chosen) };
}
