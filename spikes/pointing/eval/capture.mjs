import { mkdir, writeFile } from 'node:fs/promises';
import { open, shots, sleep } from '../checks/browser.mjs';
import { card } from '../src/card.js';

const FRAMES = { pax: 'Passenger details', pay: 'Payment form' };

/** Where a target is on screen. Closed roots are only known to the fixture itself. */
async function boxOf(page, id) {
  const frame = FRAMES[id.split('-')[0]];
  if (frame) return page.frameLocator(`iframe[title="${frame}"]`).locator(`[data-t="${id}"]`).boundingBox();
  const closed = await page.evaluate((t) => {
    for (const root of window.__closed ?? []) {
      const r = root.querySelector(`[data-t="${t}"]`)?.getBoundingClientRect();
      if (r) return { x: r.x, y: r.y, width: r.width, height: r.height };
    }
    return null;
  }, id);
  return closed ?? page.locator(`[data-t="${id}"]`).first().boundingBox();
}

async function pointAt(page, mark) {
  if (mark.region) {
    const [a, b] = [await boxOf(page, mark.region[0]), await boxOf(page, mark.region[1])];
    const [cx, cy] = [(a.x + b.x + b.width) / 2, (a.y + b.y + b.height) / 2];
    const [rx, ry] = [a.width / 2 + 24, (b.y + b.height - a.y) / 2 + 16];
    const at = (t) => [cx + rx * Math.cos(t), cy + ry * Math.sin(t)];
    await page.mouse.move(...at(-1));
    await page.mouse.down();
    for (let t = -1; t < 5.4; t += 0.25) await page.mouse.move(...at(t));
    await page.mouse.up();
    return;
  }
  const b = await boxOf(page, mark.element ?? mark.target);
  const [fx, fy] = mark.point ?? [0.5, 0.5];
  const text = mark.target.startsWith('ontime') || mark.target === 'Lyon-May' ? 0.8 : fx;
  await page.mouse.move(b.x + b.width * text - 2, b.y + b.height * fy);
  await page.mouse.click(b.x + b.width * text, b.y + b.height * fy);
}

/** Room around the marks, so the picture shows what they belong to. */
function cropAround(boxes, view) {
  const pad = 130;
  const x0 = Math.min(...boxes.map((b) => b.x)) - pad;
  const y0 = Math.min(...boxes.map((b) => b.y)) - pad;
  const x1 = Math.max(...boxes.map((b) => b.x + b.w)) + pad;
  const y1 = Math.max(...boxes.map((b) => b.y + b.h)) + pad;
  const w = Math.min(view.w, Math.max(620, x1 - x0));
  const h = Math.min(view.h, Math.max(340, y1 - y0));
  const x = Math.max(0, Math.min((x0 + x1 - w) / 2, view.w - w));
  const y = Math.max(0, Math.min((y0 + y1 - h) / 2, view.h - h));
  return { x, y, w, h };
}

/** Points at each target with the real mouse and collects exactly what the product would send. */
export async function capture(browser, base, samples) {
  await mkdir(`${shots}crops`, { recursive: true });
  const out = [];
  for (const sample of samples) {
    const tab = await open(browser, `${base}/${sample.app}`);
    const { page } = tab;
    await sleep(400);
    const view = await page.evaluate(() => ({ w: innerWidth, h: innerHeight }));
    await tab.all({ t: 'mode', mode: 'mark' });
    for (const mark of sample.marks) {
      await pointAt(page, mark);
      await sleep(120);
    }
    await tab.all({ t: 'mode', mode: 'off' });
    await sleep(350);
    const areas = await tab.areas();
    const found = (await tab.all({ t: 'look' })).flatMap(({ frameId, reply }) =>
      (reply?.marks ?? []).map((m) => {
        const at = areas.frames[frameId];
        const move = (b) => ({ x: Math.round(at.x + b.x), y: Math.round(at.y + b.y), w: Math.round(b.w), h: Math.round(b.h) });
        const frame = frameId ? Object.values(FRAMES)[m.truth.startsWith('pay') ? 1 : 0] : '';
        return { n: m.n, truth: m.truth, box: move(m.box), about: { ...m.about, frame, position: move(m.about.position) } };
      }),
    ).sort((a, b) => a.n - b.n);
    const url = `data:image/png;base64,${(await page.screenshot()).toString('base64')}`;
    const picture = await tab.picture({ url, width: areas.width, masks: [...areas.sensitive, ...areas.opaque], crop: cropAround(found.map((m) => m.box), view) });
    await writeFile(`${shots}crops/${sample.id}.png`, Buffer.from(picture.base64, 'base64'));
    const picked = sample.marks.map((m, i) => m.region || found[i]?.truth === (m.element ?? m.target));
    out.push({
      id: sample.id,
      card: card({ title: await page.title(), url: page.url(), view, words: sample.words, marks: found }),
      picture,
      picked: found.length === sample.marks.length && picked.every(Boolean),
      truths: found.map((m) => m.truth),
    });
    await page.close();
  }
  return out;
}
