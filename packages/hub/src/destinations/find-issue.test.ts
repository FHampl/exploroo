/** Proves that the name of a new issue is found, and that a name of something else is never taken for it. */
import { expect, test } from "vitest";
import { findIssue } from "./find-issue.js";

const json = (value: unknown) => [JSON.stringify(value)];

test("[ISS-7.b] the names of the issue come from the outermost object of the answer", () => {
  const answer = { id: "10007", key: "ABC-7", project: { id: "1", key: "ABC" } };
  expect(findIssue(undefined, json(answer), undefined).issue).toEqual({ id: "10007", key: "ABC-7" });
  expect(findIssue({ structuredContent: { issue: { issueId: "u-1" } } }, [], undefined).issue).toEqual({
    id: "u-1",
  });
  expect(findIssue(undefined, ["Created."], "https://tracker.test/browse/ABC-7").issue).toEqual({
    key: "ABC-7",
  });
  expect(findIssue(undefined, ["Created."], "https://tracker.test/team/issues/12").issue).toEqual({
    number: 12,
  });
});

test("[ISS-7.c] a name that may belong to something else is no name", () => {
  expect(findIssue(undefined, json({ ok: true, project: { id: "1" } }), undefined).issue).toBeUndefined();
  expect(findIssue(undefined, json([{ id: "1" }, { id: "2" }]), undefined).issue).toBeUndefined();
  expect(
    findIssue(undefined, json({ issue: { id: "1" }, data: { id: "2" } }), undefined).issue,
  ).toBeUndefined();
  expect(
    findIssue(undefined, ["Created issue 7 with id 9"], "https://tracker.test/new").issue,
  ).toBeUndefined();
  expect(findIssue(undefined, json({ id: { deep: 1 }, key: "" }), undefined).issue).toBeUndefined();
});

test("[ISS-6.d] a number that only the link says is told apart, because the link can lead to a copy", () => {
  const answer = json({ id: "urn:1", copy: { issueUrl: "https://copies.test/issues/18" } });
  expect(findIssue(undefined, answer, "https://copies.test/issues/18")).toEqual({
    issue: { id: "urn:1", number: 18 },
    said: { id: "urn:1" },
  });
});
