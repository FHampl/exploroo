/** Reads the JSON Schema a tool describes its fields with. It comes from outside, so nothing in it is trusted. */
import { entry, isRecord, type JsonObject } from "../policy/same-json.js";

const MAX_DEPTH = 12;

/** Follows references inside the same schema. */
export function resolve(schema: unknown, root: unknown, depth = 0): unknown {
  if (!isRecord(schema) || typeof schema.$ref !== "string" || depth > MAX_DEPTH) return schema;
  if (!schema.$ref.startsWith("#/")) return true;
  const found = schema.$ref
    .slice(2)
    .split("/")
    .map((part) => part.replaceAll("~1", "/").replaceAll("~0", "~"))
    .reduce<unknown>((here, name) => (isRecord(here) ? entry(here, name) : undefined), root);
  return found === undefined ? true : resolve(found, root, depth + 1);
}

/** The schema itself and every alternative it offers. */
export function alternatives(schema: unknown, root: unknown, depth = 0): JsonObject[] {
  const here = resolve(schema, root);
  if (!isRecord(here) || depth > MAX_DEPTH) return [];
  const nested = [here.anyOf, here.oneOf].flatMap((list) => (Array.isArray(list) ? list : []));
  return nested.length === 0 ? [here] : nested.flatMap((option) => alternatives(option, root, depth + 1));
}

export function typesOf(schema: JsonObject): string[] {
  const types = (Array.isArray(schema.type) ? schema.type : [schema.type]).filter(
    (type): type is string => typeof type === "string",
  );
  return schema.nullable === true ? [...types, "null"] : types;
}

/** The fixed values a field accepts, or nothing when it takes any. */
export function optionsOf(schema: unknown, root: unknown): unknown[] {
  return alternatives(schema, root)
    .flatMap((option) => (Array.isArray(option.enum) ? option.enum : "const" in option ? [option.const] : []))
    .filter((option) => option !== null);
}

export const accepts = (schema: unknown, root: unknown, type: string) =>
  alternatives(schema, root).some((option) => typesOf(option).includes(type));

export function fieldsOf(inputSchema: unknown): { properties: JsonObject; required: string[] } {
  const root = resolve(inputSchema, inputSchema);
  if (!isRecord(root)) return { properties: {}, required: [] };
  const required = Array.isArray(root.required) ? root.required : [];
  return {
    properties: isRecord(root.properties) ? root.properties : {},
    required: required.filter((name): name is string => typeof name === "string"),
  };
}
