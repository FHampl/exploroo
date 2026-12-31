/** Proves that the link of an issue is built from the person's own address and never from a guess. */
import { Settings } from "@exploroo/protocol";
import { expect, test } from "vitest";
import { issuePage } from "./issue-page.js";

test("[ISS-6.d] the names of the issue go into the address, written as an address needs them", () => {
  const page = "https://desk.test/tracker/{id}";
  expect(issuePage(page, { id: "urn:uuid:1-2" })).toBe("https://desk.test/tracker/urn%3Auuid%3A1-2");
  expect(issuePage(page, { id: "a/../../b?c#d" })).toBe("https://desk.test/tracker/a%2F..%2F..%2Fb%3Fc%23d");
  expect(issuePage("https://desk.test/?p={key}&n={number}", { key: "AB-7", number: 7 })).toBe(
    "https://desk.test/?p=AB-7&n=7",
  );
});

test("[ISS-6.d] without the name it needs there is no page, so the tracker's own link stays", () => {
  expect(issuePage("https://desk.test/{id}", { number: 7 })).toBeUndefined();
  expect(issuePage("https://desk.test/{id}")).toBeUndefined();
  for (const id of ["\ud800", "..", ".", ""])
    expect(issuePage("https://desk.test/{id}", { id })).toBeUndefined();
  expect(issuePage(undefined, { id: 1 })).toBeUndefined();
});

test.each([
  ["https://desk.test/tracker/{id}", true],
  ["http://desk.test:8080/?issue={number}", true],
  ["https://desk.test/tracker/7", false],
  ["https://{id}.desk.test/", false],
  ["https://desk.test{id}/x", false],
  ["https://me:key@desk.test/{id}", false],
  ["https://desk.test/{id}/{title}", false],
  ["javascript:alert({id})", false],
])("[ISS-6.d] the settings take %s: %s", (page, isTaken) => {
  const tracker = { kind: "connector", label: "Tracker", heldBy: "agent", tool: "create", fields: {}, page };
  expect(Settings.safeParse({ destinations: { tracker } }).success).toBe(isTaken);
});
