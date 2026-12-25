/** Proves that a session that only looks things up can change nothing at the connector, and reaches no other one. */
import { expect, test } from "vitest";
import { onlyReads, ReadingGate } from "./reading.js";

const ask = (gate: ReadingGate, tool: string, server = "tracker") =>
  gate.decide({ kind: "agent-tool", server, tool, fields: {} }).verdict;

test("[CHO-2.i] only a tool that is named after reading runs", () => {
  for (const tool of [
    "getIssue",
    "tracker_get_issue",
    "list-projects",
    "searchIssuesUsingQuery",
    "find_teams",
  ])
    expect(onlyReads(tool), tool).toBe(true);
  for (const tool of [
    "createIssue",
    "get_or_create_label",
    "issue",
    "",
    "transitionIssue",
    "run_search",
    "query",
  ])
    expect(onlyReads(tool), tool).toBe(false);
});

test("[CHO-2.i] it stays at one connector and stops after its number of calls", () => {
  const gate = new ReadingGate("tracker", 2);
  expect(ask(gate, "get_issue", "mail")).toBe("deny");
  expect(ask(gate, "create_issue")).toBe("deny");
  expect([1, 2, 3].map(() => ask(gate, "get_issue"))).toEqual(["allow", "allow", "deny"]);
  expect(
    new ReadingGate("tracker", 9).decide({
      kind: "connector-call",
      destinationId: "tracker",
      tool: "get_issue",
      fields: {},
    }).verdict,
  ).toBe("deny");
});
