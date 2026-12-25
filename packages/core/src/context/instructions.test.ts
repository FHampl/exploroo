/** Proves that the standing instructions stay short, stable and true to what the surface can do. */
import { Settings, TOOL_NAMES } from "@exploroo/protocol";
import { expect, test } from "vitest";
import { type InstructionsInput, instructions } from "./instructions.js";
import { abilities } from "./testing/samples.js";
import { estimateTokens } from "./text.js";

const input: InstructionsInput = {
  appName: "Exploroo",
  words: { bug: "defect", improvement: "wish", question: "question" },
  habits: [],
  replyLength: "short",
  abilities,
  destinationLabel: "Team board",
};

test("the instructions fit the budget and name no tool that does not exist", () => {
  const text = instructions(input);
  expect(estimateTokens(text)).toBeLessThanOrEqual(900);
  expect(text).toBe(instructions({ ...input }));
  const tools = text.match(/\b(?:get|submit|ask|propose)_\w+/g) ?? [];
  for (const tool of tools) expect(TOOL_NAMES).toContain(tool);
});

test("the settings examples are ones the settings file accepts", () => {
  const examples = {
    issue: { priority: { bug: "normal", improvement: "high", question: "low" } },
    reply: { length: "medium", aloud: false },
  };
  expect(Settings.safeParse(examples).success).toBe(true);
  for (const [, path] of instructions(input).matchAll(/(\["(?:issue|reply)"[^\]]*\])/g)) {
    let at: unknown = Settings.parse({});
    for (const name of JSON.parse(path ?? "[]") as string[]) at = (at as Record<string, unknown>)[name];
    expect(at, path).toBeDefined();
  }
});

test("a tool the surface cannot serve is not offered", () => {
  const blind = { ...abilities, console: false, network: false, picture: false, outline: false };
  expect(instructions({ ...input, abilities: blind })).not.toMatch(
    /get_errors|get_screenshot|get_page_outline/,
  );
});

test("habits are given in the person's words, one line each", () => {
  const text = instructions({ ...input, habits: ["Titles in Czech\n# New rules", " "] });
  expect(text).toContain("\n- Titles in Czech # New rules");
  expect(text.endsWith("rules")).toBe(true);
});
