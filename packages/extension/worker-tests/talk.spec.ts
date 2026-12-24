/** Talking: the microphone's sound reaches the hub, from the panel, from the page, and across a stopped worker. */
import { expect } from "@playwright/test";
import { startSession, test } from "./browser.js";
import type { FakeHub } from "./fake-hub.js";
import { likeness, RATE, SOUND, samplesOf } from "./sound.js";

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

test("[TLK-1.a][TLK-1.b] held in the panel, the sound arrives as 16 kHz samples, with marks", async ({
  started,
}) => {
  const { hub, app } = started;
  const panel = await startSession(started);
  const button = panel.getByRole("button", { name: "Hold to talk" });
  await button.hover();
  await panel.mouse.down();
  await hub.wait((m) => m.type === "remark" && m.phase === "audio" && m.sequence > 5);
  await app.locator("#total").click();
  await app.waitForTimeout(700);
  await panel.mouse.up();
  const end = await hub.wait((m) => m.type === "remark" && m.phase === "end" && m);
  const begin = nth(hub, "begin", 0);
  const samples = samplesOf(hub.heard, end.id);
  const seconds = ((end.at ?? 0) - (begin?.at ?? 0)) / 1000;
  expect(Math.abs(samples.length / RATE - seconds)).toBeLessThan(0.35);
  expect(likeness(samples)).toBeGreaterThan(0.95);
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

test("[SPD-3.c] a worker stopped in the middle of a remark loses and doubles nothing", async ({
  started,
}) => {
  const { hub, app } = started;
  const panel = await startSession(started);
  // A tap keeps the microphone open until the next one.
  await panel.getByRole("button", { name: "Hold to talk" }).click();
  await hub.wait((m) => m.type === "remark" && m.phase === "audio" && m.sequence > 4);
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
  expect(likeness(samplesOf(once, end.id))).toBeGreaterThan(0.95);
});
