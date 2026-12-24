/** Text from anywhere, made plain, measured and shortened to a number of estimated tokens. */

const INVISIBLE = /[\p{Default_Ignorable_Code_Point}\p{Cf}\p{Cs}\p{Co}]+/gu;
const BLANK = /[\s\p{Cc}]+/gu;
const PIECE = /[A-Za-z]+|[0-9]+|\s+|[^A-Za-z0-9\s]/gu;
const LEFT_OUT = "…";

/** One line without anything a person would not see: zero-width, direction, tag and icon-font characters. */
export function clean(text: string): string {
  return text.replace(INVISIBLE, "").replace(BLANK, " ").trim();
}

/** How many characters of a run share one token. Runs of letters are cheap, digits and symbols are not. */
function density(piece: string): number {
  if (/^[A-Za-z]/.test(piece)) return 6;
  return /^[0-9]/.test(piece) ? 3 : 1;
}

function cost(piece: string): number {
  if (/^\s/.test(piece)) return piece.includes("\n") ? 1 : 0;
  if ((piece.codePointAt(0) ?? 0) > 0xffff) return 3;
  return Math.ceil(piece.length / density(piece));
}

/** Rounded up on purpose. No tokenizer is shared by every AI, so this must hold for the greedy ones too. */
export function estimateTokens(text: string): number {
  let total = 0;
  for (const [piece] of text.matchAll(PIECE)) total += cost(piece);
  return total;
}

/** As much of a piece as fits. Only runs of letters and digits can be cut. */
function part(piece: string, left: number): string {
  return density(piece) > 1 ? piece.slice(0, left * density(piece)) : "";
}

/** The beginning of the text, in at most `max` estimated tokens. Stops reading once it knows the text is too long. */
export function clip(text: string, max: number): string {
  if (max <= 0) return "";
  let used = 0;
  let kept = "";
  let full = false;
  for (const [piece] of text.matchAll(PIECE)) {
    const price = cost(piece);
    // One token stays free for the sign that something was left out.
    if (!full && used + price > max - 1) {
      kept += part(piece, max - 1 - used);
      full = true;
    }
    if (!full) kept += piece;
    used += price;
    if (used > max) return kept.trimEnd() + LEFT_OUT;
  }
  return text;
}

function takeWords(words: string[], max: number): string[] {
  const taken: string[] = [];
  let left = max;
  for (const word of words) {
    left -= estimateTokens(word);
    if (left < 0) break;
    taken.push(word);
  }
  return taken;
}

/** Beginning and end of the text. A long remark often ends with what the person wants. */
export function clipMiddle(text: string, max: number): string {
  if (estimateTokens(text) <= max) return text;
  const words = text.split(" ").map((word) => clip(word, 20));
  const head = takeWords(words, Math.floor((max * 2) / 3) - 1);
  const tail = takeWords(words.slice(head.length).reverse(), Math.floor(max / 3)).reverse();
  return [...head, LEFT_OUT, ...tail].join(" ");
}
