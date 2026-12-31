/** The panel holds its own copy of one rule, because the schemas are too big to ship in it. */
import { ISSUE_PAGE as ofTheSettings } from "@exploroo/protocol";
import { expect, test } from "vitest";
import { ISSUE_PAGE } from "./issue-page.js";

test("[ISS-6.d] the panel refuses exactly the addresses that the settings refuse", () => {
  expect(ISSUE_PAGE.source).toBe(ofTheSettings.source);
});
