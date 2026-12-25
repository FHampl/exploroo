/** Which address of an answer is the new issue's page. */
import { expect, test } from "vitest";
import { findLink } from "./find-link.js";

const created = { id: "10001", key: "OPS-42", self: "https://acme.atlassian.net/rest/api/3/issue/10001" };

test("[ISS-5.b] a tracker answers with a key and an API address, and the link is the issue's page", () => {
  const page = "https://acme.atlassian.net/browse/OPS-42";
  expect(findLink(undefined, [JSON.stringify(created)], {})).toBe(page);
  const behind = { key: "OPS-42", self: "https://api.atlassian.com/ex/jira/abc/rest/api/3/issue/10001" };
  expect(findLink(behind, [], { cloudId: "https://acme.atlassian.net" })).toBe(page);
  expect(findLink(behind, [], { cloudId: "0f1e2d3c" })).toBeUndefined();
});

test("[ISS-5.b] a link the tracker gives itself is kept, and an odd key makes none", () => {
  const given = { ...created, webUrl: "https://acme.atlassian.net/browse/OPS-42?from=mcp" };
  expect(findLink(given, [], {})).toBe(given.webUrl);
  expect(findLink({ ...created, key: "../../admin" }, [], {})).toBeUndefined();
});
