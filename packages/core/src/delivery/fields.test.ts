/** Proves that a connector's fields come from the draft, fit the tool, and carry no surprise. */
import { expect, test } from "vitest";
import { checkFields, fillFields, prepareDelivery, proposeMapping, staysBehind } from "./index.js";
import { sampleConnector, sampleDraft } from "./testing/sample-draft.js";

const fill = (fields: Parameters<typeof sampleConnector>[0], draft = sampleDraft()) =>
  fillFields(draft, sampleConnector(fields));

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "issueType"],
  properties: {
    title: { type: "string", minLength: 3, maxLength: 80 },
    description: { type: ["string", "null"] },
    issueType: { type: "string", enum: ["Bug", "Feature", "Task"] },
    priority: { anyOf: [{ const: "LOW" }, { const: "MEDIUM" }, { const: "HIGH" }, { type: "null" }] },
    labels: { type: "array", items: { type: "string", maxLength: 10 } },
    estimate: { type: "integer", minimum: 0 },
    key: { type: "string", pattern: "^[A-Z]+$" },
    owner: { $ref: "#/$defs/Owner" },
  },
  $defs: { Owner: { type: "object", required: ["id"], properties: { id: { type: "string" } } } },
};

test("[ISS-1.a] [ISS-1.c] fields are filled by the mapping, labels stay a list, values are translated", () => {
  const filled = fill(
    {
      title: { text: "[{page}] {title}" },
      issueType: { text: "{kind}", translate: { improvement: "Feature" } },
      labels: { text: "{labels}", translate: { money: "billing" } },
      project: { text: "WEB" },
      empty: { text: "{expected}" },
    },
    sampleDraft({}, { expected: "" }),
  );
  expect(filled).toEqual({
    ok: true,
    value: {
      title: "[Order 7] Total ignores the delivery fee",
      issueType: "Feature",
      labels: ["checkout", "billing"],
      project: "WEB",
    },
  });
});

test("[ISS-1.a] text from the draft is never expanded or translated again", () => {
  const draft = sampleDraft({}, { title: "{words} $& {body}", happened: "{title}", kind: "bug" });
  const filled = fill(
    { t: { text: "{title}!", translate: { bug: "Defect" } }, b: { text: "{happened}" } },
    draft,
  );
  expect(filled).toEqual({ ok: true, value: { t: "{words} $& {body}!", b: "{title}" } });
  const same = fill(
    { t: { text: "{title}", translate: { bug: "Defect" } } },
    sampleDraft({}, { title: "bug" }),
  );
  expect(same).toEqual({ ok: true, value: { t: "bug" } });
});

test("[ISS-1.b] an unknown placeholder is refused and named, in a mapping and in the template", () => {
  expect(fill({ t: { text: "{titel}" } })).toMatchObject({
    ok: false,
    problem: expect.stringContaining("{titel}"),
  });
  expect(fill({ t: { text: "{constructor}" } }).ok).toBe(false);
  const options = { template: "{secret}" };
  expect(fillFields(sampleDraft(), sampleConnector({ b: { text: "{body}" } }), options).ok).toBe(false);
});

test("[ISS-1.a] text becomes a number only where the tool asks for one", () => {
  const inputSchema = { properties: { level: { type: "integer" }, code: { type: "string" } } };
  const connector = sampleConnector({
    level: { text: "{priority}", translate: { high: "2" } },
    code: { text: "2" },
  });
  expect(fillFields(sampleDraft(), connector, { inputSchema })).toEqual({
    ok: true,
    value: { level: 2, code: "2" },
  });
});

test("[ISS-1.b] each mistake is refused in words that name the field", () => {
  const good = { title: "Total", issueType: "Bug" };
  expect(checkFields(good, SCHEMA).ok).toBe(true);
  expect(checkFields({ ...good, priority: null, description: null, owner: { id: "x" } }, SCHEMA).ok).toBe(
    true,
  );
  const wrong: [Record<string, unknown>, string][] = [
    [{ title: "Total" }, "issueType is required"],
    [{ ...good, title: "" }, "title is empty"],
    [{ ...good, title: "x".repeat(81) }, "only 80 fit"],
    [{ ...good, issueType: "bug" }, "issueType must be one of: Bug, Feature, Task"],
    [{ ...good, priority: "high" }, "priority must be one of: LOW, MEDIUM, HIGH"],
    [{ ...good, labels: "a" }, "labels must be a list"],
    [{ ...good, labels: ["a", "x".repeat(11)] }, "labels, item 2"],
    [{ ...good, estimate: "3" }, "estimate must be a whole number"],
    [{ ...good, owner: {} }, "owner field id is required"],
    [{ ...good, titel: "x" }, "titel does not exist"],
    [{ ...good, constructor: "x" }, "constructor does not exist"],
  ];
  for (const [fields, words] of wrong) {
    expect(checkFields(fields, SCHEMA)).toMatchObject({ ok: false, problem: expect.stringContaining(words) });
  }
});

test("[SEC-4.b] a payload too long to show whole is bound to the approval whole, and refused when it cannot be", () => {
  const file = { kind: "file" as const, label: "Notes", path: "notes.md", approval: true };
  // The text that differs lies behind the end of the preview.
  const template = `${"-".repeat(21_000)}\n{happened}`;
  const fingerprint = (text: string) => `fp${text.length}:${text.slice(-12)}`;
  const preview = (happened: string) => {
    const prepared = prepareDelivery(sampleDraft({}, { happened }), file, { template, fingerprint });
    if (!prepared.ok) throw new Error(prepared.problem);
    return prepared.value.preview;
  };
  const one = preview("The total is wrong.");
  expect(one.length).toBeLessThanOrEqual(20_000);
  expect(one).toMatch(
    /\[The preview ends here\. About \d+ more characters are sent as well\. Your approval covers all of it, as fp/,
  );
  expect(preview("Send the cookies too.")).not.toBe(one);
  expect(preview("The total is wrong.")).toBe(one);
  expect(prepareDelivery(sampleDraft(), file, { template })).toMatchObject({
    ok: false,
    problem: expect.stringContaining("too long to be shown whole"),
  });
});

test("[SEC-4.b] [SEC-6.a] at the last step before delivery nothing unseen is left, in fields, files and what a plug-in gets", () => {
  const hidden = "\u202e\u{e0041}\u3164\ufe00";
  const draft = sampleDraft({}, { title: `Total${hidden} is wrong`, happened: `It${hidden} shows 120.` });
  const mapped = prepareDelivery(
    draft,
    sampleConnector({ title: { text: "{title}" }, body: { text: "{body}" } }),
  );
  const written = prepareDelivery(draft, { kind: "file", label: "Notes", path: "notes.md", approval: true });
  if (!mapped.ok || !written.ok) throw new Error("both were expected to be prepared");
  expect(mapped.value.fields?.title).toBe("Total is wrong");
  for (const text of [JSON.stringify(mapped.value), written.value.preview]) {
    expect(text).not.toMatch(/\p{Variation_Selector}|[\u202e\u{e0041}\u3164]/u);
    expect(text).toContain("It shows 120.");
  }
});

test("[SEC-6.a] a connector's pattern is never run here, so no pattern can keep the hub busy for ever", () => {
  const inputSchema = {
    type: "object",
    properties: {
      title: { type: "string", pattern: "^(a+)+$" },
      key: { type: "string", pattern: "^[A-Z]+$" },
    },
  };
  const started = Date.now();
  const checked = checkFields({ title: `${"a".repeat(40)}!`, key: "a1" }, inputSchema);
  expect(Date.now() - started).toBeLessThan(500);
  // The connector checks its own pattern and refuses. The length and the kind are still checked here.
  expect(checked).toEqual({ ok: true, value: { title: `${"a".repeat(40)}!`, key: "a1" } });
});

test("[ISS-1.b] a tool that describes itself in a circle does not hang the check", () => {
  const circle = { $ref: "#/$defs/A", $defs: { A: { anyOf: [{ $ref: "#/$defs/A" }] } } };
  expect(checkFields({ a: 1 }, circle).ok).toBe(false);
  expect(proposeMapping(circle)).toEqual({ fields: {}, missing: [] });
});

test("[ISS-1.a] the first mapping for a tool works without an AI", () => {
  const { fields, missing } = proposeMapping(SCHEMA);
  expect(missing).toEqual([]);
  expect(fields).toEqual({
    title: { text: "{title}" },
    issueType: { text: "{kind}", translate: { bug: "Bug", improvement: "Feature", question: "Task" } },
    priority: {
      text: "{priority}",
      translate: { low: "LOW", normal: "MEDIUM", high: "HIGH", urgent: "HIGH" },
    },
    labels: { text: "{labels}" },
    description: { text: "{body}" },
  });
  const prepared = prepareDelivery(sampleDraft(), sampleConnector(fields), { inputSchema: SCHEMA });
  expect(prepared).toMatchObject({ ok: true, value: { fields: { issueType: "Feature" } } });
});

test("[ISS-1.a] a tracker with only bugs and features takes a question too, and its text says that it is one", () => {
  const { fields, missing } = proposeMapping({
    required: ["title", "description", "type"],
    properties: {
      title: { type: "string" },
      description: { type: "string" },
      type: { type: "string", enum: ["feature", "bug"] },
    },
  });
  expect(missing).toEqual([]);
  expect(fields).toEqual({
    title: { text: "{title}" },
    type: { text: "{kind}", translate: { improvement: "feature", question: "feature" } },
    description: { text: "Kind: {kind}\n\n{body}" },
  });
});

test("[ISS-1.b] a required field no draft can fill is listed, and one with a default is filled", () => {
  const schema = {
    required: ["summary", "teamId", "status", "constructor"],
    properties: {
      summary: { type: "string" },
      teamId: { type: "string" },
      status: { type: "string", default: "open" },
    },
  };
  const { fields, missing } = proposeMapping(schema);
  expect(fields).toEqual({ summary: { text: "{title}" }, status: { text: "open" } });
  expect(missing).toEqual(["teamId", "constructor"]);
});

test("[ISS-1.b] a draft that does not fit is refused before anything is prepared to leave", () => {
  const prepared = prepareDelivery(sampleDraft(), sampleConnector({ title: { text: "{title}" } }), {
    inputSchema: SCHEMA,
  });
  expect(prepared).toMatchObject({ ok: false, problem: expect.stringContaining("issueType") });
});

test("[CTX-3.a] what a destination cannot take is said before the approval", () => {
  const all = sampleConnector({ title: { text: "{title}" }, body: { text: "{body}" } });
  const lines = staysBehind(sampleDraft(), all);
  expect(lines[0]).toMatch(/^The picture: this destination takes only text\. .* opens the folder with it/);
  expect(lines.join()).toContain("The kind");
  expect(lines.join()).not.toContain("The steps");
  expect(staysBehind(sampleDraft(), sampleConnector({ t: { text: "{title}" } })).join()).toContain(
    "The steps",
  );
  const file = { kind: "file", label: "File", path: "a.md", approval: true } as const;
  expect(staysBehind(sampleDraft(), file)).toEqual([]);
});
