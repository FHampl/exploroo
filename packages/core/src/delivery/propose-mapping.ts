/** Suggests a first field mapping from a tool's schema alone, without an AI. */
import type { FieldMapping, Kind, Priority } from "@exploroo/protocol";
import type { z } from "zod";
import { entry, isRecord } from "../policy/same-json.js";
import { accepts, alternatives, fieldsOf, optionsOf, resolve } from "./tool-schema.js";
import { placeholdersIn } from "./values.js";

type Mapping = z.infer<typeof FieldMapping>;

export interface ProposedMapping {
  fields: Record<string, Mapping>;
  /** Required fields that nothing in a draft can fill. The person or the AI names a value for them. */
  missing: string[];
}

/** Best name first. Compared without capitals, spaces, hyphens and underscores. */
const NAMES = {
  title: ["title", "summary", "subject", "name", "issuetitle", "headline"],
  body: ["description", "body", "descriptionmarkdown", "content", "details", "text"],
  kind: ["issuetype", "type", "kind", "category", "issuekind"],
  priority: ["priority", "severity", "urgency", "importance"],
  labels: ["labels", "tags", "labelnames"],
} as const;

/** What a tracker may call our kinds and priorities, best match first. The last ones are the nearest neighbours. */
const KINDS: Record<Kind, readonly string[]> = {
  bug: ["bug", "defect", "error", "problem", "issue", "task"],
  improvement: [
    "improvement",
    "enhancement",
    "feature",
    "featurerequest",
    "story",
    "request",
    "task",
    "issue",
  ],
  question: [
    "question",
    "support",
    "inquiry",
    "discussion",
    "other",
    "task",
    "issue",
    "improvement",
    "enhancement",
    "feature",
    "story",
    "bug",
  ],
};
const PRIORITIES: Record<Priority, readonly string[]> = {
  low: ["low", "minor", "lowest", "p3", "trivial"],
  normal: ["normal", "medium", "moderate", "p2", "default"],
  high: ["high", "major", "p1", "important"],
  urgent: ["urgent", "critical", "highest", "blocker", "p0", "high", "major", "p1"],
};

const squeeze = (name: unknown) =>
  String(name)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

/** Undefined when one of our values has no counterpart, because a wrong guess would fail later. */
function translation(ours: Record<string, readonly string[]>, theirs: readonly unknown[]) {
  const pairs: [string, string][] = [];
  for (const [name, synonyms] of Object.entries(ours)) {
    const match = synonyms
      .map((synonym) => theirs.find((option) => squeeze(option) === synonym))
      .find((option) => option !== undefined);
    if (match === undefined) return undefined;
    if (match !== name) pairs.push([name, String(match)]);
  }
  return Object.fromEntries(pairs);
}

function chosen(
  role: "kind" | "priority",
  schema: unknown,
  root: unknown,
  required: boolean,
): Mapping | undefined {
  const options = optionsOf(schema, root);
  const text = `{${role}}`;
  if (options.length === 0) return required && accepts(schema, root, "string") ? { text } : undefined;
  const translate = translation(role === "kind" ? KINDS : PRIORITIES, options);
  if (!translate) return undefined;
  return Object.keys(translate).length === 0 ? { text } : { text, translate };
}

/** A tracker with fewer kinds than ours gets two of them under one word. */
function tellsKindsApart({ text, translate = {} }: Mapping): boolean {
  if (text !== "{kind}") return false;
  const words = Object.keys(KINDS).map((kind) => translate[kind] ?? kind);
  return new Set(words).size === words.length;
}

function takesLabels(schema: unknown, root: unknown): boolean {
  return alternatives(schema, root).some((option) => {
    if (option.type !== "array") return false;
    const items = option.items;
    return items === undefined || (accepts(items, root, "string") && optionsOf(items, root).length === 0);
  });
}

/** A value the schema itself gives: its default, or the only one it allows. */
function given(schema: unknown, root: unknown): Mapping | undefined {
  const here = resolve(schema, root);
  const options = optionsOf(schema, root);
  const only = options.length === 1 ? options[0] : undefined;
  const value = (isRecord(here) ? here.default : undefined) ?? only;
  if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean") return undefined;
  const text = String(value);
  return text === "" || placeholdersIn(text).length > 0 ? undefined : { text };
}

type Make = (schema: unknown, name: string) => Mapping | undefined;

class Proposal {
  readonly fields: Record<string, Mapping> = {};
  readonly #properties: Record<string, unknown>;

  constructor(properties: Record<string, unknown>) {
    this.#properties = properties;
  }

  /** Gives the role to the best named free field that can take it. */
  place(role: keyof typeof NAMES, make: Make): boolean {
    for (const wanted of NAMES[role]) {
      for (const [name, schema] of Object.entries(this.#properties)) {
        if (squeeze(name) !== wanted || Object.hasOwn(this.fields, name)) continue;
        const mapping = make(schema, name);
        if (!mapping) continue;
        this.fields[name] = mapping;
        return true;
      }
    }
    return false;
  }
}

export function proposeMapping(inputSchema: unknown): ProposedMapping {
  const { properties, required } = fieldsOf(inputSchema);
  const proposal = new Proposal(properties);
  const asText =
    (text: string): Make =>
    (schema) =>
      accepts(schema, inputSchema, "string") && optionsOf(schema, inputSchema).length === 0
        ? { text }
        : undefined;
  const asChoice =
    (role: "kind" | "priority"): Make =>
    (schema, name) =>
      chosen(role, schema, inputSchema, required.includes(name));

  const hasTitle = proposal.place("title", asText("{title}"));
  proposal.place("kind", asChoice("kind"));
  const hasKind = Object.values(proposal.fields).some(tellsKindsApart);
  proposal.place("priority", asChoice("priority"));
  proposal.place("labels", (schema) => (takesLabels(schema, inputSchema) ? { text: "{labels}" } : undefined));
  // What has no field of its own still travels, at the top of the text. So does a kind that the tracker has no word for.
  const top = [...(hasTitle ? [] : ["{title}"]), ...(hasKind ? [] : ["Kind: {kind}"])];
  proposal.place("body", asText([...top, "{body}"].join("\n\n")));

  const { fields } = proposal;
  for (const name of required) {
    const value = Object.hasOwn(fields, name) ? undefined : given(entry(properties, name), inputSchema);
    if (value) fields[name] = value;
  }
  return { fields, missing: required.filter((name) => !Object.hasOwn(fields, name)) };
}
