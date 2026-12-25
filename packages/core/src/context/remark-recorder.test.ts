/** Proves that marks land where the person meant them. */
import { type Mark, Words } from "@exploroo/protocol";
import { expect, test } from "vitest";
import { RemarkRecorder } from "./remark-recorder.js";
import { mark, place, seeded, target, view } from "./testing/samples.js";

/** Words of 200 ms with 100 ms between them: word n is spoken from n * 300 to n * 300 + 200. */
function heard(text: string) {
  const words = text.split(" ").map((word, index) => ({
    text: word.replace(/[.,?!]/g, ""),
    start: index * 300,
    end: index * 300 + 200,
  }));
  return { text, words, final: true };
}

function begin(mode: "voice" | "text") {
  return new RemarkRecorder({ type: "remark", id: "r1", phase: "begin", mode, at: 5000, place, view });
}

function speak(text: string, marks: Mark[] = [], rests: [number, string][] = []) {
  const recorder = begin("voice");
  for (const one of marks) recorder.take({ type: "remark", id: "r1", phase: "mark", mark: one });
  for (const [at, name] of rests) {
    recorder.take({ type: "remark", id: "r1", phase: "rest", at, target: target(name) });
  }
  recorder.heard(heard(text));
  return recorder.finish().words;
}

function type(text: string, marks: Mark[]) {
  const recorder = begin("text");
  for (const one of marks) recorder.take({ type: "remark", id: "r1", phase: "mark", mark: one });
  recorder.take({ type: "remark", id: "r1", phase: "end", at: 9000, text });
  return recorder.finish().words.text;
}

test("[TLK-4.a] two marks land beside the words spoken at their moments", () => {
  const { text } = speak("This total does not match the quote.", [mark(1, 400), mark(2, 1900)]);
  expect(text).toBe("This total [1] does not match the quote [2].");
});

test("[TLK-4.a] any mark at any moment lands within one word", () => {
  const random = seeded(7);
  for (let run = 0; run < 300; run++) {
    const length = 1 + random(30);
    const at = random(length * 300);
    const { text } = speak(Array.from({ length }, (_, index) => `w${index}`).join(" "), [mark(1, at)]);
    const before = text.split(" ").indexOf("[1]") - 1;
    expect(Math.abs(before - at / 300)).toBeLessThanOrEqual(1);
  }
});

test("[TLK-4.a] a mark before the first or after the last word is not lost", () => {
  expect(speak("Looks wrong.", [mark(1, 0), mark(2, 60_000)]).text).toBe("Looks [1] wrong [2].");
});

test("[TLK-4.b] without a click, this and that one take what the pointer rested on at the word", () => {
  const { text, marks } = speak(
    "This is bigger than that one, right?",
    [],
    [
      [0, "total"],
      [1000, "quote"],
    ],
  );
  expect(text).toBe("This [1] is bigger than that one [2], right?");
  expect(marks.map((one) => [one.number, one.target.name, one.how])).toEqual([
    [1, "total", "rested"],
    [2, "quote", "rested"],
  ]);
});

test("[TLK-4.b] a click for this is not doubled by the pointer resting there", () => {
  const { text, marks } = speak("This label here is cut off", [mark(1, 350)], [[0, "m1"]]);
  expect(text).toBe("This label [1] here is cut off");
  expect(marks).toHaveLength(1);
});

test("[TLK-4.b] a click for the first thing does not swallow the second", () => {
  const { text, marks } = speak(
    "Compare this with that",
    [mark(1, 350)],
    [
      [0, "m1"],
      [800, "other"],
    ],
  );
  expect(text).toBe("Compare this [1] with that [2]");
  expect(marks[1]?.target.name).toBe("other");
});

test("[TLK-4.b] a click wins over an older place where the pointer rested", () => {
  const { text, marks } = speak("This is wrong", [mark(1, 150)], [[0, "old"]]);
  expect(text).toBe("This [1] is wrong");
  expect(marks.map((one) => one.target.name)).toEqual(["m1"]);
});

test("[TLK-4.b] one click is written once, beside the this that means it, however early it came", () => {
  const cart = "When I add this to the cart, it says something went wrong";
  const { text, marks } = speak(cart, [mark(1, 0)], [[0, "m1"]]);
  expect(text).toBe("When I add this [1] to the cart, it says something went wrong");
  expect(marks.map(({ number, how }) => [number, how])).toEqual([[1, "picked"]]);
});

test("[TLK-4.b] a second this for the same element does not write its mark again", () => {
  const words = "This is far too small and nobody can read this at all";
  expect(speak(words, [mark(1, 100)], [[0, "m1"]]).text).toBe(words.replace("This", "This [1]"));
  expect(speak(words, [], [[0, "m1"]]).text).toBe(words.replace("This", "This [1]"));
});

test("[TLK-4.b] that which only joins two sentences points at nothing", () => {
  expect(speak("I think that the total is wrong", [], [[0, "logo"]]).marks).toEqual([]);
});

test("the twenty marks a remark can hold are never exceeded", () => {
  const rests = Array.from({ length: 30 }, (_, index): [number, string] => [index * 300, `e${index}`]);
  const words = speak(Array.from({ length: 30 }, () => "this").join(" "), [], rests);
  expect(Words.safeParse(words).success).toBe(true);
  expect(words.marks).toHaveLength(20);
});

test("[TLK-1.b] typed marks stay where they were typed, and forgotten ones go to the end", () => {
  expect(type("[2] is not [1].", [mark(1, 0), mark(2, 5)])).toBe("[2] is not [1].");
  expect(type("Cut off. ", [mark(1, 0), mark(2, 5)])).toBe("Cut off. [1] [2]");
  expect(type("", [mark(1, 0)])).toBe("[1]");
});

test("the longest typed remark keeps its marks and stays valid", () => {
  const text = type("a ".repeat(4000), [mark(1, 0)]);
  expect(text.length).toBeLessThanOrEqual(8000);
  expect(text.endsWith("[1]")).toBe(true);
});

test("words without times, silence and late partial words lose nothing", () => {
  const recorder = begin("voice");
  recorder.take({ type: "remark", id: "r1", phase: "mark", mark: mark(1, 100) });
  expect(recorder.finish().words.text).toBe("[1]");
  recorder.heard({ text: "It is wrong.", words: [], final: true });
  recorder.heard({ ...heard("It is"), final: false });
  expect(recorder.finish()).toMatchObject({
    startedAt: 5000,
    words: { text: "It is wrong. [1]", spoken: true },
  });
});
