/** A guess at how a word sounds from its letters, for names no list holds. In the sounds of the voice model. */

const VOWEL = /[aeiouy]/;

/** The longest first. */
const SOUNDS: [letters: string, sound: string][] = [
  ["tion", "ʃən"],
  ["sion", "ʒən"],
  ["tch", "ʧ"],
  ["igh", "I"],
  ["sch", "ʃ"],
  ["oo", "u"],
  ["ee", "i"],
  ["ea", "i"],
  ["ie", "i"],
  ["ei", "A"],
  ["ai", "A"],
  ["ay", "A"],
  ["oa", "O"],
  ["ow", "O"],
  ["ou", "W"],
  ["oi", "Y"],
  ["oy", "Y"],
  ["au", "ɔ"],
  ["aw", "ɔ"],
  ["ew", "u"],
  ["ue", "u"],
  ["ar", "ɑɹ"],
  ["er", "əɹ"],
  ["ir", "ɜɹ"],
  ["ur", "ɜɹ"],
  ["or", "ɔɹ"],
  ["ch", "ʧ"],
  ["sh", "ʃ"],
  ["th", "θ"],
  ["ph", "f"],
  ["ck", "k"],
  ["ng", "ŋ"],
  ["qu", "kw"],
  ["wh", "w"],
  ["cz", "ʧ"],
  ["sz", "ʃ"],
];
const ONE: Record<string, string> = {
  a: "æ",
  b: "b",
  c: "k",
  d: "d",
  e: "ɛ",
  f: "f",
  g: "ɡ",
  h: "h",
  i: "ɪ",
  j: "ʤ",
  k: "k",
  l: "l",
  m: "m",
  n: "n",
  o: "ɑ",
  p: "p",
  q: "k",
  r: "ɹ",
  s: "s",
  t: "t",
  u: "ʌ",
  v: "v",
  w: "w",
  x: "ks",
  y: "i",
  z: "z",
};
/** A vowel sounds like its name before one consonant and a silent e. */
const LONG: Record<string, string> = { a: "A", e: "i", i: "I", o: "O", u: "u" };
const LAST: Record<string, string> = { a: "ə", i: "i", o: "O", u: "u", e: "" };

/** One letter, by what stands around it. */
function soundOfOne(rest: string, isStart: boolean): string {
  const [first = "", second = "", third = ""] = rest;
  const plain = ONE[first] ?? "";
  if (rest.length === 1 && !isStart) return LAST[first] ?? plain;
  if (rest.length === 3 && third === "e" && !VOWEL.test(second)) return LONG[first] ?? plain;
  if (first === "c" && /[eiy]/.test(second)) return "s";
  return first === "y" && VOWEL.test(second) ? "j" : plain;
}

/** In "mirage" the r begins the next syllable, and in "mirth" it does not. */
const isSplit = (letters: string, rest: string) =>
  /^[aeiou]r$/.test(letters) && VOWEL.test(rest[letters.length] ?? "");

function soundAt(word: string, at: number): [sound: string, length: number] {
  const rest = word.slice(at);
  const group = SOUNDS.find(([letters]) => rest.startsWith(letters) && !isSplit(letters, rest));
  if (group) return [group[1], group[0].length];
  return [soundOfOne(rest, at === 0), rest[0] === rest[1] ? 2 : 1];
}

const STRESSED = /[AIOWYQaeiouæɑɔɛɜɪʊʌ]/;

export function soundsOfLetters(word: string): string {
  const bare = word
    .toLowerCase()
    .normalize("NFD")
    .replace(/[^a-z]/g, "");
  let sounds = "";
  for (let at = 0; at < bare.length; ) {
    const [sound, length] = soundAt(bare, at);
    sounds += sound;
    at += length;
  }
  return sounds.replace(STRESSED, (vowel) => `ˈ${vowel}`);
}
