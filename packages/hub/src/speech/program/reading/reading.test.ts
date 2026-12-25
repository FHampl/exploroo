/** What the voice says for the things an app shows: nothing is left out, and numbers come as a person says them. */
import { expect, test } from "vitest";
import { Reader, readLexicon } from "./index.js";
import { numbersInWords } from "./numbers.js";

const reader = new Reader(
  readLexicon(
    [
      "the ð i",
      "to t u",
      "a A",
      "u j ˈ u",
      "r ˈ ɑ ɹ",
      "l ˈ ɛ l",
      "drop d ɹ ˈ ɑ p",
      "down d ˈ W n",
      "order ˈ ɔ ɹ d ə ɹ",
      "task t ˈ æ s k",
      "sync s ˈ ɪ ŋ k",
      "return ɹ ə t ˈ ɜ ɹ n",
      "save s ˈ A v",
      "save x",
    ].join("\n"),
  ),
);
const sounds = (text: string) => reader.soundsOf(text);

test("[TLK-2.e] numbers are said the way a person says them", () => {
  const said = (text: string) =>
    numbersInWords(text)
      .replace(/\s+(?=[ ,]|$)/g, "")
      .trim();
  expect(said("$1,254.50")).toBe("one thousand two hundred fifty four dollars and fifty cents");
  expect(said("$1,284.00 at 15%")).toBe("one thousand two hundred eighty four dollars at fifteen percent");
  expect(said("a 404 error and a 500 error")).toBe("a four oh four error and a five hundred error");
  expect(said("10:30, 9:05 and 8:00")).toBe("ten thirty, nine oh five and eight");
  expect(said("3.75, 007, 20 and 1000000")).toBe(
    "three point seven five, oh oh seven, twenty and one million",
  );
  expect(said("1234567890123")).toBe("one two three four five six seven eight nine oh one two three");
});

test("[TLK-2.e] a word that is not in the list is said all the same", () => {
  expect(sounds("dropdown")).toBe("dɹˈɑpdˌWn");
  expect(sounds("TaskSync returns")).toBe("tˈæsksˌɪŋk ɹətˈɜɹnz");
  expect(sounds("saved, saving")).toBe("sˈAvd, sˈAvɪŋ");
  expect(sounds("URL")).toBe("jˌuˌɑɹˈɛl");
  expect(sounds("URLs")).toBe("jˌuˌɑɹˈɛlz");
  // The large list has these with a hard g.
  expect(sounds("Signup, signin")).toBe("sˈInˌʌp, sˈInˌɪn");
  expect(sounds("Exploroo")).toBe("ɪksplˈɔɹu");
  for (const strange of ["Frantisek", "Zuzana", "Žižkov", "xkcd", "constructor", "__proto__"])
    expect(sounds(`${strange}.`).length, strange).toBeGreaterThan(0);
});

test("[TLK-2.e] small words are light, and signs become words or pauses", () => {
  expect(sounds("the drop")).toBe("ðə dɹˈɑp");
  expect(sounds("the order")).toBe("ði ˈɔɹdəɹ");
  expect(sounds("drop to the path")).toBe("dɹˈɑp tə ðə pˈæθ");
  expect(sounds("Save — order?")).toBe("sˈAv, ˈɔɹdəɹ?");
  expect(sounds("...")).toBe("");
  // Nothing it could say: the browser's voice is asked instead.
  expect(sounds("日本")).toBe("");
});
