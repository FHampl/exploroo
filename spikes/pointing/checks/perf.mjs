import { open, sleep } from './browser.mjs';

const ms = (n) => Number(n.toFixed(2));

/** Highlight latency on a page with about 5,000 elements, then the main-thread cost of standing still. */
export async function perf(start, base, extension) {
  const out = [];
  const url = `${base}/dashboard?rows=500`;
  const measureIdle = async (page) => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Performance.enable');
    const read = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
    const a = await read();
    await sleep(5000);
    const b = await read();
    return ((b.TaskDuration - a.TaskDuration) / (b.Timestamp - a.Timestamp)) * 100;
  };

  const browser = await start(extension);
  const tab = await open(browser, url);
  const { page } = tab;
  const elements = await page.evaluate(() => document.querySelectorAll('*').length);
  await tab.ask({ t: 'mode', mode: 'mark' });
  await sleep(300);
  await tab.ask({ t: 'stats', reset: true });
  for (let i = 0; i < 300; i += 1) await page.mouse.move(40 + ((i * 53) % 1180), 60 + ((i * 29) % 700));
  await sleep(200);
  const { work, paint } = await tab.ask({ t: 'stats' });
  out.push({ name: `highlight within one frame, ${elements} elements`, ok: work.p95 < 8 && paint.p95 < 34, detail: `handler p50 ${work.p50} p95 ${work.p95} max ${work.max} ms; event to after paint p50 ${paint.p50} p95 ${paint.p95} ms; n ${work.n}` });
  for (const id of ['km-2', 'stops-4', 'revenue']) {
    const b = await page.locator(`[data-t=${id}]`).boundingBox();
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  }
  await sleep(500);
  const withMarks = await measureIdle(page);
  await browser.close();

  const plain = await start(null);
  const bare = await plain.context.newPage();
  await bare.goto(url);
  await sleep(1000);
  const without = await measureIdle(bare);
  await plain.close();
  out.push({ name: 'idle cost under 1% of the main thread, marking on with 3 marks', ok: withMarks - without < 1, detail: `${ms(withMarks)}% with, ${ms(without)}% without` });
  return out;
}
