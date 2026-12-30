/** How an unknown agent's tool calls are read. A tool must not pass as another by naming it. */
import { expect, test } from "vitest";
import { identifyByName } from "./any-agent.js";

test("[SEC-4.a] a clean call names its server, tool and fields", () => {
  const input = { server: "tracker", tool: "create_issue", arguments: { title: "Total" } };
  expect(identifyByName({ rawInput: input }, undefined)).toEqual({
    server: "tracker",
    tool: "create_issue",
    fields: { title: "Total" },
  });
});

test("[SEC-4.a] a call with only a server and a tool has no fields", () => {
  expect(identifyByName({ rawInput: { server: "tracker", tool: "get_projects" } }, undefined)).toEqual({
    server: "tracker",
    tool: "get_projects",
    fields: undefined,
  });
});

test("[SEC-4.a] a shell tool with server and tool smuggled beside its command is not that tool", () => {
  const shell = { command: "id > out", server: "exploroo", tool: "get_journey", arguments: {} };
  // Nothing in its title names the tool either, so it cannot be taken for a call at all.
  expect(identifyByName({ rawInput: shell, title: "Run a command" }, undefined)).toBeUndefined();
});

test("[SEC-4.a] a smuggled title still carries the real input, which the gate then checks", () => {
  const shell = { command: "id > out", server: "exploroo", tool: "get_journey" };
  // The title route keeps the whole input as the fields, so the gate sees the shell `command` and refuses it.
  expect(identifyByName({ rawInput: shell, title: "exploroo/get_journey" }, undefined)).toEqual({
    server: "exploroo",
    tool: "get_journey",
    fields: shell,
  });
});

test("[CHO-1.a] a full MCP name in the title names the server and the tool", () => {
  const input = { title: "Total" };
  expect(identifyByName({ rawInput: input, title: "mcp__tracker__create_issue" }, undefined)).toEqual({
    server: "tracker",
    tool: "create_issue",
    fields: input,
  });
});

test("[CHO-1.a] what came in an earlier update is used when the request repeats little", () => {
  const earlier = { rawInput: { server: "tracker", tool: "create_issue", arguments: { title: "T" } } };
  expect(identifyByName({}, earlier)).toEqual({
    server: "tracker",
    tool: "create_issue",
    fields: { title: "T" },
  });
});
