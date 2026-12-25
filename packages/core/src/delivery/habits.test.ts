/** What the AI found out about a person's habits becomes fields only where it fits the tool and keeps the issue whole. */
import type { TrackerAsk } from "@exploroo/protocol";
import { expect, test } from "vitest";
import type { Habit, Habits } from "../session/ports.js";
import { withHabits } from "./habits.js";

const text = { type: "string" };
const schema = {
  type: "object",
  required: ["title", "projectKey", "typeName"],
  properties: {
    title: text,
    description: text,
    projectKey: text,
    typeName: text,
    severity: { enum: ["minor", "major"] },
    more_fields: { type: "object" },
  },
};
const fields = { title: { text: "{title}" }, description: { text: "Kind: {kind}\n\n{body}" } };
const ask = (field: string): TrackerAsk => ({ field, name: field, help: "", options: [], required: true });
const asks = [ask("projectKey"), ask("typeName")];
const always = (field: string, name: string, value: unknown, words = String(value)): Habit => ({
  field,
  name,
  from: "your notes",
  value: { value: value as never, words },
});
const kinds = (field: string, name: string, ids: string[], words: string[]): Habit => {
  const said = (place: number) => ({ value: { id: ids[place] ?? "" }, words: words[place] ?? "" });
  return {
    field,
    name,
    from: "your notes",
    value: { bug: said(0), improvement: said(1), question: said(2) },
  };
};
const after = (known: Habit[], open: Habits["open"] = []) =>
  withHabits({ fields, asks }, { known, open }, schema);

test("[CHO-2.h] a value goes to its field, a custom one into the group for the rest, each with where it comes from", () => {
  const area = always("cf_7", "Service area", { id: "2" }, "Billing");
  const { fields: now, asks: left, learned } = after([always("projectKey", "Project", "ORD"), area]);
  expect(now).toEqual({
    ...fields,
    projectKey: { text: "ORD" },
    more_fields: { value: { cf_7: { id: "2" } }, says: { cf_7: "Service area: Billing" } },
  });
  expect(left).toEqual([ask("typeName")]);
  expect(learned).toEqual([
    { at: "projectKey", name: "Project", says: "ORD", from: "your notes" },
    { at: "more_fields", name: "Service area", says: "Billing", from: "your notes" },
  ]);
});

test("[CHO-2.j] a learned field with a list of the tracker can still be chosen anew", () => {
  const options = ["Billing", "Orders"].map((words, id) => ({ value: { id: String(id) }, words }));
  const [area] = after([{ ...always("cf_7", "Service area", { id: "0" }, "Billing"), options }]).learned;
  expect(area?.other).toMatchObject({
    field: "cf_7",
    group: "more_fields",
    required: false,
    options: [{ label: "Billing", value: { id: "0" } }, { label: "Orders" }],
  });
});

test("[CHO-2.h] a bug, an improvement and a question can each have their own value, in words or as data", () => {
  const type = kinds("type", "Type", ["1", "2", "3"], ["Defect", "Story", "Task"]);
  const flow = kinds("cf_9", "Flow", ["70", "71", "71"], ["Fix", "Idea", "Idea"]);
  const { fields: now, learned } = after([type, flow]);
  expect(now).toMatchObject({
    typeName: { text: "{kind}", translate: { bug: "Defect", improvement: "Story", question: "Task" } },
    more_fields: {
      value: { cf_9: { id: "{kind}" } },
      translate: { bug: "70", improvement: "71", question: "71" },
    },
  });
  expect(learned[0]?.says).toBe("bug as Defect, improvement as Story, question as Task");
  const third = kinds("cf_8", "Lane", ["5", "6", "7"], ["A", "B", "C"]);
  expect(after([flow, third]).learned.map(({ name }) => name)).toEqual(["Flow"]);
});

test("[CHO-2.h] the issue's own words stay, a form around them is taken, and what does not fit is left out", () => {
  expect(after([always("title", "Title", "[Web] {title}")]).fields.title).toEqual({ text: "[Web] {title}" });
  const odd = [
    always("title", "Title", "Always the same"),
    always("description", "Text", "{body} {secret}"),
    always("severity", "Severity", "enormous"),
  ];
  expect(after(odd)).toEqual({ fields, asks, learned: [] });
  const bare = withHabits(
    { fields, asks: [] },
    { known: [always("cf_7", "Area", "x")], open: [] },
    { properties: {} },
  );
  expect(bare.learned).toEqual([]);
});

test("[CHO-2.j] what nobody knows is asked with the tracker's own list, also for a field its tool does not name", () => {
  const options = [
    { value: { id: "2" }, words: "Billing" },
    { value: { id: "3" }, words: "Orders" },
  ];
  const { asks: left } = after(
    [always("projectKey", "Project", "ORD")],
    [
      { field: "type", name: "Type", help: "What it is.", options },
      { field: "cf_7", name: "Service area", help: "", options },
      { field: "projectKey", name: "Project", help: "", options: [] },
    ],
  );
  expect(left).toEqual([
    {
      field: "typeName",
      name: "Type",
      help: "What it is.",
      required: true,
      options: [
        { label: "Billing", value: "Billing" },
        { label: "Orders", value: "Orders" },
      ],
    },
    {
      field: "cf_7",
      group: "more_fields",
      name: "Service area",
      help: "",
      required: true,
      options: options.map(({ value, words }) => ({ label: words, value })),
    },
  ]);
});
