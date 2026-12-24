/** `exploroo settings`: where the file is, and whether it is right. Names the line and the reason, never the value. */
import { Settings } from "@exploroo/protocol";
import { readText } from "../platform/index.js";
import { lineOf, lineOfSyntaxError } from "./line-of.js";
import type { Around } from "./surroundings.js";

const MAX_BYTES = 2_000_000;

/** The line of the first mistake. `problem` names its path when the schema has nothing against it. */
function lineOfMistake(text: string, problem: string): number | undefined {
  const syntax = lineOfSyntaxError(text);
  if (syntax !== undefined) return syntax;
  const { $schema: _forEditors, ...content } = JSON.parse(text);
  const issue = Settings.safeParse(content).error?.issues[0];
  if (!issue) {
    const path = /mistake at ([^:\s]+):/.exec(problem)?.[1];
    return path === undefined ? undefined : lineOf(text, path.split("."));
  }
  const inner = issue.code === "unrecognized_keys" ? issue.keys.slice(0, 1) : [];
  return lineOf(text, [...issue.path.map(String), ...inner]);
}

export async function showSettings({ paths, settings, terminal }: Around): Promise<number> {
  const text = await readText(paths.settingsFile, MAX_BYTES).catch(() => undefined);
  terminal.say(paths.settingsFile);
  const problems = settings.problems();
  if (text === undefined && problems.length === 0) {
    terminal.say("The file is not there yet. The defaults are in use, and the first change creates it.");
    return 0;
  }
  if (problems.length === 0) {
    terminal.say("It is valid.");
    return 0;
  }
  const line = text === undefined ? undefined : lineOfMistake(text, problems[0] ?? "");
  terminal.say(line === undefined ? problems.join("\n") : `Line ${line}. ${problems.join("\n")}`);
  return 1;
}
