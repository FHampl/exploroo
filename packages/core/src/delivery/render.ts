/** Lays drafts out as Markdown: the body of an issue, an issue in a file, and the report of a session. */
import type { Draft, Kind } from "@exploroo/protocol";
import { inline } from "./markdown.js";
import {
  fillText,
  markdownValues,
  PLACEHOLDERS,
  picturePath,
  placeholdersIn,
  unknownPlaceholder,
} from "./values.js";

export const DEFAULT_TEMPLATE = `{happened}

### Expected

{expected}

### Steps

{steps}

### Where

- Page: {page}
- Address: {address}
- Element: {element}

### Errors on the page

{errors}

### In the tester's words

{words}

{pictures}`;

/** `issue.template` and `issue.words` of the settings fit here. */
export interface Layout {
  template?: string | undefined;
  words?: Readonly<Record<Kind, string>> | undefined;
}

const KNOWN = [...PLACEHOLDERS, "pictures"];

export const templateProblem = (template: string) => unknownPlaceholder(template, KNOWN);

const isHeading = (block: string) => /^#{1,6}\s/.test(block) && !block.includes("\n");

/** Leaves out empty blocks, and a heading that lost everything under it. */
function layOut(template: string, values: Readonly<Record<string, string>>): string {
  const blocks = template
    .trim()
    .split(/\r?\n(?:[ \t]*\r?\n)+/)
    .map((block) => ({ heading: isHeading(block), text: fillText(block, values) }));
  const kept = blocks.filter((block, index) => {
    if (block.text.trim() === "") return false;
    if (!block.heading) return true;
    const rest = blocks.slice(index + 1);
    const end = rest.findIndex(({ heading }) => heading);
    const section = end === -1 ? rest : rest.slice(0, end);
    return section.length === 0 || section.some(({ text }) => text.trim() !== "");
  });
  return kept.map(({ text }) => text).join("\n\n");
}

function pictureLinks(draft: Draft): string {
  return draft.pictures
    .map((picture, index) => `![Picture ${index + 1}](${picturePath(picture)})`)
    .join("\n\n");
}

/** The issue without its title. An unusable template is not lost work: the default one is used instead. */
export function renderBody(draft: Draft, layout: Layout = {}, withPictures = false): string {
  const wanted = layout.template?.trim() ? layout.template : DEFAULT_TEMPLATE;
  const template = templateProblem(wanted) ? DEFAULT_TEMPLATE : wanted;
  const pictures = withPictures ? pictureLinks(draft) : "";
  const body = layOut(template, { ...markdownValues(draft, layout.words), pictures });
  return placeholdersIn(template).includes("pictures") || pictures === "" ? body : `${body}\n\n${pictures}`;
}

function heading(draft: Draft, layout: Layout): string {
  const { kind, priority, labels } = markdownValues(draft, layout.words);
  const facts = [`*${kind}*`, `${priority} priority`, ...(labels ? [labels] : [])];
  return `## ${inline(draft.text.title)}\n\n${facts.join(", ")}`;
}

/** One issue for a file, with links to its pictures beside the file. */
export function renderMarkdown(draft: Draft, template?: string, words?: Layout["words"]): string {
  const layout = { template, words };
  return `${heading(draft, layout)}\n\n${renderBody(draft, layout, true)}\n`;
}

export interface ReportSession {
  /** The site or app that was tested. */
  site: string;
  startedAt: number;
  endedAt?: number;
}

const minute = (at: number) => new Date(at).toISOString().slice(0, 16).replace("T", " ");

function count(drafts: readonly Draft[]): string {
  const kinds: [Kind, string, string][] = [
    ["bug", "bug", "bugs"],
    ["improvement", "improvement", "improvements"],
    ["question", "question", "questions"],
  ];
  const parts = kinds.flatMap(([kind, one, many]) => {
    const number = drafts.filter(({ text }) => text.kind === kind).length;
    return number === 0 ? [] : [`${number} ${number === 1 ? one : many}`];
  });
  return parts.length === 0 ? "No issues." : `${parts.join(", ")}.`;
}

export function renderReport(drafts: readonly Draft[], session: ReportSession, layout: Layout = {}): string {
  const end = session.endedAt === undefined ? "" : ` to ${minute(session.endedAt)}`;
  const contents = drafts.map((draft, index) => {
    const { kind, title } = markdownValues(draft, layout.words);
    return `${index + 1}. *${kind}* ${title}`;
  });
  return [
    `# Test session: ${inline(session.site)}`,
    `${minute(session.startedAt)}${end} UTC. ${count(drafts)}`,
    ...(contents.length > 0 ? [contents.join("\n")] : []),
    ...drafts.map((draft) => `---\n\n${renderMarkdown(draft, layout.template, layout.words).trimEnd()}`),
  ]
    .join("\n\n")
    .concat("\n");
}
