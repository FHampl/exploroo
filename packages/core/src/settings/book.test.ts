/** Proves that settings change only through the gate and the schema, and come back exactly. */
import { type SettingChange, Settings } from "@exploroo/protocol";
import { expect, test } from "vitest";
import { countingClock } from "../delivery/testing/sample-draft.js";
import { PolicyGate } from "../policy/index.js";
import { defaultSettings, type Outcome, SettingsBook } from "./index.js";

function setup(raw?: unknown) {
  const gate = new PolicyGate({ settings: () => book.current });
  const book: SettingsBook = new SettingsBook({ gate, clock: countingClock() });
  if (raw !== undefined) expect(book.load(raw)).toMatchObject({ ok: true });
  return book;
}

const change = (path: string, value: SettingChange["value"]): SettingChange => ({
  path: path.split("."),
  value,
});
const idOf = (outcome: Outcome) =>
  outcome.status === "applied" ? outcome.changeId : outcome.status === "needs-approval" ? outcome.id : "";
const LOW = change("issue.priority.improvement", "low");

test("[CHO-1.c] the built-in settings are valid and point at what exists", () => {
  const settings = defaultSettings();
  expect(Settings.parse(JSON.parse(JSON.stringify(settings)))).toEqual(settings);
  expect(Object.keys(settings.ais)).toEqual(["claude-code", "codex", "grok", "claude", "gpt", "grok-api"]);
  expect(settings.destinations.markdown).toMatchObject({
    kind: "file",
    path: "exploroo-issues.md",
    approval: true,
  });
});

test("[CUS-2.a] a free change by the AI applies at once, shows what was there, and is undone exactly", () => {
  const book = setup({ ai: "codex" });
  const before = book.file;
  const outcome = book.propose([LOW], "ai");
  expect(outcome).toMatchObject({ status: "applied", changes: [{ before: "normal", value: "low" }] });
  expect(book.current.issue.priority).toEqual({ bug: "normal", improvement: "low", question: "low" });
  expect(book.undo(idOf(outcome)).ok).toBe(true);
  expect(book.file).toEqual(before);
  expect(book.undo(idOf(outcome)).ok).toBe(false);
});

test("[CUS-2.b] [SEC-7.a] a guarded change by the AI changes nothing until it is approved, once", () => {
  const book = setup();
  const outcome = book.propose([LOW, change("destinations.markdown.approval", false)], "ai");
  expect(outcome).toMatchObject({
    status: "needs-approval",
    changes: [{ before: "normal" }, { before: true }],
  });
  expect(book.current).toEqual(defaultSettings());
  expect(book.approve(idOf(outcome)).status).toBe("applied");
  expect(book.current.destinations.markdown?.approval).toBe(false);
  expect(Object.keys(book.file.destinations as object)).toEqual(["markdown"]);
  expect(book.approve(idOf(outcome)).status).toBe("refused");
});

test("[CUS-2.b] a declined change, and one whose ground moved, do not apply", () => {
  const book = setup();
  const declined = book.propose([change("ai", "codex")], "ai");
  expect(book.decline(idOf(declined))).toBe(true);
  expect(book.approve(idOf(declined)).status).toBe("refused");
  const stale = book.propose([change("ai", "codex")], "ai");
  book.propose([change("ai", "grok")], "person");
  expect(book.approve(idOf(stale)).status).toBe("refused");
  expect(book.current.ai).toBe("grok");
});

test("[CUS-1.a] a change that breaks the schema is refused with its path", () => {
  const book = setup();
  const wrong: [SettingChange, string][] = [
    [change("storage.capMegabytes", 5), "storage.capMegabytes"],
    [change("issue.priority.bug", "asap"), "issue.priority.bug"],
    [change("ai", "nobody"), "no AI called nobody"],
    [change("destinations.new", { kind: "file" }), "destinations.new"],
    [change("nonsense", 1), "nonsense"],
    [change("issue.template", null), "nothing of yours"],
  ];
  for (const [one, words] of wrong) {
    expect(book.propose([one], "person")).toMatchObject({
      status: "refused",
      problem: expect.stringContaining(words),
    });
  }
  expect(book.propose([], "person").status).toBe("refused");
  expect(book.current).toEqual(defaultSettings());
});

test("[SEC-7.a] paths and values that reach for the prototype are refused", () => {
  const book = setup();
  const value = JSON.parse('{"__proto__":{"polluted":true},"bug":"b","improvement":"i","question":"q"}');
  const attacks = [
    change("__proto__.polluted", true),
    change("issue.constructor.prototype", true),
    change("ais.__proto__", { via: "agent", label: "x", command: "x" }),
    change("issue.words", value),
  ];
  for (const attack of attacks) {
    for (const by of ["ai", "person"] as const) expect(book.propose([attack], by).status).toBe("refused");
  }
  expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
  expect(book.load('{"issue":{"__proto__":{}}}').ok).toBe(false);
});

test("[CUS-1.a] a broken file is reported with the path, the last good settings stay, nothing overwrites it", () => {
  const book = setup({ ai: "codex" });
  const broken = book.load({ storage: { capMegabytes: "lots" } });
  expect(broken).toMatchObject({ ok: false, problem: expect.stringContaining("storage.capMegabytes") });
  expect(book.current.ai).toBe("codex");
  expect(book.propose([LOW], "ai").status).toBe("refused");
  expect(book.load("{ nope").ok).toBe(false);
  expect(book.load('{"$schema":"./x.json","ai":"grok"}').ok).toBe(true);
  expect(book.propose([LOW], "ai").status).toBe("applied");
  expect(book.file.$schema).toBe("./x.json");
});

test("[CUS-2.a] undoing an older change keeps later ones, unless they touched the same value", () => {
  const book = setup();
  const first = idOf(book.propose([LOW], "ai"));
  book.propose([change("issue.priority.bug", "high")], "ai");
  expect(book.undo(first).ok).toBe(true);
  expect(book.current.issue.priority).toEqual({ bug: "high", improvement: "normal", question: "low" });
  const again = idOf(book.propose([LOW], "ai"));
  book.propose([change("issue.priority.improvement", "urgent")], "person");
  expect(book.undo(again)).toMatchObject({ ok: false, problem: expect.stringContaining("changed again") });
});

test("[CUS-2.a] a removed entry comes back, a template goes away again, and 50 changes are kept", () => {
  const book = setup({ destinations: { notes: { kind: "file", label: "Notes", path: "n.md" } } });
  const file = book.file;
  const removed = idOf(book.propose([change("destinations.notes", null)], "person"));
  expect(book.current.destinations.notes).toBeUndefined();
  book.undo(removed);
  expect(book.file).toEqual(file);
  for (let index = 0; index < 60; index++)
    book.propose([change("issue.template", `Text ${index}`)], "person");
  expect(book.history).toHaveLength(50);
  expect(book.undo(removed).ok).toBe(false);
});

test("[CUS-1.b] a project counts only while its folder is trusted, and what it cannot set is named", () => {
  const book = setup();
  const project = { issue: { labels: { bug: ["web"] } }, ai: "codex" };
  expect(book.loadProject("/repo", project)).toEqual({
    ok: true,
    value: { trusted: false, ignored: ["ai"] },
  });
  expect(book.current.issue.labels.bug).toEqual([]);
  book.propose([change("trustedFolders", ["/repo"])], "person");
  expect(book.current.issue.labels.bug).toEqual(["web"]);
  expect(book.current.ai).toBe("claude-code");
  expect(JSON.stringify(book.file)).not.toContain("web");
  expect(book.loadProject("/repo", { sites: "all" }).ok).toBe(false);
  expect(book.current.issue.labels.bug).toEqual([]);
});

test("[SEC-7.a] nobody can change the settings by holding on to them", () => {
  const { current } = setup();
  expect(() => current.sites.push({ origin: "https://evil.test", readValues: true })).toThrow();
});
