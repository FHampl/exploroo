/** Proves what is said about a destination that a plug-in adds, without starting the plug-in. */
import type { PluginSettings } from "@exploroo/protocol";
import { Settings } from "@exploroo/protocol";
import { expect, test } from "vitest";
import { createProbes, type ProbeParts } from "./probes.js";

const DESTINATION = {
  kind: "plugin",
  label: "Team changelog",
  plugin: "changelog",
  tool: "add",
  approval: true,
} as const;
const PLUGIN: PluginSettings = {
  label: "Changelog",
  fingerprint: "f1",
  receives: [],
  tools: ["add"],
  runs: { issue: "add" },
};

function look(plugins: Record<string, PluginSettings>) {
  const parts = {
    settings: () => Settings.parse({ plugins }),
    plugins: {
      approvedFile: async (_id: string, fingerprint: string) =>
        fingerprint === "f1"
          ? { ok: true, value: { folder: "", file: "" } }
          : { ok: false, problem: "The code changed.", fix: "Review it again." },
    },
  } as unknown as ProbeParts;
  return createProbes(parts).destination("changelog", { ...DESTINATION });
}

test("CUS-3.c: a plug-in's destination is ready only while its code and its grant are the approved ones", async () => {
  expect(await look({ changelog: PLUGIN })).toMatchObject({ ready: true });
  expect(await look({})).toMatchObject({ ready: false, says: expect.stringContaining("not installed") });
  expect(await look({ changelog: { ...PLUGIN, tools: [] } })).toMatchObject({
    ready: false,
    says: "You did not grant the tool add to Changelog.",
  });
  expect(await look({ changelog: { ...PLUGIN, fingerprint: "f2" } })).toEqual({
    ready: false,
    says: "The code changed.",
    fix: "Review it again.",
  });
});
