/** Talking: the microphone's sound reaches the hub, from the panel, from the page, and across a stopped worker. */
import { expect } from "@playwright/test";
import { startSession, test } from "./browser.js";
import type { FakeHub } from "./fake-hub.js";
import { follow, RATE, SOUND, samplesOf } from "./sound.js";

const args = [
  "--use-fake-device-for-media-stream",
  "--use-fake-ui-for-media-stream",
  `--use-file-for-fake-audio-capture=${SOUND}`,
  "--disable-features=AudioServiceOutOfProcess",
];
test.use({ options: { build: "test", args, headless: true, hasHub: true } });

const count = (hub: FakeHub, kind: string) => hub.kinds().filter((one) => one === kind).length;
const nth = (hub: FakeHub, phase: "begin" | "end", index: number) =>
  hub.heard.flatMap((m) => (m.type === "remark" && m.phase === phase ? [m] : []))[index];

test("[TLK-1.a][TLK-1.b] while the talk key is held, the sound arrives as 16 kHz samples, with marks", async ({
  started,
}) => {
  const { hub, app } = started;
  await startSession(started);
  await app.bringToFront();
  await app.keyboard.down("Alt");
  await app.keyboard.down("KeyT");
  await hub.wait((m) => m.type === "remark" && m.phase === "audio" && m.sequence > 5);
  await app.locator("#total").click();
  await app.waitForTimeout(700);
  await app.keyboard.up("KeyT");
  await app.keyboard.up("Alt");
  const end = await hub.wait((m) => m.type === "remark" && m.phase === "end" && m);
  const begin = nth(hub, "begin", 0);
  const samples = samplesOf(hub.heard, end.id);
  const seconds = ((end.at ?? 0) - (begin?.at ?? 0)) / 1000;
  expect(Math.abs(samples.length / RATE - seconds)).toBeLessThan(0.35);
  const heard = follow(samples);
  expect(heard.jumps).toEqual([]);
  expect(heard.worst).toBeGreaterThan(0.95);
  expect(count(hub, "remark mark")).toBe(1);
  // Everything of a remark comes before its end.
  expect(hub.kinds().lastIndexOf("remark audio")).toBeLessThan(hub.kinds().indexOf("remark end"));
  const after = count(hub, "remark audio");
  await app.waitForTimeout(400);
  expect(count(hub, "remark audio")).toBe(after);
});

test("[TLK-1.a] the key in the page talks too, at once from the second time on", async ({ started }) => {
  const { hub, app } = started;
  await startSession(started);
  await app.bringToFront();
  const waits: number[] = [];
  for (const index of [0, 1, 2, 3]) {
    const pressed = Date.now();
    await app.keyboard.down("Alt");
    await app.keyboard.down("KeyT");
    await expect.poll(() => count(hub, "remark begin"), { intervals: [10] }).toBe(index + 1);
    if (index > 0) waits.push(Date.now() - pressed);
    await app.waitForTimeout(600);
    await app.keyboard.up("KeyT");
    await app.keyboard.up("Alt");
    await expect.poll(() => count(hub, "remark end")).toBe(index + 1);
  }
  // The fastest one, because the other tests take the computer's time too.
  expect(Math.min(...waits)).toBeLessThan(200);
});

test("[TLK-1.a][SPD-4.a] nothing says listening before the microphone really records", async ({
  started,
}) => {
  const { hub, app } = started;
  const panel = await startSession(started);
  await app.waitForTimeout(500);
  await started.inOffscreen(`{
    const devices = navigator.mediaDevices;
    const open = devices.getUserMedia.bind(devices);
    devices.getUserMedia = async (wish) => {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      return open(wish);
    };
  }`);
  const pressed = Date.now();
  await panel.getByRole("button", { name: "Start listening" }).click();
  await app.waitForTimeout(700);
  await expect(panel.getByRole("button", { name: "Start listening" })).toBeVisible();
  await expect(panel.getByRole("banner").getByText("listening", { exact: true })).toHaveCount(0);
  expect(count(hub, "remark begin")).toBe(0);
  await expect(panel.getByRole("button", { name: "Stop listening" })).toBeVisible();
  expect(Date.now() - pressed).toBeGreaterThan(1400);
  await panel.getByRole("button", { name: "Stop listening" }).click();
  const end = await hub.wait((m) => m.type === "remark" && m.phase === "end" && m);
  // The time before is silence, so the marks still lie at the right words.
  expect(follow(samplesOf(hub.heard, end.id)).leadMs).toBeGreaterThan(1300);
});

test("[SPD-3.c] a worker stopped in the middle of a remark loses and doubles nothing", async ({
  started,
}) => {
  const { hub, app } = started;
  const panel = await startSession(started);
  // A tap keeps the microphone open until the next one.
  await panel.getByRole("button", { name: "Start listening" }).click();
  await hub.wait((m) => m.type === "remark" && m.phase === "audio" && m.sequence > 4);
  // While listening, a click marks only with Point on (TLK-7.b).
  await panel.getByRole("button", { name: "Point" }).click();
  await app.locator("#total").click();
  const before = hub.connections;
  await started.stopWorker();
  await expect.poll(() => hub.connections).toBe(before + 1);
  await app.locator("#save").click();
  await app.waitForTimeout(800);
  await app.bringToFront();
  await app.keyboard.press("Alt+KeyT");
  const end = await hub.wait((m) => m.type === "remark" && m.phase === "end" && m);
  const ids = new Set(hub.heard.flatMap((m) => (m.type === "remark" ? [m.id] : [])));
  expect([...ids]).toEqual([end.id]);
  const numbers = hub.heard.flatMap((m) =>
    m.type === "remark" && m.phase === "mark" ? [m.mark.number] : [],
  );
  expect([...new Set(numbers)]).toEqual([1, 2]);
  // The hub takes every sequence once, as the real one does.
  const seen = new Set<number>();
  const once = hub.heard.filter((m) => {
    if (m.type !== "remark" || m.phase !== "audio") return true;
    if (seen.has(m.sequence)) return false;
    return seen.add(m.sequence);
  });
  const heard = follow(samplesOf(once, end.id));
  expect(heard.jumps).toEqual([]);
  expect(heard.worst).toBeGreaterThan(0.95);
});

test("[CTX-3.a] no remark overtakes the failed request just before its end, typed or spoken", async ({
  started,
}) => {
  const { hub, app } = started;
  const panel = await startSession(started);
  const fail = async () => expect(await app.evaluate(async () => (await fetch("/missing")).status)).toBe(404);
  /** How many failed requests the hub had heard of when the last remark ended. */
  const toldBeforeEnd = async (ends: number) => {
    await expect.poll(() => count(hub, "remark end")).toBe(ends);
    const last = hub.heard.findLastIndex((m) => m.type === "remark" && m.phase === "end");
    return hub.heard.slice(0, last).flatMap((m) => (m.type === "journey" ? m.trouble : [])).length;
  };
  for (const round of [1, 2, 3]) {
    await panel.getByRole("textbox").fill("typed");
    await fail();
    await panel.getByRole("textbox").press("Enter");
    expect(await toldBeforeEnd(round)).toBe(round);
  }
  await panel.getByRole("button", { name: "Start listening" }).click();
  await expect(panel.getByRole("button", { name: "Stop listening" })).toBeVisible();
  await fail();
  await panel.getByRole("button", { name: "Stop listening" }).click();
  expect(await toldBeforeEnd(4)).toBe(4);
});
