/** Proves each standards rule bites on a real violation and stays quiet on good code. */
import { expect, test } from "vitest";
// @ts-expect-error plain JavaScript module, checked by these tests
import { checkFile } from "./check.mjs";

const HEAD = "/** Purpose. */\n";
const whats = (path: string, text: string): string[] =>
  checkFile(path, text).map((problem: { what: string }) => problem.what);

const VIOLATIONS: [name: string, path: string, text: string, what: RegExp][] = [
  ["a long file", "packages/core/src/a.ts", HEAD + "x\n".repeat(260), /limit is 250/],
  ["no purpose line", "packages/core/src/a.ts", "export const a = 1;\n", /no purpose line/],
  [
    "I/O in the core",
    "packages/core/src/a.ts",
    `${HEAD}import { readFile } from "node:fs/promises";\n`,
    /imports node:fs/,
  ],
  [
    "a dependency in the page",
    "packages/extension/src/page/a.ts",
    `${HEAD}import { h } from "preact";\n`,
    /imports preact/,
  ],
  ["a stray network call", "packages/hub/src/ai/a.ts", `${HEAD}await fetch(url);\n`, /network calls/],
  [
    "a stray process",
    "packages/hub/src/ai/a.ts",
    `${HEAD}import { spawn } from "node:child_process";\n`,
    /starting processes/,
  ],
  [
    "markup from text",
    "packages/extension/src/panel/a.ts",
    `${HEAD}node.innerHTML = text;\n`,
    /code from text/,
  ],
  [
    "a colour outside the tokens",
    "packages/extension/src/panel/a.css",
    "/* p */\na { color: #ff0000; }\n",
    /a colour/,
  ],
  [
    "a font outside the tokens",
    "packages/extension/src/panel/a.css",
    "/* p */\na { font-family: Arial; }\n",
    /a font/,
  ],
  ["a tracker in the code", "packages/hub/src/a.ts", `${HEAD}const tracker = "Jira";\n`, /tracker's name/],
];

test.each(VIOLATIONS)("reports %s", (_name, path, text, what) => {
  expect(whats(path, text).join("\n")).toMatch(what);
});

test("leaves test helpers in a testing folder their disk", () => {
  const text = `${HEAD}import { readFile } from "node:fs/promises";\n`;
  expect(whats("packages/hub/src/runtime/testing/agent.mjs", text)).toEqual([]);
  expect(whats("packages/hub/src/runtime/agent.ts", text)).toHaveLength(1);
});

test("accepts a type-only import and code in its right place", () => {
  expect(
    whats("packages/extension/src/page/a.ts", `${HEAD}import type { Step } from "@exploroo/protocol";\n`),
  ).toEqual([]);
  expect(
    whats("packages/hub/src/platform/processes.ts", `${HEAD}import { spawn } from "node:child_process";\n`),
  ).toEqual([]);
});
