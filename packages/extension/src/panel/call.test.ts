/** What a person reads of a call before approving it. */
import { expect, test } from "vitest";
import { noteUnder, readCall } from "./call.js";

const preview = (fields: unknown) => `create_issue\n${JSON.stringify(fields, null, 2)}`;

test("[ISS-1.d] every field of a call has a line, in words, with the tracker's own names for its numbers", () => {
  const fields = {
    projectKey: "ORD",
    issue_type: "Bug",
    labels: ["orders", "by-hand"],
    extra: { field_7: { id: "302" }, due: { days: 3 } },
  };
  expect(readCall(preview(fields), { field_7: "Service area: Billing" })).toEqual([
    { name: "Project key", value: "ORD", more: 0 },
    { name: "Issue type", value: "Bug", more: 0 },
    { name: "Labels", value: "orders, by-hand", more: 0 },
    { name: "Service area", value: "Billing", more: 0 },
    { name: "Extra, Due, Days", value: "3", more: 0 },
  ]);
});

test("[ISS-1.d] a long text is cut between words, and says how much is left out", () => {
  const text = "word ".repeat(100).trim();
  const [line] = readCall(preview({ description: text })) ?? [];
  const start = line?.value.replace(" …", "") ?? "";
  expect(text.startsWith(start)).toBe(true);
  expect(start.endsWith("word")).toBe(true);
  expect(line?.more).toBe(text.length - start.length);
});

test("[ISS-1.d] a text with headings reads as one line", () => {
  const [line] = readCall(preview({ body: "The total is off.\n\n### Expected\n\n1,254.00" })) ?? [];
  expect(line?.value).toBe("The total is off. Expected: 1,254.00");
});

test("[SEC-4.b] a character that draws nothing shows as its number, in names too", () => {
  const [line] = readCall(preview({ "ti\u202Etle": "a\u202Eb" })) ?? [];
  expect(line?.value).toBe("a\\u202eb");
  expect(line?.name.toLowerCase()).toContain("\\u202e");
});

test("[ISS-1.d] the text of a file and a call that was cut are no call to sum up", () => {
  expect(readCall("# Title\n\n{ not a call }")).toBeUndefined();
  expect(readCall(`${preview({ a: "b" }).slice(0, -1)}\n[The preview ends here.]`)).toBeUndefined();
});

test("[SPD-3.f] what the hub says under a call is told apart from its fields", () => {
  const note = "Once it is logged, its picture is uploaded with create_upload and add_attachments.";
  const whole = `${preview({ title: "a\n}\n\nb" })}\n\n${note}`;
  expect(readCall(whole)).toEqual([{ name: "Title", value: "a } b", more: 0 }]);
  expect(noteUnder(whole)).toBe(note);
  expect(noteUnder(preview({ title: "a" }))).toBe("");
});
