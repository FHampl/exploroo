/** Proves how doctor reads the entry that leads a Windows browser to its manifest. */
import { expect, test } from "vitest";
import { leadsToManifest } from "./registry.js";

const manifest = "C:\\Users\\Fran\u010dek\\Exploroo\\com.exploroo.hub.json";
const entry = (value: string) => ({
  code: 0,
  output: `\r\nHKEY_CURRENT_USER\\Software\\X\r\n    (Default)    REG_SZ    ${value}\r\n\r\n`,
});
const look = (answer: { code: number; output: string }) =>
  leadsToManifest({ key: "HKCU\\Software\\X", manifest, env: {} }, async ({ args }) => {
    expect(args).toEqual(["query", "HKCU\\Software\\X", "/ve"]);
    return answer;
  });

test("SPD-5.b: a browser counts as set up only when its registry entry leads to our manifest", async () => {
  expect(await look(entry(manifest))).toBe(true);
  expect(await look(entry(manifest.replace("\u010d", "\ufffd")))).toBe(true);
  expect(await look(entry("C:\\elsewhere\\com.exploroo.hub.json"))).toBe(false);
  expect(await look({ code: 1, output: "ERROR: The system was unable to find the specified key" })).toBe(
    false,
  );
});
