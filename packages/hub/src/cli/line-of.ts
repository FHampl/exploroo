/** Finds the line of a mistake in a settings file, so a person can go straight to it. */

/** One JSON string, bracket or separator at a time. Other values need no attention. */
const TOKEN = /"(?:[^"\\]|\\.)*"|[{}[\],:]/g;

interface Level {
  isList: boolean;
  /** The name or the number of the entry we are in. */
  at: string;
}

/** Follows the brackets and names. Says when a new entry begins. */
function follow(levels: Level[], token: string, isName: boolean): boolean {
  const level = levels.at(-1);
  if (token === "{" || token === "[") {
    levels.push({ isList: token === "[", at: token === "[" ? "0" : "" });
    return token === "[";
  }
  if (token === "}" || token === "]") levels.pop();
  if (token === "," && level?.isList) level.at = String(Number(level.at) + 1);
  if (isName && level) level.at = JSON.parse(token);
  return isName || (token === "," && level?.isList === true);
}

/** The line where the entry at `path` begins, or that of the closest entry around it. */
export function lineOf(text: string, path: readonly string[]): number {
  const levels: Level[] = [];
  let best = { depth: 0, index: 0 };
  const tokens = [...text.matchAll(TOKEN)];
  for (const [number, { 0: token, index }] of tokens.entries()) {
    const isName = token.startsWith('"') && tokens[number + 1]?.[0] === ":";
    if (!follow(levels, token, isName)) continue;
    const isOnTheWay = levels.length <= path.length && levels.every(({ at }, depth) => at === path[depth]);
    // An entry of a list begins after the bracket or comma, perhaps on the next line.
    const from = isName ? index : index + 1 + text.slice(index + 1).search(/\S/);
    if (isOnTheWay && levels.length > best.depth) best = { depth: levels.length, index: from };
  }
  return text.slice(0, best.index).split("\n").length;
}

/** Where the parser stopped, when the file is not JSON at all. */
export function lineOfSyntaxError(text: string): number | undefined {
  try {
    JSON.parse(text);
    return undefined;
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    const position = Number(/at position (\d+)/.exec(message)?.[1] ?? Number.POSITIVE_INFINITY);
    // Where the text ended too early, its last line is meant and not the empty one after it.
    return text.slice(0, Math.min(position, text.trimEnd().length)).split("\n").length;
  }
}
