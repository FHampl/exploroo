/** Proves that a mistake made by hand is found on the right line. */
import { expect, test } from "vitest";
import { lineOf, lineOfSyntaxError } from "./line-of.js";

const TEXT = `{
  "sites": [
    { "origin": "http://a.test" },
    { "origin": "http://b.test, [not a list]",
      "readValues": "yes" }
  ],
  "issue": { "words": {
      "bug": "" } }
}`;

test("CUS-1.a: the line of a setting is found, or that of the closest one around it", () => {
  expect(lineOf(TEXT, ["sites", "1"])).toBe(4);
  expect(lineOf(TEXT, ["sites", "1", "readValues"])).toBe(5);
  expect(lineOf(TEXT, ["issue", "words", "bug"])).toBe(8);
  expect(lineOf(TEXT, ["issue", "words", "question"])).toBe(7);
  expect(lineOf(TEXT, ["nothing"])).toBe(1);
});

test("CUS-1.a: the line where the file stops being JSON is found", () => {
  expect(lineOfSyntaxError(TEXT)).toBeUndefined();
  expect(lineOfSyntaxError('{\n  "ai": "codex"\n  "destination": "report"\n}')).toBe(3);
  expect(lineOfSyntaxError('{\n  "ai": "codex"\n')).toBe(2);
});
