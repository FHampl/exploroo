/** Keeps mark numbers apart when words of several remarks come together in one draft. */
import type { Mark, Words } from "@exploroo/protocol";

const MOST_MARKS = 20;
const TAG = /\[(\d{1,2})\]/g;

export const highestMark = (words: readonly Words[]) =>
  Math.max(0, ...words.flatMap(({ marks }) => marks.map((mark) => mark.number)));

/** Moves every mark number up by `by`, in the marks and in the text. A mark past the twentieth is left out. */
export function shiftMarks(words: Words, by: number): Words {
  if (by === 0 || words.marks.length === 0) return words;
  const numbers = new Set(words.marks.map((mark) => mark.number));
  const text = words.text.replace(TAG, (tag, digits: string) => {
    const number = Number(digits);
    if (!numbers.has(number)) return tag;
    return number + by <= MOST_MARKS ? `[${number + by}]` : "";
  });
  const marks = words.marks
    .filter((mark) => mark.number + by <= MOST_MARKS)
    .map((mark) => ({ ...mark, number: mark.number + by }));
  return { ...words, text, marks };
}

/** The words with only the marks a draft is about. No numbers means all of them. */
export function onlyMarks(words: Words, numbers: readonly number[]): Words {
  if (numbers.length === 0) return words;
  return { ...words, marks: words.marks.filter((mark) => numbers.includes(mark.number)) };
}

/** Adds words to those of a draft. The same words said once stay once, with the marks of both. */
export function joinWords(before: readonly Words[], added: readonly Words[]): Words[] {
  const joined = before.map((words) => ({ ...words }));
  for (const words of added) {
    const same = joined.find((one) => one.text === words.text && one.spoken === words.spoken);
    if (same) {
      const known = new Set(same.marks.map((mark) => mark.number));
      const more = words.marks.filter((mark: Mark) => !known.has(mark.number));
      same.marks = [...same.marks, ...more].sort((a, b) => a.number - b.number);
    } else {
      joined.push(shiftMarks(words, highestMark(joined)));
    }
  }
  return joined;
}
