/** Proves what is left on disk at the moment an issue is logged, and what an approval does while the hub changes. */
import { join } from "node:path";
import type { Draft, FromHub } from "@exploroo/protocol";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { type Box, buildPrograms, type FakeBrowser, openBox, SAMPLE } from "./testing/hub-box.js";
import { SETTINGS, START, type } from "./testing/person.js";

let programs: Awaited<ReturnType<typeof buildPrograms>>;
let box: Box;
beforeAll(async () => {
  programs = await buildPrograms();
}, 60_000);
afterAll(() => programs.remove());
beforeEach(async () => {
  box = await openBox(programs.folder);
  await box.settings(SETTINGS);
});
afterEach(() => box.remove());

const LONG = { timeout: 15_000, interval: 5 };
type DraftMessage = Extract<FromHub, { type: "draft" }>;
const draftIn = (browser: FakeBrowser, ...status: Draft["status"][]) =>
  vi.waitFor(() => {
    const found = browser.heard.findLast(
      (one): one is DraftMessage => one.type === "draft" && status.includes(one.draft.status),
    );
    expect(found, JSON.stringify(browser.heard.slice(-3))).toBeDefined();
    return found!.draft;
  }, LONG);
async function begun(): Promise<FakeBrowser> {
  const browser = await box.relay();
  browser.say(SAMPLE.hello);
  browser.say(START);
  return browser;
}
const approve = (browser: FakeBrowser, ...drafts: Draft[]) =>
  browser.say({
    type: "decision",
    action: "approve",
    drafts: drafts.map(({ id, fingerprint }) => ({ id, fingerprint })),
  });
const kept = async () =>
  (await box.files()).filter(({ path }) => path.startsWith(join(box.home, "data", "pending")));

test("SPD-3.a SPD-3.c: logged means gone from disk, while the AI still talks and when the hub dies at that moment", async () => {
  const browser = await begun();
  type(browser, "r1", "Slowly MARKED the total is wrong");
  approve(browser, await draftIn(browser, "waiting"));
  await draftIn(browser, "logged");
  process.kill((await box.hub()) as number, "SIGKILL");
  expect(await kept()).toEqual([]);
  await browser.ended;
  const next = await begun();
  await vi.waitFor(
    () => expect(next.heard.filter((one) => one.type === "state").length).toBeGreaterThan(1),
    LONG,
  );
  await new Promise((resolve) => setTimeout(resolve, 2000));
  expect(JSON.stringify(next.heard)).not.toContain("MARKED");
}, 40_000);

test("SPD-3.c: an approval that comes while a new hub still reads what is waiting is carried out", async () => {
  const browser = await begun();
  const drafts: Draft[] = [];
  for (const id of ["r1", "r2", "r3", "r4"]) {
    type(browser, id, `Remark ${id}`);
    drafts.push(
      await vi.waitFor(() => {
        const found = browser.heard.findLast(
          (one): one is DraftMessage => one.type === "draft" && one.draft.remarkIds.includes(id),
        );
        expect(found).toBeDefined();
        return found!.draft;
      }, LONG),
    );
  }
  process.kill((await box.hub()) as number, "SIGKILL");
  await browser.ended;
  const next = await box.relay();
  next.say(SAMPLE.hello);
  approve(next, ...drafts);
  await vi.waitFor(() => {
    const logged = next.heard.flatMap((one) =>
      one.type === "draft" && one.draft.status === "logged" ? [one.draft.id] : [],
    );
    expect(new Set(logged).size, JSON.stringify(next.heard.filter(({ type }) => type === "reply"))).toBe(4);
  }, LONG);
}, 40_000);

test.skipIf(process.platform === "win32")(
  "SPD-3.c: a click that finds the hub gone is told, except an approval, which the extension looks after",
  async () => {
    const browser = await begun();
    type(browser, "r1", "The total is wrong");
    const draft = await draftIn(browser, "waiting");
    const hub = (await box.hub()) as number;
    // Held still, so the clicks are there before the relay hears that the hub is gone.
    process.kill(browser.pid, "SIGSTOP");
    process.kill(hub, "SIGKILL");
    const before = browser.heard.length;
    approve(browser, draft);
    browser.say({ type: "decision", action: "undo", changeId: "c1" });
    await new Promise((resolve) => setTimeout(resolve, 200));
    process.kill(browser.pid, "SIGCONT");
    await browser.ended;
    const told = browser.heard.slice(before).filter((one) => one.type === "reply");
    expect(told).toEqual([
      expect.objectContaining({ text: expect.stringContaining("your last click was not taken") }),
    ]);
    const next = await begun();
    expect((await draftIn(next, "waiting")).id).toBe(draft.id);
  },
  40_000,
);
