/** The published JSON Schema of the settings file, and the way along it. */
import { Settings } from "@exploroo/protocol";
import { z } from "zod";
import { isRecord, type JsonObject } from "../policy/same-json.js";

const own = z.toJSONSchema(Settings, { io: "input" }) as JsonObject;

/** For editors. `$schema` in the file is allowed, so an editor can find this. */
export function jsonSchema(): JsonObject {
  const copy = JSON.parse(JSON.stringify(own)) as JsonObject;
  const properties = isRecord(copy.properties) ? copy.properties : {};
  return { ...copy, title: "Exploroo settings", properties: { $schema: { type: "string" }, ...properties } };
}

const POLLUTING = new Set(["__proto__", "constructor", "prototype"]);

export const isPolluting = (name: string) => POLLUTING.has(name);

function variants(schema: unknown): JsonObject[] {
  if (!isRecord(schema)) return [];
  const nested = [schema.anyOf, schema.oneOf, schema.allOf].flatMap((list) =>
    Array.isArray(list) ? list : [],
  );
  return [schema, ...nested.flatMap(variants)];
}

function takesName(schema: JsonObject, name: string): boolean {
  const pattern = isRecord(schema.propertyNames) ? schema.propertyNames.pattern : undefined;
  return typeof pattern !== "string" || new RegExp(pattern).test(name);
}

function step(schema: JsonObject, name: string): unknown[] {
  if (isRecord(schema.properties) && Object.hasOwn(schema.properties, name)) return [schema.properties[name]];
  if (isRecord(schema.additionalProperties) && takesName(schema, name)) return [schema.additionalProperties];
  return isRecord(schema.items) && /^(0|[1-9]\d{0,3})$/.test(name) ? [schema.items] : [];
}

/** True when the settings can hold something at this path. */
export function isKnownPath(path: readonly string[]): boolean {
  let here: unknown[] = [own];
  for (const name of path) {
    if (isPolluting(name)) return false;
    here = here.flatMap(variants).flatMap((schema) => step(schema, name));
  }
  return path.length > 0 && here.length > 0;
}
