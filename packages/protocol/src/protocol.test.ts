/** Proves the border refuses what it must refuse. */
import { expect, test } from "vitest";
import { FromHub, FromSurface, Settings, TOOL_NAMES, TOOLS } from "./index.js";

test("empty settings are complete, with approval on and a file as the destination", () => {
  const settings = Settings.parse({});
  expect(settings.destination).toBe("markdown");
  expect(settings.storage.capMegabytes).toBe(200);
  expect(
    Settings.parse({ destinations: { md: { kind: "file", label: "File", path: "a.md" } } }).destinations.md
      ?.approval,
  ).toBe(true);
});

test("an unknown setting is refused with its path", () => {
  const result = Settings.safeParse({ storage: { capMegabytes: 200, telemetry: true } });
  expect(result.success).toBe(false);
  expect(result.error?.issues[0]?.path).toEqual(["storage"]);
});

test("[TLK-3.d] only the remark's audio message can carry sound, and none goes to a surface", () => {
  const audio = { type: "remark", id: "r1", phase: "audio", sequence: 0, samples: "AAAA" };
  expect(FromSurface.safeParse(audio).success).toBe(true);
  expect(FromHub.safeParse(audio).success).toBe(false);
  for (const name of TOOL_NAMES) expect(TOOLS[name].input.safeParse({ samples: "AAAA" }).success).toBe(false);
});

test("a message with an extra field is refused", () => {
  expect(FromSurface.safeParse({ type: "session", action: "stop", also: 1 }).success).toBe(false);
});
