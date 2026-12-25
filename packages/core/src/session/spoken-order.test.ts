/** Which words are an order, and which are a remark about the app that only sounds like one. */
import { expect, test } from "vitest";
import { orderIn } from "./spoken-order.js";

test.each([
  ["Approve it.", "approve"],
  ["Approved.", "approve"],
  ["Okay, looks good, approve this one please.", "approve"],
  ["Yeah, I'd like to approve it.", "approve"],
  ["Can you log the draft?", "approve"],
  ["Approve all of them.", "approve-all"],
  ["Log everything", "approve-all"],
  ["Dismiss", "dismiss"],
  ["No wait, dismiss that", undefined],
  ["Throw it away.", "dismiss"],
  ["Show me the next one", "next"],
  ["Go back to the previous draft", "previous"],
])("[TLK-8.b] “%s” means %s", (words, order) => {
  expect(orderIn(words)).toBe(order);
});

test.each([
  ["Approuve it.", "approve"],
  ["Aprove.", "approve"],
  ["Aproveit.", "approve"],
  ["Approve is.", "approve"],
  ["Okay, looks good, approvement.", "approve"],
  ["Aprove all", "approve-all"],
  ["Next on it.", "next"],
  ["Approved this one.", "approve"],
  ["Approved them all.", "approve-all"],
])("[TLK-8.b] “%s”, as the speech engine writes it with an accent, means %s", (words, order) => {
  expect(orderIn(words)).toBe(order);
});

test.each([
  "Don't approuve it",
  "Approval.",
  "Look it",
  "What I approve is",
  "Don't approve it",
  "Do not approve it yet",
  "I can't approve it, the button does nothing",
  "When I approve it the total jumps",
  "Approve the invoice",
  "The approve button is cut off",
  "Send it",
  "Delete this",
  "Yes",
  "Looks good",
  "Next",
  "The next one is wrong",
  "",
])("[TLK-8.b] “%s” stays a remark", (words) => {
  expect(orderIn(words)).toBeUndefined();
});
