/** Proves that data from outside cannot act or pretend in the panel. */
import { DestinationSettings } from "@exploroo/protocol";
import { expect, test } from "vitest";
import { describeValue, megabytes, safeLink, visible } from "./safe.js";
import { connectorChange, idFrom } from "./settings/connector.js";

const words = { nothing: "not set", on: "on", off: "off" };

test("[SEC-6.a] only web and file addresses become links, and a link shows its real host", () => {
  expect(safeLink("javascript:alert(1)")).toBeUndefined();
  expect(safeLink("data:text/html,hi")).toBeUndefined();
  expect(safeLink("issue 418")).toBeUndefined();
  expect(safeLink("https://tracker.example.com@evil.example/418")?.where).toBe("evil.example");
  expect(safeLink("file:///Users/me/my%20issues.md")?.where).toBe("/Users/me/my issues.md");
});

test("[CUS-3.a] characters that hide or turn code are made visible", () => {
  expect(visible("a\u202Eb\u200Bc\n\td")).toBe("a\\u202eb\\u200bc\n\td");
});

test("[CUS-2.b] a guarded change reads as plain lines, and a value cannot fake a line of its own", () => {
  const value = {
    label: "x\napproval: on",
    approval: false,
    fields: { title: { text: "{title}" } },
    args: [],
  };
  expect(describeValue(value, words)).toBe(
    'label: "x\\napproval: on"\napproval: off\nfields.title.text: {title}\nargs: not set',
  );
  expect(describeValue(undefined, words)).toBe("not set");
  expect(describeValue(["a", "b"], words)).toBe("a, b");
});

test("[SPD-3.a] a little on disk never reads as nothing", () => {
  expect([0, 1, 400_000, 200_000_000].map(megabytes)).toEqual(["0", "0.1", "0.4", "200"]);
});

test("[CHO-2.b] the connector form makes settings the protocol accepts, with approval on", () => {
  const form = {
    name: "Team Tracker",
    heldBy: "exploroo",
    serverName: "",
    signIn: "token",
    tool: "create",
    fields: [
      { name: "title", text: "{title}" },
      { name: "", text: "" },
    ],
  };
  const added = connectorChange({ ...form, address: "https://tracker.example.com/mcp" });
  expect(added?.path).toEqual(["destinations", "team-tracker"]);
  expect(DestinationSettings.parse(added?.value)).toMatchObject({
    approval: true,
    server: { signIn: "token" },
  });
  expect(connectorChange({ ...form, address: "node server.js --quiet" })?.value).toMatchObject({
    server: { command: "node", args: ["server.js", "--quiet"] },
  });
  expect(connectorChange({ ...form, address: "" })).toBeUndefined();
  expect(idFrom("  Příliš žluté! ")).toBe("prilis-zlute");
});
