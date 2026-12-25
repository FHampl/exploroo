/** Proves that an update takes over from the Exploroo that still runs, and that nothing is lost on the way. */
import { join } from "node:path";
import type { FromHub } from "@exploroo/protocol";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { isRunning, readText, writeWhole } from "../platform/index.js";
import { findDoors } from "../relay/door.js";
import { type Box, buildPrograms, type FakeBrowser, openBox, SAMPLE } from "./testing/hub-box.js";
import { SETTINGS, START, type } from "./testing/person.js";

type Programs = Awaited<ReturnType<typeof buildPrograms>>;
let [older, newer]: Programs[] = [];
let box: Box;
beforeAll(async () => {
  [older, newer] = await Promise.all([buildPrograms(1000), buildPrograms(2000)]);
}, 60_000);
afterAll(() => Promise.all([older?.remove(), newer?.remove()]));
beforeEach(async () => {
  box = await openBox((older as Programs).folder);
  await box.settings(SETTINGS);
});
afterEach(() => box.remove());

const SOON = { timeout: 15_000, interval: 20 };
const update = () => box.relay((newer as Programs).folder);
const heard = <T extends FromHub["type"]>({ heard: all }: FakeBrowser, kind: T) =>
  all.filter((one): one is Extract<FromHub, { type: T }> => one.type === kind);

async function withDraft(): Promise<{ browser: FakeBrowser; hub: number; draftId: string }> {
  const browser = await box.relay();
  browser.say(SAMPLE.hello);
  browser.say(START);
  type(browser, "r1", "The total is wrong");
  const draftId = await vi.waitFor(() => {
    const found = heard(browser, "draft").findLast(({ draft }) => draft.status === "waiting");
    expect(found).toBeDefined();
    return found!.draft.id;
  }, SOON);
  return { browser, hub: (await box.hub()) as number, draftId };
}

async function takesOver({ browser, hub, draftId }: Awaited<ReturnType<typeof withDraft>>) {
  const next = await update();
  next.say(SAMPLE.hello);
  await vi.waitFor(() => expect(heard(next, "draft").map(({ draft }) => draft.id)).toContain(draftId), SOON);
  expect(isRunning(hub)).toBe(false);
  expect(await box.hub()).not.toBe(hub);
  expect(await browser.ended).toBe(0);
  return next;
}

test("SPD-5.c: a newer Exploroo takes over, with a session on, and keeps the draft", async () => {
  await takesOver(await withDraft());
}, 40_000);

test("SPD-5.c: so does one from before hubs said when they were built", async () => {
  const old = await withDraft();
  const [found] = await findDoors(join(box.home, "data", "run"));
  const { builtAt, ...door } = JSON.parse((await readText(found?.file ?? "", 10_000)) ?? "");
  expect(builtAt).toBe(1000);
  await writeWhole(found?.file ?? "", JSON.stringify(door));
  await takesOver(old);
}, 40_000);

test("SPD-5.c: an older relay uses the newer hub, so two versions never take turns ending each other", async () => {
  const first = await update();
  first.say(SAMPLE.hello);
  await vi.waitFor(() => expect(heard(first, "state")).not.toHaveLength(0), SOON);
  const hub = await box.hub();
  const second = await box.relay();
  second.say(SAMPLE.hello);
  await vi.waitFor(() => expect(heard(second, "state")).not.toHaveLength(0), SOON);
  expect(await box.hub()).toBe(hub);
  expect(heard(second, "reply")).toEqual([]);
}, 40_000);
