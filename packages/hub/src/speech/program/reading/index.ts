/** Turns a sentence into the sounds the voice model speaks. The model itself leaves out every word it does not know. */
import { numbersInWords } from "./numbers.js";
import { type Lexicon, Pronunciation } from "./words.js";

export type { Lexicon } from "./words.js";

/** Signs that people say. */
const SAID: [sign: RegExp, word: string][] = [
  [/\be\.g\.,?/gi, "for example"],
  [/\bi\.e\.,?/gi, "that is"],
  [/https?:\/\//g, ""],
  [/\s*&\s*/g, " and "],
  [/@/g, " at "],
  [/#(?=\w)/g, " number "],
  [/\s*(?:→|=>|->)\s*/g, " to "],
  [/\s*=\s*/g, " equals "],
  [/(?<=\w)\s*\+\s*(?=\w)/g, " plus "],
  [/(?<=\w)\.(?=[A-Za-z])/g, " dot "],
  [/\//g, " slash "],
  [/_/g, " "],
  [/[-‐‑](?=\w)/g, " "],
  [/\s[–—-]\s|[–—]/g, ", "],
  [/[’‘]/g, "'"],
];
/** Function words are said lightly inside a sentence. The list has them as if they stood alone. */
const LIGHT: Record<string, [beforeConsonant: string, beforeVowel: string]> = {
  a: ["ə", "ə"],
  the: ["ðə", "ði"],
  to: ["tə", "tʊ"],
};
const PIECES = /[\p{L}\p{M}]+(?:'\p{L}+)*'?|[.,!?;:…]/gu;
const STARTS_WITH_VOWEL = /^[ˈˌ]?[AIOWYQaeiouæɑɔəɛɜɪʊʌᵻ]/;
const isWord = (piece: string) => /\p{L}/u.test(piece);

/** One line for each word: the word, then its sounds. A word that comes twice keeps its first sounds. */
export function readLexicon(text: string): Lexicon {
  const lexicon = new Map<string, string>();
  for (const line of text.split("\n")) {
    const gap = line.indexOf(" ");
    const word = line.slice(0, gap);
    if (gap > 0 && !lexicon.has(word)) lexicon.set(word, line.slice(gap).replaceAll(" ", "").trim());
  }
  return lexicon;
}

export class Reader {
  readonly #pronunciation: Pronunciation;

  constructor(lexicon: Lexicon) {
    this.#pronunciation = new Pronunciation(lexicon);
  }

  soundsOf(sentence: string): string {
    const said = SAID.reduce((text, [sign, word]) => text.replace(sign, word), withNumbers(sentence));
    const pieces = said.match(PIECES) ?? [];
    let sounds = "";
    let next = "";
    for (const piece of pieces.toReversed()) {
      next = isWord(piece) ? this.#word(piece, next) : piece;
      sounds = `${isWord(piece) ? " " : ""}${next}${sounds}`;
    }
    return sounds.trim().replace(/^[.,!?;:…]+\s*/, "");
  }

  #word(word: string, next: string): string {
    const light = Object.hasOwn(LIGHT, word.toLowerCase()) ? LIGHT[word.toLowerCase()] : undefined;
    if (light && isWord(next)) return STARTS_WITH_VOWEL.test(next) ? light[1] : light[0];
    return this.#pronunciation.of(word);
  }
}

/** Letters and digits of one id are read apart, and a time or an amount keeps its signs until it is read. */
const withNumbers = (text: string) => numbersInWords(text.replace(/(?<=[A-Za-z])-?(?=\d)/g, " "));
