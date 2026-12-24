import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { chromium } from 'playwright';

export const shots = new URL('../shots/', import.meta.url).pathname;
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * A real Chromium with the built extension in its own throwaway profile.
 * `real` sets the scale at the window: Playwright's emulated scale draws cross-origin frames at half size.
 */
export async function launch(extension, { real = false } = {}) {
  const profile = await mkdtemp(`${tmpdir()}/exploroo-pointing-`);
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    headless: true,
    ...(real ? { viewport: null } : { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 }),
    args: [
      ...(extension ? [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`] : []),
      ...(real ? ['--force-device-scale-factor=2', '--window-size=1280,960'] : []),
    ],
  });
  const worker = extension && (context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker')));
  return {
    context,
    worker,
    async close() {
      await context.close();
      await rm(profile, { recursive: true, force: true });
    },
  };
}

/** Speaks to the layer the way the product does: through the extension worker. */
export async function open({ context, worker }, url, init) {
  const page = await context.newPage();
  if (init) await page.addInitScript(init.fn, init.arg);
  await page.goto(url);
  const tab = await worker.evaluate((u) => spike.tab(u), page.url());
  await worker.evaluate(() => spike.resetCounter());
  return {
    page,
    tab,
    ask: (message, frameId = 0) => worker.evaluate(([t, f, m]) => spike.ask(t, f, m), [tab, frameId, message]),
    all: (message) => worker.evaluate(([t, m]) => spike.all(t, m), [tab, message]),
    areas: () => worker.evaluate((t) => spike.areas(t), tab),
    picture: (args) => worker.evaluate((a) => spike.picture(a), args),
  };
}

/** Counts pixels close to a colour inside a box of a screenshot, in page coordinates. */
export async function countColour(worker, png, width, box, rgb) {
  return worker.evaluate(async ([base64, w, b, [r, g, bl]]) => {
    const map = await createImageBitmap(await (await fetch(`data:image/png;base64,${base64}`)).blob());
    const k = map.width / w;
    const canvas = new OffscreenCanvas(map.width, map.height);
    const c = canvas.getContext('2d');
    c.drawImage(map, 0, 0);
    const { data } = c.getImageData(Math.round(b.x * k), Math.round(b.y * k), Math.max(1, Math.round(b.w * k)), Math.max(1, Math.round(b.h * k)));
    let n = 0;
    for (let i = 0; i < data.length; i += 4) n += Math.abs(data[i] - r) + Math.abs(data[i + 1] - g) + Math.abs(data[i + 2] - bl) < 60 ? 1 : 0;
    return n;
  }, [png.toString('base64'), width, box, rgb]);
}
