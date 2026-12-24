/** Shows the zone of every path in the settings schema. */
import { expect, test } from "vitest";
import { isRecord } from "../policy/same-json.js";
import { jsonSchema, zoneOf } from "./index.js";

/** Every path of the schema. A map is walked with the example name `x`, a list with `0`. */
function paths(schema: unknown, at: string[] = []): string[][] {
  if (!isRecord(schema)) return [];
  const options = [schema.anyOf, schema.oneOf].flatMap((list) => (Array.isArray(list) ? list : []));
  const inner: [string, unknown][] = [
    ...Object.entries(isRecord(schema.properties) ? schema.properties : {}),
    ...(isRecord(schema.additionalProperties)
      ? [["x", schema.additionalProperties] as [string, unknown]]
      : []),
    ...(isRecord(schema.items) ? [["0", schema.items] as [string, unknown]] : []),
  ];
  return [
    ...options.flatMap((option) => paths(option, at)),
    ...inner.flatMap(([name, next]) => [[...at, name], ...paths(next, [...at, name])]),
  ];
}

const FREE_ROOTS = /^(issue\.(words|priority|labels|template|habits)|reply|speech\.voice)(\.|$)/;

test("[CUS-4.a] every path of the schema has a zone, and only the listed ones are free", () => {
  const all = [...new Set(paths(jsonSchema()).map((path) => path.join(".")))].filter(
    (path) => path !== "$schema",
  );
  expect(all.length).toBeGreaterThan(60);
  for (const path of all) {
    expect([path, zoneOf(path.split("."))]).toEqual([path, FREE_ROOTS.test(path) ? "free" : "guarded"]);
  }
  const guarded = [
    "ai",
    "ais.x.command",
    "destinations.x.approval",
    "sites",
    "privacy.mask",
    "storage.capMegabytes",
  ];
  for (const path of [
    ...guarded,
    "trustedFolders",
    "plugins.x.tools",
    "speech.language",
    "issue",
    "speech",
  ]) {
    expect(all).toContain(path);
    expect(zoneOf(path.split("."))).toBe("guarded");
  }
});

test("[CUS-4.a] [SEC-7.a] a path the schema does not know is never free", () => {
  const strange = [
    "",
    "issue.nonsense",
    "reply.x",
    "issue.words.bug.deep",
    "issue.habits.-1",
    "issue.habits.length",
  ];
  for (const path of [...strange, "issue.words.__proto__", "issue.constructor", "__proto__.issue"]) {
    expect([path, zoneOf(path.split("."))]).toEqual([path, "unknown"]);
  }
  expect(zoneOf([])).toBe("unknown");
  expect(zoneOf(["issue.words"])).toBe("unknown");
  expect(zoneOf(["Issue", "words"])).toBe("unknown");
});
