/** Puts each mark beside the word spoken at that moment, and gives "this" the element under the pointer (TLK-4). */
import type { Mark, Target } from "@exploroo/protocol";
import type { Heard } from "../ports.js";

/** Where the pointer rested, and since when. Milliseconds since the remark began. */
export interface Rest {
  at: number;
  target: Target;
}

const MOST_MARKS = 20;
/** A click belongs to "this" when it comes within this many words or milliseconds of it. */
const NEAR_WORDS = 2;
const NEAR_TIME = 800;
/** The pointer often settles just after the word. */
const LATE_REST = 500;

const POINTING = new Set(["this", "that", "here", "these"]);
const THINKING = new Set(
  "think thought believe know guess hope sure so say says said means expect expected".split(" "),
);
const STARTS_A_CLAUSE = new Set("the a an it its there i we you they he she my our when if".split(" "));

interface Word {
  text: string;
  start: number;
  end: number;
  /** Numbers of the marks written after this word. */
  marks: number[];
}

/** The word alone: lower case, without punctuation and without the `'s` of "that's". */
function bare(word: Word | undefined): string {
  return (word?.text ?? "")
    .toLowerCase()
    .replace(/['’]s\b/, "")
    .replace(/[^\p{L}\p{N}]/gu, "");
}

/** Takes the spelling and punctuation of the full text when it lines up with the timed words. */
function timedWords(heard: Heard): Word[] {
  const timed = heard.words
    .map((word) => ({ ...word, text: word.text.trim() }))
    .filter((word) => word.text !== "");
  const written = heard.text.trim().split(/\s+/);
  const matches = written.length === timed.length;
  const words: Word[] = [];
  for (const [index, { text, start, end }] of timed.entries()) {
    const spelled = (matches ? written[index] : undefined) ?? text;
    const before = words.at(-1);
    if (before && /^[.,;:!?…]+$/.test(spelled)) before.text += spelled;
    else words.push({ text: spelled, start, end, marks: [] });
  }
  return words;
}

function distance(word: Word, at: number): number {
  return Math.max(word.start - at, at - word.end, 0);
}

function wordAt(words: Word[], at: number): number {
  let best = 0;
  for (const [index, word] of words.entries()) {
    const nearest = words[best];
    if (nearest && distance(word, at) < distance(nearest, at)) best = index;
  }
  return best;
}

/** "I think that the total is wrong" points at nothing. */
function pointsAt(words: Word[], index: number): boolean {
  const word = bare(words[index]);
  if (!POINTING.has(word)) return false;
  const joinsClauses = THINKING.has(bare(words[index - 1])) && STARTS_A_CLAUSE.has(bare(words[index + 1]));
  return !(word === "that" && joinsClauses);
}

/** Each mark the person made answers one "this", the nearest: the place of the word, and the number of its mark. */
function answered(words: Word[], pointing: number[], marks: Mark[]): Map<number, number> {
  const taken = new Map<number, number>();
  for (const mark of marks) {
    const at = wordAt(words, mark.at);
    const near = pointing
      .filter((index) => {
        const word = words[index];
        if (!word || taken.has(index)) return false;
        return Math.abs(index - at) <= NEAR_WORDS || distance(word, mark.at) <= NEAR_TIME;
      })
      .sort((a, b) => Math.abs(a - at) - Math.abs(b - at));
    if (near[0] !== undefined) taken.set(near[0], mark.number);
  }
  return taken;
}

function restedAt(rests: Rest[], word: Word): Target | undefined {
  const before = rests.filter((rest) => rest.at <= word.end).at(-1);
  return (before ?? rests.find((rest) => rest.at <= word.end + LATE_REST))?.target;
}

function isSame(a: Target, b: Target): boolean {
  if (a.selector || b.selector) return a.selector === b.selector;
  return a.role === b.role && a.name === b.name && a.box.x === b.box.x && a.box.y === b.box.y;
}

interface Known {
  rests: Rest[];
  marks: Mark[];
  /** Numbers of the marks that stand beside their "this" already. */
  named: Set<number>;
}

/**
 * Writes the element under the pointer beside "this", as a mark that exists already or a new one. A number stands in the
 * sentence once: a click that came long before its "this" moves there, and a second "this" adds nothing.
 */
function addRested(words: Word[], index: number, { rests, marks, named }: Known): void {
  const word = words[index];
  const target = word && restedAt(rests, word);
  if (!word || !target) return;
  let mark = marks.find((one) => isSame(one.target, target));
  if (mark && named.has(mark.number)) return;
  if (!mark) {
    const number = Math.max(0, ...marks.map((one) => one.number)) + 1;
    if (number > MOST_MARKS) return;
    mark = { number, target, at: Math.max(0, word.start), how: "rested" };
    marks.push(mark);
  }
  const { number } = mark;
  named.add(number);
  for (const other of words) other.marks = other.marks.filter((one) => one !== number);
  // "that one [2]" reads better than "that [2] one".
  const one = words[index + 1];
  const place = one && /^ones?$/.test(bare(one)) && /[\p{L}]$/u.test(word.text) ? one : word;
  place.marks.push(number);
}

function write(word: Word): string {
  if (word.marks.length === 0) return word.text;
  const [, core = "", tail = ""] = /^(.*?)([.,;:!?…]*)$/su.exec(word.text) ?? [];
  const marks = word.marks.map((number) => `[${number}]`).join(" ");
  return core ? `${core} ${marks}${tail}` : `${tail} ${marks}`;
}

export function placeMarks(heard: Heard, made: Mark[], rests: Rest[]): { text: string; marks: Mark[] } {
  const words = timedWords(heard);
  const marks = [...made].sort((a, b) => a.at - b.at || a.number - b.number);
  for (const mark of marks) words[wordAt(words, mark.at)]?.marks.push(mark.number);
  const pointing = [...words.keys()].filter((index) => pointsAt(words, index));
  const done = answered(words, pointing, marks);
  const inOrder = [...rests].sort((a, b) => a.at - b.at);
  const known = { rests: inOrder, marks, named: new Set(done.values()) };
  for (const index of pointing) if (!done.has(index)) addRested(words, index, known);
  return { text: words.map(write).join(" "), marks: marks.sort((a, b) => a.number - b.number) };
}
