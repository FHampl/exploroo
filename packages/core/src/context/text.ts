/** Text from anywhere, made plain, measured and shortened to a number of estimated tokens. */

const INVISIBLE = /[\p{Default_Ignorable_Code_Point}\p{Cf}\p{Cs}\p{Co}]+/gu;
const BLANK = /[\s\p{Cc}]+/gu;
const PIECE = /[A-Za-z]+|[0-9]+|\s+|[^A-Za-z0-9\s]/gu;
const LEFT_OUT = "…";

/** An emoji as people write it: a picture with its own selector or skin tone, also several joined into one. */
const EMOJI =
  /(\p{Extended_Pictographic}(?:\ufe0f|\p{Emoji_Modifier})?(?:\u200d\p{Extended_Pictographic}(?:\ufe0f|\p{Emoji_Modifier})?)*)/u;
/** Draws nothing or turns the line around: ignorable code points, direction and format marks, control characters, private use. */
const UNSEEN = /[\p{Default_Ignorable_Code_Point}\p{Bidi_Control}\p{Cf}\p{Cs}\p{Co}]|[^\P{Cc}\n\t]/u;
const EMOJI_OR_UNSEEN = new RegExp(`${EMOJI.source}|${UNSEEN.source}`, "gu");
/** Spaces of other widths, and the empty braille cell, could carry a message of their own. */
const ODD_SPACE = /[^\S\n\t ]|\u2800/gu;

/**
 * The text as a person sees it, with its lines. Nothing that draws nothing is left to carry data past them.
 * Letters of every script, combining accents and ordinary emoji stay as they are.
 */
export function visibleOnly(text: string): string {
  return text
    .replace(/\r\n?|[\u2028\u2029\u0085]/g, "\n")
    .replace(EMOJI_OR_UNSEEN, "$1")
    .replace(ODD_SPACE, " ");
}

/** The same for every text inside a value. Keys are left alone. */
export function visibleOnlyIn<T>(value: T): T {
  if (typeof value === "string") return visibleOnly(value) as T;
  if (Array.isArray(value)) return value.map(visibleOnlyIn) as T;
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(Object.entries(value).map(([key, one]) => [key, visibleOnlyIn(one)])) as T;
}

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
