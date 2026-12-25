/** Where the value of a wanted field goes, also when the tool calls that field something else. */
import { expect, test } from "vitest";
import { isFilledByIssue, placeValue } from "./place-value.js";

const want = { field: "issuetype", name: "Issue Type" };
const task = { want, value: { id: "10035" }, label: "Task" };
const schema = {
  type: "object",
  properties: { issueTypeName: { type: "string" }, more_fields: { type: "object" } },
};

test("[ISS-6.b] a value goes to the field that the settings already send, in the form it takes", () => {
  expect(placeValue({ issueTypeName: { text: "Bug" } }, task, undefined)).toEqual({
    issueTypeName: { text: "Task" },
  });
  expect(placeValue({ issue_type_id: { text: "1" } }, task, undefined)).toEqual({
    issue_type_id: { text: "10035" },
  });
});

test("[ISS-6.b] a field of the tool comes before its group for the rest", () => {
  expect(placeValue({}, task, schema)).toEqual({ issueTypeName: { text: "Task" } });
  const area = { want: { field: "cf_7", name: "Service area" }, value: { id: "2" }, label: "Billing" };
  expect(placeValue({}, area, schema)).toEqual({
    more_fields: { value: { cf_7: { id: "2" } }, says: { cf_7: "Service area: Billing" } },
  });
});

test("[ISS-6.a] what each issue fills by itself gets no value for all of them, whatever the tool calls it", () => {
  expect(isFilledByIssue({ issueTypeName: { text: "{kind}" } }, want)).toBe(true);
  expect(isFilledByIssue({ issueTypeName: { text: "Bug" } }, want)).toBe(false);
});
