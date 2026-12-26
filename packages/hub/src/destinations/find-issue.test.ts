/** Proves that the name of a new issue is found, and that a name of something else is never taken for it. */
import { expect, test } from "vitest";
import { findIssue } from "./find-issue.js";

const json = (value: unknown) => [JSON.stringify(value)];

test("[ISS-7.b] the names of the issue come from the outermost object of the answer", () => {
  const answer = { id: "10007", key: "ABC-7", project: { id: "1", key: "ABC" } };
  expect(findIssue(undefined, json(answer), undefined)).toEqual({ id: "10007", key: "ABC-7" });
  expect(findIssue({ structuredContent: { issue: { issueId: "u-1" } } }, [], undefined)).toEqual({
    id: "u-1",
  });
  expect(findIssue(undefined, ["Created."], "https://tracker.test/browse/ABC-7")).toEqual({ key: "ABC-7" });
  expect(findIssue(undefined, ["Created."], "https://tracker.test/team/issues/12")).toEqual({ number: 12 });
});

test("[ISS-7.c] a name that may belong to something else is no name", () => {
  expect(findIssue(undefined, json({ ok: true, project: { id: "1" } }), undefined)).toBeUndefined();
  expect(findIssue(undefined, json([{ id: "1" }, { id: "2" }]), undefined)).toBeUndefined();
  expect(findIssue(undefined, json({ issue: { id: "1" }, data: { id: "2" } }), undefined)).toBeUndefined();
  expect(findIssue(undefined, ["Created issue 7 with id 9"], "https://tracker.test/new")).toBeUndefined();
  expect(findIssue(undefined, json({ id: { deep: 1 }, key: "" }), undefined)).toBeUndefined();
});
