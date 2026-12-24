import { writeFile } from 'node:fs/promises';
import { open, shots, sleep } from './browser.mjs';

const middle = (b) => [b.x + b.width / 2, b.y + b.height / 2];

/** Shadow roots, same-origin and cross-origin frames, and a frame the extension may not enter. */
export async function frames(browser, base) {
  const out = [];
  const check = (name, ok, detail = '') => out.push({ name, ok, detail: String(detail) });
  const tab = await open(browser, `${base}/components`);
  const { page } = tab;
  await sleep(500);
  await tab.all({ t: 'mode', mode: 'mark' });
  const looks = async () => (await tab.all({ t: 'look' })).filter((f) => f.reply);

  await page.mouse.click(...middle(await page.locator('[data-t=city-lisbon]').boundingBox()));
  const card = await page.locator('[data-testid=trip-lisbon] price-tag').boundingBox();
  await page.mouse.click(card.x + 40, card.y + card.height / 2);
  for (const [frame, id] of [['Passenger details', 'pax-error'], ['Payment form', 'pay-amount']]) {
    await page.mouse.click(...middle(await page.frameLocator(`iframe[title="${frame}"]`).locator(`[data-t=${id}]`).boundingBox()));
  }
  await sleep(500);
  const marked = (await looks()).flatMap((f) => f.reply.marks);
  const truths = marked.map((m) => m.truth);
  check('open shadow root', truths.includes('city-lisbon'), truths);
  check('closed shadow root of the page', truths.includes('price-lisbon'), marked.find((m) => m.truth === 'price-lisbon')?.about.selector);
  check('same-origin frame', truths.includes('pax-error'));
  check('cross-origin frame on an allowed site', truths.includes('pay-amount'));
  check('one numbering across frames', marked.map((m) => m.n).sort().join() === '1,2,3,4', marked.map((m) => m.n));
  const outlines = (await looks()).filter((f) => f.reply.outline).length;
  check('one outline across frames', outlines === 1, outlines);
  await page.screenshot({ path: `${shots}frames.png` });

  const blocked = await page.locator('#blocked').boundingBox();
  const areas = await tab.areas();
  const opaque = areas.opaque[0];
  check('a frame the extension cannot read is reported as opaque', areas.opaque.length === 1 && Math.abs(opaque.x - blocked.x) < 2 && Math.abs(opaque.w - blocked.width) < 2);
  const cardField = await page.frameLocator('#cross').locator('[data-t=pay-card]').boundingBox();
  const hit = areas.sensitive.find((r) => Math.abs(r.x - cardField.x) < 2 && Math.abs(r.y - cardField.y) < 2);
  check('card field in a cross-origin frame is located in page coordinates', Boolean(hit));
  const url = `data:image/png;base64,${(await page.screenshot()).toString('base64')}`;
  const p = await tab.picture({ url, width: areas.width, masks: [...areas.sensitive, ...areas.opaque] });
  await writeFile(`${shots}frames-painted.png`, Buffer.from(p.base64, 'base64'));
  await page.close();
  return out;
}

/** Scroll containers, sticky headers, drawn regions, a disabled button and Escape. */
export async function movement(browser, base) {
  const out = [];
  const check = (name, ok, detail = '') => out.push({ name, ok, detail: String(detail) });
  const tab = await open(browser, `${base}/dashboard`);
  const { page } = tab;
  await tab.ask({ t: 'mode', mode: 'mark' });
  await page.mouse.click(...middle(await page.locator('[data-t=km-6]').boundingBox()));
  const chart = await page.locator('[data-t=chart]').boundingBox();
  await page.mouse.move(chart.x + 200, chart.y + 90);
  await page.mouse.down();
  for (let a = 0; a <= 20; a += 1) await page.mouse.move(chart.x + 270 - 70 * Math.cos(a / 3.18), chart.y + 90 - 70 * Math.sin(a / 3.18));
  await page.mouse.up();
  await sleep(500);
  await page.screenshot({ path: `${shots}region.png` });
  const at = async (i) => (await tab.ask({ t: 'look' })).marks[i];
  const region = await at(1);
  check('a drawn region is anchored to what it covers', region.about.role === 'region' && region.truth === 'chart', region.truth);

  const scroller = page.locator('.scroll');
  await scroller.evaluate((e) => (e.scrollTop = 30));
  await sleep(300);
  const cell = await page.locator('[data-t=km-6]').boundingBox();
  let m = await at(0);
  check('mark follows a scroll container', Math.abs(m.pen.y + m.pen.h / 2 - cell.y - cell.height / 2) < 4 && !m.hidden);
  await scroller.evaluate((e) => (e.scrollTop += e.querySelector('[data-t=km-6]').getBoundingClientRect().top - e.getBoundingClientRect().top));
  await sleep(300);
  m = await at(0);
  check('mark under a sticky header is dimmed or hidden', m.behind || m.hidden, JSON.stringify({ behind: m.behind, hidden: m.hidden }));
  await scroller.evaluate((e) => (e.scrollTop = 400));
  await sleep(300);
  check('mark scrolled out of its container is hidden', (await at(0)).hidden);
  await scroller.evaluate((e) => (e.scrollTop = 0));
  await page.keyboard.press('Escape');
  check('Escape leaves marking', (await tab.ask({ t: 'look' })).mode === 'off');

  const errors = [];
  for (let i = 0; i < 25; i += 1) {
    await page.mouse.wheel(0, i % 8 < 4 ? 37 : -37);
    await sleep(16);
    const [look, want] = [await at(1), await page.locator('[data-t=chart]').boundingBox()];
    errors.push(Math.abs(look.target.y - want.y));
  }
  await sleep(200);
  const end = await at(1);
  const now = await page.locator('[data-t=chart]').boundingBox();
  check('marks are aligned after a scroll burst', Math.abs(end.target.y - now.y) < 1 && Math.abs(end.box.y - (now.y + (region.box.y - region.target.y))) < 1.5);
  await page.close();

  const orders = await open(browser, `${base}/orders`);
  await orders.ask({ t: 'mode', mode: 'mark' });
  await orders.page.mouse.click(...middle(await orders.page.locator('[data-t=email]').boundingBox()));
  const [mark] = (await orders.ask({ t: 'look' })).marks;
  check('a disabled button with pointer-events: none is found', mark.truth === 'email' && mark.about.state.includes('disabled'), mark.truth);
  await orders.page.close();
  return out;
}

/** What is lost when the script arrives in a page that is already open. */
export async function late(browser, base) {
  const page = await browser.context.newPage();
  await page.goto(`${base}/hostile?attack=listeners&late=1`);
  await sleep(300);
  await browser.worker.evaluate(async (u) => {
    const tabId = await spike.tab(u);
    await chrome.scripting.executeScript({ target: { tabId }, files: ['layer.js'] });
    await spike.ask(tabId, 0, { t: 'mode', mode: 'mark' });
  }, page.url());
  await page.mouse.click(...middle(await page.locator('[data-t=total]').boundingBox()));
  await sleep(200);
  const marks = await browser.worker.evaluate(async (u) => (await spike.ask(await spike.tab(u), 0, { t: 'look' })).marks.length, page.url());
  await page.close();
  return [{ name: 'known limit: injected late, a page that stops events at window wins', ok: marks === 0, detail: `${marks} marks` }];
}
