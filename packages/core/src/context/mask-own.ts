/** Hides the person's own strings. Matched by hand, so no pattern and no page can make it run away. */

/** The longest run a `*` in the middle of a pattern can stand for. */
const LONGEST_RUN = 200;

/** Lower case with every position kept, which plain `toLowerCase` does not promise. */
function fold(text: string): string {
  return Array.from(text, (character) => {
    const lower = character.toLowerCase();
    return lower.length === character.length ? lower : character;
  }).join("");
}

function endOfRun(text: string, from: number): number {
  let end = from;
  while (end < text.length && !/\s/.test(text.charAt(end))) end++;
  return end;
}

function startOfRun(text: string, from: number, floor: number): number {
  let start = from;
  while (start > floor && !/\s/.test(text.charAt(start - 1))) start--;
  return start;
}

/** Where the rest of the pattern ends when it continues at `from`, or -1. */
function matchRest(text: string, from: number, parts: string[]): number {
  let end = from;
  for (const [index, part] of parts.entries()) {
    if (part === "") {
      if (index === parts.length - 1) return endOfRun(text, end);
      continue;
    }
    const run = text.slice(end, end + LONGEST_RUN + part.length);
    const at = run.indexOf(part);
    if (at < 0 || /\s/.test(run.slice(0, at))) return -1;
    end += at + part.length;
  }
  return end;
}

function hidePattern(text: string, pattern: string, hidden: string): string {
  const folded = fold(text);
  const parts = pattern.split("*");
  const open = parts[0] === "";
  const [first = "", ...rest] = open ? parts.slice(1) : parts;
  let safe = "";
  let from = 0;
  let at = folded.indexOf(first);
  while (at >= 0) {
    const end = matchRest(folded, at + first.length, rest);
    if (end >= 0) {
      safe += text.slice(from, open ? startOfRun(folded, at, from) : at) + hidden;
      from = end;
    }
    at = folded.indexOf(first, end >= 0 ? end : at + 1);
  }
  return safe + text.slice(from);
}

/** A pattern with fewer than two characters of its own would hide the whole page, so it is ignored. */
export function hideOwn(text: string, patterns: string[], hidden: string): string {
  let safe = text;
  for (const raw of patterns) {
    const pattern = fold(raw.trim()).replace(/\*+/g, "*");
    if (pattern.replace(/[*\s]/g, "").length < 2) continue;
    safe = safe
      .split(hidden)
      .map((part) => hidePattern(part, pattern, hidden))
      .join(hidden);
  }
  return safe;
}
