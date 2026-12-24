/** Checks the filled fields against the tool's own schema, and names the field that does not fit. */
import { entry, isRecord, type JsonObject, sameJson } from "../policy/same-json.js";
import type { Result } from "../ports.js";
import { resolve, typesOf } from "./tool-schema.js";

type Problem = string | undefined;
interface Spot {
  /** The field in words, such as `labels, item 2`. */
  name: string;
  root: unknown;
  depth: number;
}

const MAX_DEPTH = 30;
const TYPE_WORDS: Readonly<Record<string, string>> = {
  string: "text",
  number: "a number",
  integer: "a whole number",
  boolean: "yes or no",
  array: "a list",
  object: "a group of fields",
  null: "nothing",
};

function isOfType(value: unknown, type: string): boolean {
  if (type === "array") return Array.isArray(value);
  if (type === "object") return isRecord(value);
  if (type === "null") return value === null;
  if (type === "integer") return Number.isInteger(value);
  if (type === "number") return Number.isFinite(value);
  return typeof value === type;
}

function first<T>(items: readonly T[], check: (item: T, index: number) => Problem): Problem {
  for (const [index, item] of items.entries()) {
    const problem = check(item, index);
    if (problem) return problem;
  }
  return undefined;
}

const list = (options: readonly unknown[]) =>
  `${options.slice(0, 12).map(String).join(", ")}${options.length > 12 ? " and others" : ""}`;

function checkValue(value: unknown, schema: JsonObject, { name }: Spot): Problem {
  const types = typesOf(schema);
  if (types.length > 0 && !types.some((type) => isOfType(value, type))) {
    return `${name} must be ${types.map((type) => entry(TYPE_WORDS, type) ?? type).join(" or ")}.`;
  }
  if (value === null && schema.nullable === true) return undefined;
  const options = Array.isArray(schema.enum) ? schema.enum : "const" in schema ? [schema.const] : undefined;
  if (options && !options.some((option) => sameJson(option, value)))
    return `${name} must be one of: ${list(options)}.`;
  return undefined;
}

function matches(text: string, pattern: string): boolean {
  try {
    return new RegExp(pattern, "u").test(text);
  } catch {
    // A pattern this language cannot read is the tracker's to check.
    return true;
  }
}

function checkText(value: unknown, schema: JsonObject, { name }: Spot): Problem {
  if (typeof value !== "string") return undefined;
  const length = [...value].length;
  const { minLength, maxLength, pattern } = schema;
  if (typeof minLength === "number" && length < minLength) {
    return length === 0 ? `${name} is empty.` : `${name} needs at least ${minLength} characters.`;
  }
  if (typeof maxLength === "number" && length > maxLength) {
    return `${name} has ${length} characters, and only ${maxLength} fit.`;
  }
  return typeof pattern === "string" && !matches(value, pattern)
    ? `${name} does not have the form the connector asks for (${pattern}).`
    : undefined;
}

function checkSize(value: unknown, schema: JsonObject, { name }: Spot): Problem {
  const amount = Array.isArray(value) ? value.length : value;
  if (typeof amount !== "number") return undefined;
  const [low, high] = Array.isArray(value)
    ? [schema.minItems, schema.maxItems]
    : [schema.minimum, schema.maximum];
  if (typeof low === "number" && amount < low) return `${name} must be at least ${low}.`;
  if (typeof high === "number" && amount > high) return `${name} must be at most ${high}.`;
  return undefined;
}

function checkItems(value: unknown, schema: JsonObject, spot: Spot): Problem {
  if (!Array.isArray(value) || schema.items === undefined) return undefined;
  return first(value, (item, index) =>
    check(item, schema.items, within(spot, `${spot.name}, item ${index + 1},`)),
  );
}

function checkObject(value: unknown, schema: JsonObject, spot: Spot): Problem {
  if (!isRecord(value)) return undefined;
  const properties = isRecord(schema.properties) ? schema.properties : {};
  const required = Array.isArray(schema.required) ? schema.required : [];
  const inner = (name: string) => (spot.name === "" ? `The field ${name}` : `${spot.name} field ${name}`);
  const missing = required.find((name) => typeof name === "string" && !Object.hasOwn(value, name));
  if (missing !== undefined) return `${inner(String(missing))} is required, and nothing fills it.`;
  return first(Object.keys(value), (name) => {
    if (Object.hasOwn(properties, name))
      return check(value[name], properties[name], within(spot, inner(name)));
    if (schema.additionalProperties === false)
      return `${inner(name)} does not exist in the connector's tool.`;
    return check(value[name], schema.additionalProperties ?? true, within(spot, inner(name)));
  });
}

const within = (spot: Spot, name: string): Spot => ({ ...spot, name, depth: spot.depth + 1 });

function checkChoices(value: unknown, schema: JsonObject, spot: Spot): Problem {
  if (Array.isArray(schema.allOf)) {
    const problem = first(schema.allOf, (part) => check(value, part, within(spot, spot.name)));
    if (problem) return problem;
  }
  for (const choices of [schema.anyOf, schema.oneOf]) {
    if (!Array.isArray(choices) || choices.length === 0) continue;
    const problems = choices.map((choice) => check(value, choice, within(spot, spot.name)));
    if (!problems.every((problem) => problem !== undefined)) continue;
    const fixed = choices.filter((choice) => isRecord(choice) && "const" in choice);
    if (fixed.length > 0) return `${spot.name} must be one of: ${list(fixed.map((choice) => choice.const))}.`;
    return problems[0];
  }
  return undefined;
}

function check(value: unknown, unresolved: unknown, spot: Spot): Problem {
  if (spot.depth > MAX_DEPTH) return `${spot.name || "The tool"} is described in too many layers to check.`;
  const schema = resolve(unresolved, spot.root);
  if (schema === false) return `${spot.name} is not allowed.`;
  if (!isRecord(schema)) return undefined;
  return first([checkValue, checkText, checkSize, checkItems, checkObject, checkChoices], (part) =>
    part(value, schema, spot),
  );
}

/** Nothing leaves before this says yes (ISS-1.b). */
export function checkFields(
  fields: Record<string, unknown>,
  inputSchema: unknown,
): Result<Record<string, unknown>> {
  const problem = check(fields, inputSchema, { name: "", root: inputSchema, depth: 0 });
  if (!problem) return { ok: true, value: fields };
  return { ok: false, problem, fix: "Correct the field mapping of this destination in the settings." };
}
