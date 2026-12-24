/** Makes text from the page and the AI safe inside Markdown: it stays text and stays in its block. */

const LINE_ENDS = /\r\n?|[\u2028\u2029\v\f]/g;
/** Control characters, and the ones that make text read in another order than it is written. */
const HIDDEN = /[^\P{Cc}\n\t]|[\u202a-\u202e\u2066-\u2069]/gu;

const clean = (text: string) => text.replace(LINE_ENDS, "\n").replace(HIDDEN, "");

export const oneLine = (text: string) => clean(text).replace(/\s+/g, " ").trim();

/** A backslash before punctuation, markup, and the bracket pairs that make links and pictures. */
const ACTIVE = /\\(?=[!-/:-@[-`{-~]|$)|<|\](?=[(:[])/g;

/** Headings, quotes, fences and rules at the start of a line, also behind list signs. Backticks are closeCode's. */
const LINE_START = /^((?:[ \t]|[-*+][ \t]|\d{1,9}[.)][ \t])*)(#{1,6}(?=\s|$)|>|~{3}|[-=_*](?=[-=_* \t]*$))/;

/** Backticks without a partner on their line would swallow what the template puts behind them. */
function closeCode(line: string): string {
  const runs = [...line.matchAll(/`+/g)];
  const lonely: { index: number; length: number }[] = [];
  for (let at = 0; at < runs.length; at++) {
    const run = runs[at];
    if (!run) break;
    const partner = runs.findIndex((other, index) => index > at && other[0].length === run[0].length);
    if (partner > at) at = partner;
    else lonely.push({ index: run.index, length: run[0].length });
  }
  return lonely.reduceRight(
    (text, { index, length }) => text.slice(0, index) + "\\`".repeat(length) + text.slice(index + length),
    line,
  );
}

function safeLine(line: string): string {
  return closeCode(line.replace(ACTIVE, "\\$&").replace(LINE_START, "$1\\$2"));
}

/** Prose keeps its lists, emphasis and paragraphs. It cannot open a heading, a fence, a link or markup. */
export function prose(text: string): string {
  return clean(text)
    .trim()
    .split("\n")
    .map((line) => safeLine(line.trimEnd()))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n");
}

export const inline = (text: string) => safeLine(oneLine(text));

/** A fact from the app, as code. The fence is longer than any run of backticks inside. */
export function code(text: string): string {
  const line = oneLine(text);
  if (line === "") return "";
  const longest = Math.max(0, ...[...line.matchAll(/`+/g)].map(([run]) => run.length));
  const fence = "`".repeat(longest + 1);
  const pad = line.startsWith("`") || line.endsWith("`") ? " " : "";
  return `${fence}${pad}${line}${pad}${fence}`;
}

export function quote(text: string): string {
  return prose(text)
    .split("\n")
    .map((line) => (line === "" ? ">" : `> ${line}`))
    .join("\n");
}
