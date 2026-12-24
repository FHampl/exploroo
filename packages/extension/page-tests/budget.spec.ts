/** The layer's budgets, measured on a page of about 7,600 elements in the real browser. */
// biome-ignore-all lint/suspicious/noConsole: the measured numbers are the result of this file

import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import type { CDPSession } from "@playwright/test";
import { expect, middleOf, POINTING, RUNNING, test } from "./open.js";

const built = (name: string) => readFileSync(new URL(`./.out/extension/${name}.js`, import.meta.url));

test("[SPD-1.c] the layer is under 30 KB compressed, both scripts together", () => {
  const size = gzipSync(built("page")).length + gzipSync(built("page-errors")).length;
  console.log(`layer: ${(size / 1024).toFixed(1)} KB compressed`);
  expect(size).toBeLessThan(30 * 1024);
});

interface TraceEvent {
  name: string;
  dur?: number;
  args?: { data?: { type?: string } };
}

/** How long the browser spent in every handler of one kind of event, in milliseconds. */
async function handlerTimes(cdp: CDPSession, type: string, act: () => Promise<void>): Promise<number[]> {
  const events: TraceEvent[] = [];
  cdp.on("Tracing.dataCollected", ({ value }) => events.push(...(value as unknown as TraceEvent[])));
  const done = new Promise((resolve) => cdp.once("Tracing.tracingComplete", resolve));
  await cdp.send("Tracing.start", { transferMode: "ReportEvents", categories: "devtools.timeline" });
  await act();
  await cdp.send("Tracing.end");
  await done;
  return events
    .filter(({ name, args }) => name === "EventDispatch" && args?.data?.type === type)
    .map(({ dur = 0 }) => dur / 1000)
    .sort((a, b) => a - b);
}

test("[SPD-1.a] the highlight is found, named and drawn in the pointer event itself, p95 under 8 ms", async ({
  open,
}) => {
  const tab = await open("dashboard.html?rows=500", { state: POINTING });
  await expect.poll(() => tab.look()).toBeTruthy();
  expect(await tab.page.evaluate(() => document.querySelectorAll("*").length)).toBeGreaterThan(7000);
  const cdp = await tab.page.context().newCDPSession(tab.page);
  const times = await handlerTimes(cdp, "pointermove", async () => {
    for (let step = 0; step < 200; step += 1)
      await tab.page.mouse.move(40 + ((step * 53) % 1180), 60 + ((step * 29) % 700));
  });
  const at = (part: number) => times[Math.floor(times.length * part)] ?? Number.NaN;
  console.log(
    `highlight: p50 ${at(0.5)} ms, p95 ${at(0.95)} ms, worst ${times.at(-1)} ms, n ${times.length}`,
  );
  expect(times.length).toBeGreaterThan(150);
  expect(at(0.95)).toBeLessThan(8);
});

/** Share of the main thread in use, in percent. */
async function busy(cdp: CDPSession, ms: number): Promise<number> {
  const read = async () => {
    const { metrics } = await cdp.send("Performance.getMetrics");
    return Object.fromEntries(metrics.map(({ name, value }) => [name, value]));
  };
  const before = await read();
  await new Promise((resolve) => setTimeout(resolve, ms));
  const after = await read();
  const spent = (after.TaskDuration ?? 0) - (before.TaskDuration ?? 0);
  return (100 * spent) / ((after.Timestamp ?? 1) - (before.Timestamp ?? 0));
}

test("[SPD-1.b] standing still costs under 1% of the main thread, with marks and with the listening sign", async ({
  open,
}) => {
  const sign = { state: "listening" as const, waiting: 0 };
  const tab = await open("dashboard.html?rows=500", { state: { ...POINTING, sign } });
  for (const name of ["km-2", "stops-4", "revenue"]) await tab.clickOn(name);
  await expect.poll(async () => (await tab.marks()).filter(({ moving }) => moving === 0).length).toBe(3);
  const { x, y } = await middleOf(tab.at("revenue"));
  await tab.page.mouse.move(x, y);
  const cdp = await tab.page.context().newCDPSession(tab.page);
  await cdp.send("Performance.enable");
  // A measurement needs its time. This is the one wait of the suite that is fixed. The first part is still the arriving
  // pointer and not rest, so it does not count.
  await busy(cdp, 700);
  const withMarks = await busy(cdp, 2000);
  await tab.change(RUNNING);
  await tab.stop();
  const without = await busy(cdp, 1500);
  console.log(`idle: ${withMarks.toFixed(2)}% with three marks, ${without.toFixed(2)}% with the session off`);
  expect(withMarks - without).toBeLessThan(1);
});
