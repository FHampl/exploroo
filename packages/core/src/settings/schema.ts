/** The published JSON Schema of the settings file, and the way along it. */
import { Settings } from "@exploroo/protocol";
import { z } from "zod";
import { isRecord, type JsonObject } from "../policy/same-json.js";
import { isIndex } from "./by-origin.js";

const own = z.toJSONSchema(Settings, { io: "input" }) as JsonObject;

const SITES =
  'The sites Exploroo may see. In a change, name a site by its origin, not by its place in the list: the path ["sites", "https://shop.example"] with { "origin": "https://shop.example", "readValues": false } adds it or fills it in, ["sites", "https://shop.example", "readValues"] sets that one field, and null in place of the value takes the site out.';

/** For editors. `$schema` in the file is allowed, so an editor can find this. */
export function jsonSchema(): JsonObject {
  const copy = JSON.parse(JSON.stringify(own)) as JsonObject;
  const properties = isRecord(copy.properties) ? copy.properties : {};
  const sites = isRecord(properties.sites)
    ? { ...properties.sites, description: SITES }
    : { description: SITES };
  const all = { $schema: { type: "string" }, ...properties, sites };
  return { ...copy, title: "Exploroo settings", properties: all };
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

const hasOrigin = (schema: JsonObject) =>
  isRecord(schema.properties) && Object.hasOwn(schema.properties, "origin");

/** A list takes a number. A list of things with an origin, the sites, takes the origin as well. */
function inList(items: unknown, name: string): unknown[] {
  if (!isRecord(items)) return [];
  return isIndex(name) || variants(items).some(hasOrigin) ? [items] : [];
}

function step(schema: JsonObject, name: string): unknown[] {
  if (isRecord(schema.properties) && Object.hasOwn(schema.properties, name)) return [schema.properties[name]];
  if (isRecord(schema.additionalProperties) && takesName(schema, name)) return [schema.additionalProperties];
  return inList(schema.items, name);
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
