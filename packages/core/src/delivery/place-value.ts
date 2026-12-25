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
  /** The value in words. */
  label: string;
}

/** An issue fills it by itself, so one value for every issue would be wrong. */
export function isFilledByIssue(fields: Fields, name: string): boolean {
  const mapping = entry(fields, name);
  return mapping !== undefined && textsOf(mapping).some((text) => placeholdersIn(text).length > 0);
}

/** A group of fields that names none, as trackers have for the fields each team adds. */
function isOpenGroup(schema: unknown, root: unknown): boolean {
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

function inGroup(known: FieldMapping | undefined, { want, value, label }: Chosen): FieldMapping {
  const before = known && "value" in known && isRecord(known.value) ? known : undefined;
  return {
    ...before,
    value: { ...(before?.value as JsonObject), [want.field]: value } as Extract<
      FieldMapping,
      { value: unknown }
    >["value"],
    says: { ...before?.says, [want.field]: `${want.name}: ${label}`.slice(0, 500) },
  };
}

/** The fields that change, or nothing when no place for the value is known. */
export function placeValue(fields: Fields, chosen: Chosen, inputSchema: unknown): Fields | undefined {
  const { want, value, label } = chosen;
  const isNamed = entry(fields, want.field) !== undefined;
  if (isNamed || Object.hasOwn(fieldsOf(inputSchema).properties, want.field)) {
    const mapping: FieldMapping =
      typeof value === "string"
        ? { text: value }
        : { value: value as never, says: { [want.field]: label.slice(0, 500) } };
    return { [want.field]: mapping };
  }
  // The person's own settings say it too, also when the tool cannot be read now.
  const used = Object.keys(fields).find((name) => {
    const mapping = entry(fields, name);
    return mapping !== undefined && "value" in mapping && isRecord(mapping.value);
  });
  const group = groupFor(inputSchema) ?? used;
  return group === undefined ? undefined : { [group]: inGroup(entry(fields, group), chosen) };
}
