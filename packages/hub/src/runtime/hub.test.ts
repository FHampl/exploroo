/** Proves the real programs together: relay, hub, engine, a scripted AI and a file, each in its own process. */
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Draft, FromHub } from "@exploroo/protocol";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { type Box, buildPrograms, type FakeBrowser, openBox, SAMPLE } from "./testing/hub-box.js";

let programs: Awaited<ReturnType<typeof buildPrograms>>;
let box: Box;
beforeAll(async () => {
  programs = await buildPrograms();
}, 60_000);
afterAll(() => programs.remove());
beforeEach(async () => {
  box = await openBox(programs.folder);
});
afterEach(() => box.remove());

const LONG = { timeout: 15_000, interval: 20 };
const soon = <T>(look: () => T | Promise<T>) => vi.waitFor(look, LONG);
const AGENT = fileURLToPath(new URL("./testing/scripted-agent.mjs", import.meta.url));
const SETTINGS = {
  ai: "scripted",
  ais: { scripted: { via: "agent", label: "Scripted", command: process.execPath, args: [AGENT] } },
  sites: [{ origin: SAMPLE.place.origin }],
};
const START = { type: "session", action: "start", place: SAMPLE.place, view: SAMPLE.view };

const states = ({ heard }: FakeBrowser) => heard.filter((one) => one.type === "state");
const isRunning = (pid: number) => {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
};
async function connected(): Promise<FakeBrowser> {
  const browser = await box.relay();
  browser.say(SAMPLE.hello);
  await soon(() => expect(states(browser)).not.toHaveLength(0));
  return browser;
}
function type(browser: FakeBrowser, id: string, text: string): void {
  const at = Date.now();
  const { place, view } = SAMPLE;
  browser.say({ type: "remark", id, phase: "begin", mode: "text", at, place, view });
  browser.say({ type: "remark", id, phase: "end", at: at + 5, text });
}
const draftIn = (browser: FakeBrowser, status: Draft["status"]) =>
  soon(() => {
    const found = browser.heard.findLast(
      (one): one is Extract<FromHub, { type: "draft" }> =>
        one.type === "draft" && one.draft.status === status,
    );
    expect(found, JSON.stringify(browser.heard.slice(-4))).toBeDefined();
    return found!.draft;
  });

test("SPD-3.d: twenty relays that race share one hub, which ends by itself after the last one", async () => {
  const relays = await Promise.all(Array.from({ length: 20 }, () => box.relay()));
  await soon(async () => {
    const started = (await box.events()).filter(({ event }) => event === "hub.started");
    expect(started).toHaveLength(1);
  });
  const pid = (await soon(async () => {
    const hub = await box.hub();
    expect(hub).toBeDefined();
    return hub;
  })) as number;
  for (const relay of relays) relay.say(SAMPLE.hello);
  await soon(() => expect(relays.filter((relay) => states(relay).length > 0)).toHaveLength(20));
  expect(await Promise.all(relays.map((relay) => relay.leave()))).toEqual(relays.map(() => 0));
  const left = Date.now();
  await soon(() => expect(isRunning(pid)).toBe(false));
  expect(Date.now() - left).toBeGreaterThan(3000);
  expect(Date.now() - left).toBeLessThan(9000);
  expect((await box.events()).filter(({ event }) => event === "hub.started")).toHaveLength(1);
  expect(await readdir(join(box.home, "data", "run"))).toEqual([]);
}, 40_000);

test("SPD-3.c: a stopped worker comes back to its session, and a crashed hub is replaced at once", async () => {
  await box.settings(SETTINGS);
  const first = await connected();
  first.say(START);
  await soon(() => expect(states(first).at(-1)).toMatchObject({ state: "on" }));
  const pid = await box.hub();
  await first.leave();
  const second = await connected();
  expect(states(second)[0]).toMatchObject({ state: "on" });
  expect(await box.hub()).toBe(pid);
  process.kill(pid as number, "SIGKILL");
  expect(await second.ended).toBe(0);
  const third = await connected();
  expect(states(third)[0]).toMatchObject({ state: "off" });
  expect(await box.hub()).not.toBe(pid);
  await third.leave();
}, 30_000);

test("ISS-1.a SEC-3.a SPD-3.a: a remark becomes an issue in a file, and nothing of it stays or leaks", async () => {
  await box.settings(SETTINGS);
  const browser = await connected();
  browser.say(START);
  const card = "4111 1111 1111 1111";
  const key = `sk-ant-${"a1B2c3D4".repeat(6)}`;
  const trouble = { at: Date.now(), kind: "console", message: `Refused ${key} for ${card}` };
  browser.say({ type: "journey", steps: [], trouble: [trouble] });
  type(browser, "r1", `MARKED-WORDS the total is wrong, card ${card} key ${key}`);
  const waiting = await draftIn(browser, "waiting");
  const journal = join(box.home, "data", "pending", "journal.jsonl");
  await soon(async () => expect(await readFile(journal, "utf8")).toContain(waiting.id));
  const { id, fingerprint } = waiting;
  browser.say({ type: "decision", action: "approve", drafts: [{ id, fingerprint }] });
  const logged = await draftIn(browser, "logged");
  expect(logged.link).toBe(join(box.home, "issues", "exploroo-issues.md"));
  await browser.leave();
  const issue = await readFile(logged.link!, "utf8");
  expect(issue).toContain("MARKED-WORDS the total is wrong");
  expect(issue).toContain("Refused [masked]");
  const files = await box.files();
  for (const { path, text } of files) {
    expect(text, path).not.toContain(card);
    expect(text, path).not.toContain(key);
    if (path !== logged.link) expect(text, path).not.toMatch(/MARKED-WORDS|Orders/);
  }
  expect(files.filter(({ path }) => path.includes("pending"))).toEqual([]);
}, 30_000);

test("SPD-3.c: a hub that is told to stop keeps the drafts, and the next one shows them", async () => {
  await box.settings(SETTINGS);
  const browser = await connected();
  browser.say(START);
  type(browser, "r1", "The label is cut off");
  const { id } = await draftIn(browser, "waiting");
  process.kill((await box.hub()) as number, "SIGTERM");
  expect(await browser.ended).toBe(0);
  const next = await connected();
  expect((await draftIn(next, "waiting")).id).toBe(id);
  await next.leave();
}, 30_000);

test("SEC-5.a: a key that you type yourself reaches no log and no settings", async () => {
  await box.settings(SETTINGS);
  const browser = await connected();
  browser.say(START);
  type(browser, "r1", "The key hunter2-MARKED-KEY does not work");
  await draftIn(browser, "waiting");
  process.kill((await box.hub()) as number, "SIGTERM");
  await browser.ended;
  for (const { path, text } of await box.files()) {
    if (!path.includes("pending")) expect(text, path).not.toContain("MARKED");
  }
}, 30_000);

test("CUS-1.a: a mistake made by hand while it runs is told with its place, and the last good settings stay", async () => {
  await box.settings(SETTINGS);
  const browser = await connected();
  await box.settings({ ...SETTINGS, storage: { capMegabytes: "SECRET" } });
  const told = await soon(() => {
    const reply = browser.heard.find((one) => one.type === "reply");
    expect(reply).toBeDefined();
    return reply;
  });
  expect(told).toMatchObject({ text: expect.stringContaining("storage.capMegabytes") });
  expect(JSON.stringify(told)).not.toContain("SECRET");
  expect(states(browser).at(-1)?.overview.ai.id).toBe("scripted");
  await browser.leave();
}, 30_000);

test("ISS-5.c: what is too large is refused with a word, and the connection lives on", async () => {
  const browser = await connected();
  browser.say({ type: "evidence", data: "x".repeat(31_000_000) });
  await soon(() =>
    expect(browser.heard).toContainEqual(
      expect.objectContaining({ type: "reply", problem: true, text: expect.stringContaining("too large") }),
    ),
  );
  const before = states(browser).length;
  browser.say(SAMPLE.hello);
  await soon(() => expect(states(browser).length).toBeGreaterThan(before));
  browser.raw(Buffer.from("GET / HTTP/1.1\r\n\r\n"));
  expect(await browser.ended).toBe(1);
}, 30_000);
