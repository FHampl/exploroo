/** Finds how one word sounds: from the short list of our own, the large list of the pack, its parts, or its letters. */
import { soundsOfLetters } from "./letters.js";

/** The pack's list, from a word in small letters to its sounds. */
export type Lexicon = ReadonlyMap<string, string>;

/** Words of our trade that the large list leaves out or says wrong. */
const OWN: Record<string, string> = {
  exploroo: "ɪksplˈɔɹu",
  signup: "sˈInˌʌp",
  signin: "sˈInˌɪn",
  readme: "ɹˈidmˌi",
  todo: "tədˈu",
  gif: "ɡˈɪf",
  jpg: "ʤˈApˌɛɡ",
  kubernetes: "kˌubəɹnˈɛtiz",
  json: "ʤˈAsᵊn",
  sql: "sˈikwəl",
  oauth: "ˈO ˌɔθ",
  gui: "ɡˈui",
  github: "ɡˈɪthˌʌb",
  linux: "lˈɪnəks",
  localhost: "lˈOkᵊlhˌOst",
  regex: "ɹˈɛʤˌɛks",
  async: "ˈAsˌɪŋk",
  vs: "vˈɜɹsəs",
  etc: "ɛtsˈɛtəɹə",
};
/** Joined parts with this many letters at least, or "together" would become "to get her". */
const SHORTEST_PART = 3;
const VOICELESS = /[ptkfθ]$/;
const HISSING = /[szʃʒʧʤ]$/;

const plural = (stem: string) => stem + (HISSING.test(stem) ? "ᵻz" : VOICELESS.test(stem) ? "s" : "z");
const past = (stem: string) => stem + (/[td]$/.test(stem) ? "ᵻd" : /[ptkfθsʃʧ]$/.test(stem) ? "t" : "d");
const going = (stem: string) => `${stem}ɪŋ`;

/** Endings, what may stand before them in the list, and what they add to the sound. */
const ENDINGS: [ending: RegExp, stems: (word: string) => string[], add: (stem: string) => string][] = [
  [/(?:'s|s')$/, (word) => [word.replace(/'?s'?$/, "")], plural],
  [/ies$/, (word) => [`${word.slice(0, -3)}y`], plural],
  [/s$/, (word) => [word.slice(0, -1), word.replace(/es$/, "")], plural],
  [/ed$/, (word) => [word.slice(0, -2), word.slice(0, -1), word.slice(0, -3)], past],
  [/ing$/, (word) => [word.slice(0, -3), `${word.slice(0, -3)}e`, word.slice(0, -4)], going],
];

export class Pronunciation {
  readonly #lexicon: Lexicon;

  constructor(lexicon: Lexicon) {
    this.#lexicon = lexicon;
  }

  /** The word as it stands in the text, with its capitals. */
  of(word: string): string {
    const small = word.toLowerCase();
    const isShout = /^[A-Z]{2,5}s?$/.test(word);
    if (isShout && !(small in OWN) && !(/^[A-Z]{4,}$/.test(word) && this.#listed(small)))
      return this.#spelled(word);
    return this.#known(small) ?? this.#ofPieces(word) ?? this.#spelledOrGuessed(small);
  }

  #listed(small: string): string | undefined {
    return OWN[small] ?? this.#lexicon.get(small);
  }

  #known(small: string): string | undefined {
    return this.#listed(small) ?? this.#withEnding(small) ?? this.#joined(small);
  }

  #withEnding(small: string): string | undefined {
    for (const [ending, stems, add] of ENDINGS) {
      if (!ending.test(small)) continue;
      const stem = stems(small).find((one) => one.length > 1 && this.#listed(one) !== undefined);
      if (stem !== undefined) return add(this.#listed(stem) ?? "");
    }
    return undefined;
  }

  /** "dropdown" is "drop" and "down". The most even cut is the likeliest one. */
  #joined(small: string): string | undefined {
    const cuts = Array.from({ length: Math.max(0, small.length - 1) }, (_, at) => at + 1)
      .filter((at) => at >= SHORTEST_PART && small.length - at >= SHORTEST_PART)
      .sort((a, b) => Math.abs(a - small.length / 2) - Math.abs(b - small.length / 2));
    for (const at of cuts) {
      const first = this.#listed(small.slice(0, at));
      const second = this.#listed(small.slice(at)) ?? this.#withEnding(small.slice(at));
      if (first && second) return first + second.replaceAll("ˈ", "ˌ");
    }
    return undefined;
  }

  /** "PageTitle" and "orderTotal" are two words each. */
  #ofPieces(word: string): string | undefined {
    const pieces = word.split(/(?<=[a-z])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])/);
    return pieces.length > 1 ? pieces.map((piece) => this.of(piece)).join(" ") : undefined;
  }

  #spelled(word: string): string {
    const isMany = /[A-Z]s$/.test(word);
    const letters = [...(isMany ? word.slice(0, -1) : word).toLowerCase()].map((letter) =>
      this.#letter(letter),
    );
    // The weight is on the last letter: "u r L".
    const sounds = letters
      .map((sound, at) => (at === letters.length - 1 ? sound : sound.replaceAll("ˈ", "ˌ")))
      .join("");
    return isMany ? plural(sounds) : sounds;
  }

  #letter(letter: string): string {
    return this.#lexicon.get(letter) ?? soundsOfLetters(letter);
  }

  #spelledOrGuessed(small: string): string {
    const isSayable = /[aeiouy]/.test(small.normalize("NFD"));
    return isSayable ? soundsOfLetters(small) : this.#spelled(small);
  }
}
