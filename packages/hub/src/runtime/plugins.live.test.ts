/** Proves a plug-in of the AI through the real programs: approved, called at its three moments, and kept to its grants. */
import { appendFile } from "node:fs/promises";
import { join } from "node:path";
import type { FromHub } from "@exploroo/protocol";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { type Box, buildPrograms, type FakeBrowser, openBox, SAMPLE } from "./testing/hub-box.js";
import { SETTINGS, START, type } from "./testing/person.js";

let programs: Awaited<ReturnType<typeof buildPrograms>>;
let box: Box;
let browser: FakeBrowser;
beforeAll(async () => {
  programs = await buildPrograms();
}, 60_000);
afterAll(() => programs.remove());
beforeEach(async () => {
  box = await openBox(programs.folder);
  await box.settings(SETTINGS);
  browser = await box.relay();
  browser.say(SAMPLE.hello);
  browser.say(START);
  await heard("state", ({ state }) => state === "on");
});
afterEach(async () => {
  await browser.leave();
  await box.remove();
});

type Heard<T extends FromHub["type"]> = Extract<FromHub, { type: T }>;
/** The newest message of a type that fits. */
const heard = <T extends FromHub["type"]>(kind: T, fits: (one: Heard<T>) => boolean) =>
  vi.waitFor(
    () => {
      const found = browser.heard.findLast(
        (one): one is Heard<T> => one.type === kind && fits(one as Heard<T>),
      );
      expect(found, JSON.stringify(browser.heard.slice(-4))).toBeDefined();
      return found!;
    },
    { timeout: 15_000, interval: 20 },
  );
const draftOf = async (remarkId: string, status: string) =>
  (await heard("draft", ({ draft }) => draft.remarkIds.includes(remarkId) && draft.status === status)).draft;

async function remarkToDraft(id: string, text: string) {
  const trouble = { at: Date.now(), kind: "console", message: "MARKED-TROUBLE" };
  browser.say({ type: "journey", steps: [], trouble: [trouble] });
  type(browser, id, text);
  return draftOf(id, "waiting");
}
async function approve({ id, fingerprint }: { id: string; fingerprint: string }) {
  browser.say({ type: "decision", action: "approve", drafts: [{ id, fingerprint }] });
}
async function installChangelog(): Promise<void> {
  type(browser, "r0", "Keep a changelog of what I report");
  const ask = await heard("ask", ({ kind, open }) => kind === "plugin" && open);
  expect(await box.files()).not.toContainEqual(
    expect.objectContaining({ path: expect.stringContaining("plugin.mjs") }),
  );
  browser.say({ type: "decision", action: "answer", askId: ask.id, allow: true });
  await vi.waitFor(async () => expect(await readSettings()).toHaveProperty("plugins.changelog"), 5000);
  const [id] = Object.entries((await readSettings()).destinations ?? {}).find(
    ([, one]) => (one as { kind: string }).kind === "plugin",
  )!;
  browser.say({ type: "decision", action: "change", changes: [{ path: ["destination"], value: id }] });
  await heard("state", ({ overview }) => overview.destination.id === id && overview.destination.health.ready);
}
async function readSettings(): Promise<Record<string, object>> {
  const file = (await box.files()).find(({ path }) => path === join(box.home, "settings.json"));
  return JSON.parse(file!.text);
}

test("CUS-3.a CUS-3.b: an approved plug-in is called at all three moments and never handed what it was not granted", async () => {
  await installChangelog();
  const first = await remarkToDraft("r1", "The total is wrong");
  expect(first.text.happened).toContain("changelog has 0; calls recall(draft)");
  await approve(first);
  expect((await draftOf("r1", "logged")).link).toBe("https://changelog.test/1");
  // The third call follows the logged issue.
  await vi.waitFor(async () => {
    const id = `r${browser.heard.length + 10}`;
    const next = await remarkToDraft(id, "The label is cut off");
    expect(next.text.happened).toMatch(
      /changelog has 1; calls recall\(draft\) add\(draft\) announce\(draft\)( recall\(draft\))+/,
    );
  }, 20_000);
  const drafts = browser.heard.filter(({ type }) => type === "draft");
  expect(JSON.stringify(drafts)).not.toContain("with trouble");
}, 60_000);

test("CUS-3.c: code that was changed on disk is not called for a remark, and takes no issue", async () => {
  await installChangelog();
  await appendFile(join(box.home, "data", "plugins", "installed", "changelog", "plugin.mjs"), "\n// changed");
  const draft = await remarkToDraft("r1", "The total is wrong");
  expect(draft.text.happened).not.toContain("changelog has");
  await approve(draft);
  const failed = await heard(
    "draft",
    ({ draft: { id, problem } }) => id === draft.id && problem !== undefined,
  );
  expect(failed.draft.problem).toContain("changed after you approved");
}, 60_000);
