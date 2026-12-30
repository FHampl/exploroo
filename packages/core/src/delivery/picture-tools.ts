/** Works out how a tracker takes a picture: which tool gives the link, which one attaches the file, and which field takes what. */
import type { ConnectorSettings, FieldMapping, PictureSettings } from "@exploroo/protocol";
import type { IssueNames, Result } from "../ports.js";
import { issueFor, type ToolShape, wordsOf } from "./change-tool.js";
import { textsOf } from "./mapping.js";
import { accepts, fieldsOf } from "./tool-schema.js";
import { placeholdersIn } from "./values.js";

export interface PictureTools {
  /** Gives a link for one file. */
  start: ToolShape;
  /** Attaches the file to an issue. */
  finish: ToolShape;
}

/** What the tool that gives a link is called after, and what the other one does, and to what. */
const LINK = /^(upload|uploads|signed|presigned)$/;
const ATTACH = /^(add|attach|create|upload|link|finalize|complete|save)$/;
const FILE_WORD =
  /^(attachment|attachments|file|files|asset|assets|image|images|picture|pictures|upload|uploads)$/;
/** Such a tool does something else to what is there already. */
const OTHERWISE =
  /^(delete|remove|update|edit|replace|download|list|search|read|comment|comments|move|copy|share|purge|detach|unlink|archive|destroy|send|public|label|folder)$/;

const squeeze = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");
const FILE: readonly [RegExp, string][] = [
  [/^(file)?name$/, "{name}"],
  [/^(content|mime|file|media)?type$/, "{type}"],
  [/^(file|content)?(size|length|bytes)(in)?(bytes)?$/, "{size}"],
];
/** The file itself or a sum over it. No answer holds that. */
const BYTES = /base64|sha\d|md5|checksum|^(file)?(content|data|bytes)$/;
const ISSUE = /^(issue|ticket|task|item|workitem|bug)$/;

/** What a field that names an issue takes. Some take any of its names and are called just `issue`. */
export function issueNamed(field: string, names: IssueNames): string | number | undefined {
  if (!ISSUE.test(squeeze(field))) return issueFor(field, names);
  return names.identifier ?? names.key ?? names.id;
}

/** Any names will do here: the question is only if the field asks for one. */
const ALL_NAMES = { id: "x", key: "x", number: 1, iid: 1, gid: "x", identifier: "x" };
const namesIssue = (field: string) => issueNamed(field, ALL_NAMES) !== undefined;

const canBe = (tool: string, { tool: creates, changes }: ConnectorSettings, asked: readonly RegExp[]) => {
  const words = wordsOf(tool);
  return (
    tool !== creates &&
    tool !== changes?.tool &&
    asked.every((one) => words.some((word) => one.test(word))) &&
    !words.some((word) => OTHERWISE.test(word))
  );
};
const canStart = (tool: string, connector: ConnectorSettings) => canBe(tool, connector, [LINK]);
const canFinish = (tool: string, connector: ConnectorSettings) => canBe(tool, connector, [ATTACH, FILE_WORD]);

/** What every issue there gets, such as the site. Never a text of the issue itself. */
function fixed(field: string, { fields }: ConnectorSettings): FieldMapping | undefined {
  const mapping = Object.hasOwn(fields, field) ? fields[field] : undefined;
  return mapping && textsOf(mapping).every((text) => placeholdersIn(text).length === 0) ? mapping : undefined;
}

function ofFile(field: string, connector: ConnectorSettings): FieldMapping | undefined {
  const found = FILE.find(([name]) => name.test(squeeze(field)))?.[1];
  return found === undefined ? fixed(field, connector) : { text: found };
}

type Filled = Result<Record<string, FieldMapping>>;

/** Only what the tool insists on. */
function fill(names: readonly string[], take: (field: string) => FieldMapping | undefined): Filled {
  const fields: Record<string, FieldMapping> = {};
  for (const name of names) {
    const mapping = take(name);
    if (!mapping) return { ok: false, problem: `Nothing fills the field ${name} of its tool.` };
    fields[name] = mapping;
  }
  return { ok: true, value: fields };
}

/** Whoever names the two tools, what stays unclear is a no and not a guess. */
export function proposePictures(
  connector: ConnectorSettings,
  { start, finish }: PictureTools,
): Result<PictureSettings> {
  const no = (problem: string) => ({ ok: false, problem }) as const;
  if (start.tool === finish.tool || !canStart(start.tool, connector) || !canFinish(finish.tool, connector))
    return no("Its tools are not for uploading a file.");
  const asks = fieldsOf(start.inputSchema);
  const first = fill(asks.required, (name) =>
    namesIssue(name) ? { text: "{issue}" } : ofFile(name, connector),
  );
  if (!first.ok) return first;
  if (!Object.values(first.value).some((mapping) => textsOf(mapping).includes("{name}")))
    return no("Its tool gives no link for a file.");
  const takes = fieldsOf(finish.inputSchema);
  const issue = takes.required.find(namesIssue);
  if (issue === undefined) return no("Its tool does not say which issue gets the file.");
  const isList = (name: string) => accepts(takes.properties[name], finish.inputSchema, "array");
  /** The title that a tracker shows for the file. */
  const titled = (name: string) => (/^title$/i.test(name) ? { text: "{name}" } : ofFile(name, connector));
  const last = fill(
    takes.required.filter((name) => name !== issue),
    (name) => {
      if (BYTES.test(squeeze(name))) return undefined;
      const answer = `{answer.${name}}`;
      return titled(name) ?? (isList(name) ? { value: [answer] } : { text: answer });
    },
  );
  if (!last.ok) return last;
  // Without it, nothing would say which file is meant.
  if (
    !Object.values(last.value).some((mapping) => textsOf(mapping).some((text) => text.includes("{answer.")))
  )
    return no("Its tool does not take what was uploaded.");
  return {
    ok: true,
    value: {
      start: { tool: start.tool, fields: first.value },
      finish: { tool: finish.tool, issue, fields: last.value },
    },
  };
}

/** How many words the three tools have in common, such as the name of the product. */
function shared(connector: ConnectorSettings, { start, finish }: PictureTools): number {
  const [made, first, last] = [connector.tool, start.tool, finish.tool].map((tool) => new Set(wordsOf(tool)));
  const both = [...(first ?? [])].filter((word) => last?.has(word));
  return both.length + both.filter((word) => made?.has(word)).length;
}

/** The two tools of a connector that fit together. When two pairs fit equally well, it is unclear, so neither does. */
export function pictureToolsAmong(
  connector: ConnectorSettings,
  tools: readonly ToolShape[],
): PictureTools | undefined {
  const starts = tools.filter(({ tool }) => canStart(tool, connector));
  const ends = tools.filter(({ tool }) => canFinish(tool, connector));
  const [best, next] = starts
    .flatMap((start) => ends.map((finish) => ({ start, finish })))
    .filter((pair) => proposePictures(connector, pair).ok)
    .map((pair) => ({ pair, common: shared(connector, pair) }))
    .toSorted((one, other) => other.common - one.common);
  return best && best.common !== next?.common ? best.pair : undefined;
}
