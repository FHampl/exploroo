/** Works out how a tracker changes an issue: which of its tools does that, and which field takes what. */
import type { ChangeSettings, ConnectorSettings, FieldMapping } from "@exploroo/protocol";
import { entry, isRecord, type JsonObject } from "../policy/same-json.js";
import type { IssueNames, Result } from "../ports.js";
import { textsOf } from "./mapping.js";
import { isOpenGroup } from "./place-value.js";
import { fieldsOf } from "./tool-schema.js";
import { placeholdersIn } from "./values.js";

export interface ToolShape {
  tool: string;
  /** JSON Schema of its fields. It is data, never instructions. */
  inputSchema: unknown;
}

const CREATES = ["create", "add", "new", "open", "report", "raise", "submit", "file", "make"];
const CHANGES = ["update", "edit", "modify", "change", "patch"];
/** Such a word beside "update" means something else than the text of an issue. */
const OTHERWISE = [...CREATES, "delete", "remove", "close", "comment", "comments", "status", "bulk", "batch"];

/** The words of a tool's name, whether they are joined by capitals, hyphens or underscores. */
export const wordsOf = (tool: string) =>
  tool
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

/** Whoever proposes it: a tool that creates, deletes or does more than one thing is never used for a change. */
export function canBeForChanges(tool: string, createTool: string): boolean {
  const words = wordsOf(tool);
  return (
    tool !== createTool &&
    words.some((word) => CHANGES.includes(word)) &&
    !words.some((word) => OTHERWISE.includes(word))
  );
}

/** `update_issue` goes with `create_issue`: the same words with another verb. */
export function changeToolBeside<T extends { name: string }>(
  createTool: string,
  tools: readonly T[],
): T | undefined {
  const about = (tool: string, verbs: readonly string[]) =>
    wordsOf(tool)
      .filter((word) => !verbs.includes(word))
      .join(" ");
  const wanted = about(createTool, CREATES);
  return tools.find(
    ({ name }) => wanted !== "" && canBeForChanges(name, createTool) && about(name, CHANGES) === wanted,
  );
}

const squeeze = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");
const NAMES_ISSUE =
  /^(issue|ticket|task|item|story|bug|card|workitem)?(idorkey|keyorid|id|key|number|iid|gid|identifier)$/;

/** What this field takes, from what the tracker said when it made the issue. Undefined when it did not say that. */
export function issueFor(field: string, names: IssueNames): string | number | undefined {
  const kind = NAMES_ISSUE.exec(squeeze(field))?.[2];
  if (kind === undefined) return undefined;
  if (kind === "idorkey" || kind === "keyorid") return entry(names, "key") ?? entry(names, "id");
  return entry(names, kind);
}

/** Texts of the issue itself. Its kind, priority and labels are often called otherwise inside a free group. */
const TEXTS = ["title", "body", "happened", "expected", "steps"];
const holds = (mapping: FieldMapping, names?: readonly string[]) =>
  textsOf(mapping)
    .flatMap(placeholdersIn)
    .some((name) => !names || names.includes(name));

const asValue = (mapping: FieldMapping) => ("text" in mapping ? mapping.text : mapping.value);

type Inside = [string, ReturnType<typeof asValue>][];

/** What one field of the first tool puts into the group: itself, or those of its parts that say something. */
function insideOf([name, mapping]: [string, FieldMapping]): Inside {
  const value = asValue(mapping);
  if (!isRecord(value)) return holds(mapping, TEXTS) ? [[name, value]] : [];
  const parts = Object.entries(value) as Inside;
  return parts.filter(([, part]) => holds({ value: part } as FieldMapping));
}

/** Everything that says something of the issue, for a tool that takes the fields together in one group. */
function grouped(fields: ConnectorSettings["fields"]): FieldMapping | undefined {
  const inside = Object.entries(fields).flatMap(insideOf);
  if (inside.length === 0) return undefined;
  const groups = Object.values(fields).filter((mapping) => isRecord(asValue(mapping)));
  const translate: Record<string, string> = Object.assign({}, ...groups.map((one) => one.translate));
  const value = Object.fromEntries(inside);
  return { value, ...(Object.keys(translate).length > 0 ? { translate } : {}) };
}

/** What says nothing of the issue goes along only where it must. A fixed status would be set back by every change. */
function sameNamed(
  create: ConnectorSettings["fields"],
  properties: JsonObject,
  required: readonly string[],
): ConnectorSettings["fields"] {
  const isKept = (name: string, mapping: FieldMapping) =>
    holds(mapping) || required.includes(name) || squeeze(name).endsWith("format");
  return Object.fromEntries(
    Object.entries(create).filter(
      ([name, mapping]) => Object.hasOwn(properties, name) && isKept(name, mapping),
    ),
  );
}

/** Takes over what is known from creating issues there. Anything that stays unclear is a no, not a guess. */
export function proposeChanges(
  connector: ConnectorSettings,
  { tool, inputSchema }: ToolShape,
): Result<ChangeSettings> {
  const no = (problem: string) => ({ ok: false, problem }) as const;
  if (!canBeForChanges(tool, connector.tool)) return no("It has no tool that only changes an issue.");
  const { properties, required } = fieldsOf(inputSchema);
  // A tool that does without the issue's name can make a new one.
  const issue = required.find((name) => NAMES_ISSUE.test(squeeze(name)));
  if (issue === undefined) return no("Its tool does not say which field names the issue.");
  const fields = sameNamed(connector.fields, properties, required);
  delete fields[issue];
  if (!Object.values(fields).some((mapping) => holds(mapping, TEXTS))) {
    const group = Object.keys(properties).find(
      (name) => name !== issue && isOpenGroup(properties[name], inputSchema),
    );
    const inside = grouped(connector.fields);
    if (group !== undefined && inside) fields[group] = inside;
  }
  if (!Object.values(fields).some((mapping) => holds(mapping, TEXTS)))
    return no("Its tool has no field for the title or the text.");
  const missing = required.find((name) => name !== issue && !Object.hasOwn(fields, name));
  if (missing !== undefined) return no(`Its tool also wants the field ${missing}, and nothing fills it.`);
  return { ok: true, value: { tool, issue, fields } };
}
