/** Fills the fields of a connector's tool from a draft, by the mapping in the settings. */
import type { ConnectorSettings, Draft, FieldMapping } from "@exploroo/protocol";
import { entry } from "../policy/same-json.js";
import type { Result } from "../ports.js";
import { textsOf, withTexts } from "./mapping.js";
import type { WithPlugin } from "./plugin-material.js";
import { type Layout, renderBody, templateProblem } from "./render.js";
import { accepts, fieldsOf } from "./tool-schema.js";
import { fillText, PLACEHOLDERS, plainValues, unknownPlaceholder } from "./values.js";

/** With the tool's schema, text such as "3" becomes the number a field asks for. */
export interface FillOptions extends Layout, WithPlugin {
  inputSchema?: unknown;
  /** Binds a payload that is too long to show whole to the approval. Without it such a payload is refused. */
  fingerprint?: (text: string) => string;
}

const KNOWN = [...PLACEHOLDERS, "body"];
const ALONE = /^\s*\{([A-Za-z_]+)\}\s*$/;

/** Only values from a fixed set are translated, never a title that happens to be the same word. */
function translated(draft: Draft, mapping: FieldMapping) {
  const say = (value: string) => entry(mapping.translate ?? {}, value) ?? value;
  const labels = draft.text.labels.map(say);
  return { kind: say(draft.text.kind), priority: say(draft.text.priority), labels };
}

function fillOne(draft: Draft, mapping: FieldMapping, body: string): unknown {
  const { kind, priority, labels } = translated(draft, mapping);
  const values = { ...plainValues(draft), kind, priority, labels: labels.join(", "), body };
  const fill = (text: string): unknown => {
    const alone = ALONE.exec(text)?.[1];
    if (alone === "labels") return labels;
    return alone === undefined ? fillText(text, values) : (entry(values, alone) ?? "");
  };
  return "text" in mapping ? fill(mapping.text) : withTexts(mapping.value, fill);
}

function fitted(value: unknown, schema: unknown, root: unknown): unknown {
  if (typeof value !== "string" || accepts(schema, root, "string")) return value;
  const isNumber = accepts(schema, root, "number") || accepts(schema, root, "integer");
  if (isNumber && /^-?\d{1,15}(\.\d{1,10})?$/.test(value)) return Number(value);
  if (accepts(schema, root, "boolean") && (value === "true" || value === "false")) return value === "true";
  return value;
}

export function fillFields(
  draft: Draft,
  connector: ConnectorSettings,
  options: FillOptions = {},
): Result<Record<string, unknown>> {
  const mappings = Object.entries(connector.fields);
  const wrongTemplate = mappings.some(([, mapping]) =>
    textsOf(mapping).some((text) => text.includes("{body}")),
  )
    ? templateProblem(options.template ?? "")
    : undefined;
  if (wrongTemplate) {
    return { ok: false, problem: `The issue template cannot be used. ${wrongTemplate}`, fix: "Correct it." };
  }
  const body = renderBody(draft, options);
  const { properties } = fieldsOf(options.inputSchema);
  const filled: [string, unknown][] = [];
  for (const [name, mapping] of mappings) {
    const wrong = unknownPlaceholder(textsOf(mapping).join("\n"), KNOWN);
    if (wrong) {
      return {
        ok: false,
        problem: `The mapping of the field ${name} cannot be used. ${wrong}`,
        fix: "Correct it.",
      };
    }
    const value = fitted(fillOne(draft, mapping, body), entry(properties, name), options.inputSchema);
    // An empty text is left out, so an optional field stays unset and a required one is named by the check.
    if (value !== "") filled.push([name, value]);
  }
  return { ok: true, value: Object.fromEntries(filled) };
}
