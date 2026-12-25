/** Proves that a site is named by its origin in a change, whatever place it has in the list. */
import type { SettingChange } from "@exploroo/protocol";
import { expect, test } from "vitest";
import { countingClock } from "../delivery/testing/sample-draft.js";
import { PolicyGate } from "../policy/index.js";
import { jsonSchema, type Outcome, SettingsBook, zoneOf } from "./index.js";

const SHOP = "https://shop.test";
const BANK = "https://bank.test";
const WIKI = "https://wiki.test";

function setup(raw: unknown = {}) {
  const gate = new PolicyGate({ settings: () => book.current });
  const book: SettingsBook = new SettingsBook({ gate, clock: countingClock() });
  expect(book.load(raw)).toMatchObject({ ok: true });
  return book;
}

const site = (origin: string, value: SettingChange["value"]): SettingChange => ({
  path: ["sites", origin],
  value,
});
const reads = (origin: string, value: SettingChange["value"]): SettingChange => ({
  path: ["sites", origin, "readValues"],
  value,
});
const idOf = (outcome: Outcome) =>
  outcome.status === "applied" ? outcome.changeId : outcome.status === "needs-approval" ? outcome.id : "";

test("[SEC-1.a] a site is added by its origin, and the undo takes exactly that one out again", () => {
  const book = setup();
  const before = book.file;
  const added = book.propose([site(SHOP, { origin: SHOP })], "person");
  expect(added).toMatchObject({ status: "applied", changes: [{ path: ["sites", SHOP] }] });
  expect(book.current.sites).toEqual([{ origin: SHOP, readValues: false }]);
  expect(book.propose([site(BANK, { origin: BANK, readValues: true })], "person").status).toBe("applied");
  // Something else changed since, so the undo cannot simply put the old file back.
  expect(book.undo(idOf(added))).toMatchObject({ ok: true });
  expect(book.current.sites).toEqual([{ origin: BANK, readValues: true }]);
  expect(book.undo(idOf(added)).ok).toBe(false);
  expect(before).toEqual({});
});

test("[SEC-1.a] a site that is there already is no change, and keeps what it may read", () => {
  const book = setup({ sites: [{ origin: BANK }, { origin: SHOP, readValues: true }] });
  const before = book.file;
  expect(book.propose([site(SHOP, { origin: SHOP })], "person")).toEqual({ status: "unchanged" });
  expect(book.propose([site(SHOP, { origin: SHOP })], "ai")).toEqual({ status: "unchanged" });
  expect(book.propose([site(WIKI, null)], "person")).toEqual({ status: "unchanged" });
  expect(book.propose([reads(SHOP, true)], "person")).toEqual({ status: "unchanged" });
  expect(book.current.sites).toEqual([
    { origin: BANK, readValues: false },
    { origin: SHOP, readValues: true },
  ]);
  expect(book.file).toEqual(before);
  expect(book.history).toEqual([]);
});

test("[SEC-1.a] the origin finds the entry wherever it stands, where a number would hit another one", () => {
  const book = setup({ sites: [{ origin: BANK, readValues: true }, { origin: SHOP }, { origin: WIKI }] });
  const replaced = book.propose([site(SHOP, { origin: SHOP, readValues: true })], "person");
  expect(replaced).toMatchObject({
    status: "applied",
    changes: [{ before: { origin: SHOP, readValues: false }, value: { origin: SHOP, readValues: true } }],
  });
  const one = book.propose([reads(WIKI, true)], "person");
  expect(one).toMatchObject({ status: "applied", changes: [{ before: false, value: true }] });
  const removed = book.propose([site(BANK, null)], "person");
  expect(removed).toMatchObject({
    status: "applied",
    changes: [{ before: { origin: BANK, readValues: true } }],
  });
  expect(book.current.sites).toEqual([
    { origin: SHOP, readValues: true },
    { origin: WIKI, readValues: true },
  ]);
  // Each one goes back by its origin, in any order, though every place in the list has moved.
  expect(book.undo(idOf(one)).ok).toBe(true);
  expect(book.undo(idOf(removed)).ok).toBe(true);
  expect(book.undo(idOf(replaced)).ok).toBe(true);
  expect([...book.current.sites].sort((a, b) => a.origin.localeCompare(b.origin))).toEqual([
    { origin: BANK, readValues: true },
    { origin: SHOP, readValues: false },
    { origin: WIKI, readValues: false },
  ]);
});

test("[SEC-1.a] several changes in one go see each other: out and in again is in", () => {
  const book = setup({ sites: [{ origin: SHOP, readValues: true }] });
  const outcome = book.propose([site(SHOP, null), site(SHOP, { origin: SHOP }), site(BANK, {})], "person");
  expect(outcome.status).toBe("applied");
  expect(book.current.sites).toEqual([
    { origin: SHOP, readValues: false },
    { origin: BANK, readValues: false },
  ]);
});

test("[CUS-2.b] [SEC-7.a] a site by its origin is guarded like every site: the AI needs the person's yes", () => {
  expect(zoneOf(["sites", SHOP])).toBe("guarded");
  expect(zoneOf(["sites", SHOP, "readValues"])).toBe("guarded");
  expect(zoneOf(["sites", SHOP, "anything"])).toBe("unknown");
  expect(zoneOf(["trustedFolders", SHOP])).toBe("unknown");
  const book = setup({ sites: [{ origin: BANK }] });
  const asked = book.propose([site(SHOP, { origin: SHOP, readValues: true })], "ai");
  expect(asked).toMatchObject({ status: "needs-approval", changes: [{ path: ["sites", SHOP] }] });
  expect(asked.status === "needs-approval" && "before" in (asked.changes[0] ?? {})).toBe(false);
  expect(book.current.sites).toEqual([{ origin: BANK, readValues: false }]);
  // The list moves while the card waits. The yes still means the site that was shown.
  expect(book.propose([site(BANK, null), site(WIKI, {})], "person").status).toBe("applied");
  expect(book.approve(idOf(asked)).status).toBe("applied");
  expect(book.current.sites).toEqual([
    { origin: WIKI, readValues: false },
    { origin: SHOP, readValues: true },
  ]);
  const again = book.propose([reads(SHOP, false)], "ai");
  expect(again.status).toBe("needs-approval");
  expect(book.propose([reads(SHOP, true)], "person").status).toBe("unchanged");
  expect(book.propose([reads(SHOP, false)], "person").status).toBe("applied");
  expect(book.approve(idOf(again))).toMatchObject({ status: "refused" });
});

test("[CUS-4.a] what does not fit is refused in words, and nothing changes", () => {
  const book = setup({ sites: [{ origin: SHOP }] });
  const before = book.file;
  const refusals = [
    book.propose([site(BANK, { origin: SHOP })], "person"),
    book.propose([site(BANK, "yes")], "person"),
    book.propose([site(BANK, { origin: BANK, colour: "red" })], "person"),
    book.propose([reads(BANK, true)], "person"),
    book.propose([{ path: ["sites", BANK, "colour"], value: "red" }], "person"),
    book.propose([{ path: ["sites", "__proto__"], value: {} }], "person"),
  ];
  expect(refusals.map(({ status }) => status)).toEqual(Array.from({ length: 6 }, () => "refused"));
  expect(refusals[0]).toMatchObject({ problem: expect.stringContaining("the value must be this site") });
  expect(refusals[3]).toMatchObject({ problem: expect.stringContaining("this site is not in your list") });
  expect(book.file).toEqual(before);
});

test("[CUS-2.b] a site by its number in the list works as before", () => {
  const book = setup({ sites: [{ origin: SHOP }] });
  expect(book.propose([{ path: ["sites", "1"], value: { origin: BANK } }], "person").status).toBe("applied");
  expect(book.propose([{ path: ["sites", "0", "readValues"], value: true }], "person").status).toBe(
    "applied",
  );
  // By its number, saying again what is there is still noted as a change.
  expect(book.propose([{ path: ["sites", "0", "readValues"], value: true }], "person").status).toBe(
    "applied",
  );
  expect(book.propose([{ path: ["sites", "0"], value: null }], "person").status).toBe("applied");
  expect(book.current.sites).toEqual([{ origin: BANK, readValues: false }]);
  expect(book.propose([{ path: ["sites", "5"], value: { origin: WIKI } }], "person").status).toBe("refused");
});

test("[CUS-4.a] the published schema says how a site is named in a change", () => {
  const { properties } = jsonSchema() as { properties: { sites: { description?: string } } };
  expect(properties.sites.description).toContain('["sites", "https://shop.example"]');
});
