/** What a person types for a field of a tracker, and what the settings keep of it. */
import { expect, test } from "vitest";
import { mappingFrom, renamedBy, shownText } from "./mapping.js";

test("[ISS-6.c] text stays text, data becomes data, and a placeholder is no data", () => {
  expect(mappingFrom("{title}")).toEqual({ text: "{title}" });
  expect(mappingFrom("3")).toEqual({ text: "3" });
  expect(mappingFrom('{"cf_7":{"id":"2"}}')).toEqual({ value: { cf_7: { id: "2" } } });
  expect(mappingFrom('["{kind}"]')).toEqual({ value: ["{kind}"] });
  expect(mappingFrom('{"half": ')).toEqual({ text: '{"half": ' });
});

test("[ISS-6.c] each kind can have the tracker's own word, and a word that is ours is not kept", () => {
  const before = { text: "{kind}" };
  expect(renamedBy(before)).toEqual(["bug", "improvement", "question"]);
  const words: Record<string, string> = { bug: "Bug", improvement: "Story", question: "question" };
  expect(mappingFrom("{kind}", before, (ours) => words[ours] ?? "")).toEqual({
    text: "{kind}",
    translate: { bug: "Bug", improvement: "Story" },
  });
});

test("[ISS-6.c] a value that was not touched stays as it was, with its words", () => {
  const before = { value: { cf_7: { id: "2" } }, says: { cf_7: "Service area: Billing" } };
  expect(mappingFrom(shownText(before), before)).toEqual(before);
});
