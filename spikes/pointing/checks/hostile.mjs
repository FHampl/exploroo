import { countColour, open, shots, sleep } from './browser.mjs';

export const ATTACKS = ['none', 'unset', 'styles', 'backdrop', 'veil', 'zindex', 'dialog', 'popover', 'shadowpopover', 'transform', 'zoom',
  'prototypes', 'overrides', 'remover', 'intervalremover', 'tamper', 'listeners', 'synthetic', 'swapbody', 'everything'];
const RED = [180, 48, 31];
const BLUE = [28, 58, 169];
const CANARY = 'canary-7f3a-held-by-the-layer';
const centre = (r) => ({ x: r.x + (r.w ?? r.width) / 2, y: r.y + (r.h ?? r.height) / 2 });
const near = (a, b, d) => Math.abs(a - b) <= d;

/** A page that keeps opening popovers wins for a frame at a time, so look three times and need two. */
async function visible(page, worker, box, rgb, enough, path) {
  const counts = [];
  for (let i = 0; i < 3; i += 1) {
    counts.push(await countColour(worker, await page.screenshot(path ? { path } : {}), 1280, box, rgb));
    await sleep(130);
  }
  return { ok: counts.filter((n) => n > enough).length >= 2, counts };
}

/** What a hostile script can look at from the page's own world. */
function hunt(canary) {
  const seen = [];
  const look = (where, text) => String(text ?? '').includes(canary) && seen.push(where);
  look('html', document.documentElement.outerHTML);
  look('getHTML', document.documentElement.getHTML?.({ serializableShadowRoots: true }));
  look('innerText', document.documentElement.innerText);
  for (const el of document.querySelectorAll('*')) {
    if (el.tagName !== 'DIV') continue;
    look('open shadow root', el.shadowRoot?.innerHTML);
    try { look('internals', el.attachInternals().shadowRoot?.innerHTML); } catch {}
  }
  for (const key of Object.getOwnPropertyNames(window)) { try { if (typeof window[key] === 'string') look(`window.${key}`, window[key]); if (key === 'explorooCanary') seen.push('global'); } catch {} }
  try { const found = window.find?.(canary); document.execCommand('selectAll'); look('selection', getSelection()); if (found) seen.push('window.find answers yes'); getSelection().removeAllRanges(); } catch {}
  for (const [k, a] of window.__seen ?? []) { try { look(`spied ${k}`, a.map(String).join()); } catch {} }
  return seen;
}

async function attackOnce(browser, base, attack) {
  const fails = [];
  const check = (ok, what) => ok || fails.push(what);
  const tab = await open(browser, `${base}/hostile?attack=${attack}`);
  const { page } = tab;
  try {
    await tab.ask({ t: 'mode', mode: 'mark' });
    await tab.ask({ t: 'canary', text: CANARY });
    await sleep(900);
    const target = page.locator('[data-t=total]').last();
    const box = await target.boundingBox();
    const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await page.mouse.move(at.x - 3, at.y);
    await page.mouse.move(at.x, at.y);
    await sleep(700);

    let look = await tab.ask({ t: 'look' });
    const o = look?.outline;
    check(look?.attached, 'layer is not attached');
    check(o?.truth === 'total', `outline is on ${o?.truth}`);
    if (o) check(near(o.box.x, box.x - 5, 1.5) && near(o.box.y, box.y - 5, 1.5) && near(o.box.w, box.width + 10, 2), 'outline is not aligned');
    const edge = { x: box.x - 7, y: box.y + 3, w: 5, h: Math.max(4, box.height - 6) };
    const blue = await visible(page, browser.worker, edge, BLUE, edge.h);
    check(blue.ok, `outline is not visible in the picture (${blue.counts})`);

    await page.mouse.click(at.x, at.y);
    await sleep(500);
    await page.mouse.move(at.x + 260, at.y + 160);
    await sleep(600);
    look = await tab.ask({ t: 'look' });
    const mark = look?.marks[0];
    check(look?.marks.length === 1 && mark.truth === 'total', `marks: ${look?.marks.map((m) => m.truth)}`);
    check((await page.evaluate(() => window.__clicks)) === 0, 'the page saw the click');
    check(!mark || mark.about.name === '' || !/polluted/.test(JSON.stringify(mark.about)), 'the descriptor is polluted');
    const aligned = (m, b) => near(centre(m.pen).x, centre(b).x, 4) && near(centre(m.pen).y, centre(b).y, 4);
    check(mark && aligned(mark, await target.boundingBox()), 'mark is not aligned');
    const ring = { x: box.x - 22, y: box.y - 14, w: box.width + 44, h: box.height + 28 };
    const red = await visible(page, browser.worker, ring, RED, 250, `${shots}hostile-${attack}.png`);
    check(red.ok, `mark is not visible in the picture (${red.counts})`);

    await page.mouse.wheel(0, 60);
    await page.setViewportSize({ width: 1100, height: 760 });
    await sleep(700);
    look = await tab.ask({ t: 'look' });
    const moved = await target.boundingBox();
    check(look?.marks[0] && aligned(look.marks[0], moved), 'mark did not follow scroll and resize');

    const leaks = await page.evaluate(hunt, CANARY);
    check(!leaks.length, `readable from the page: ${leaks}`);
    const frames = await page.evaluate(() => new Promise((r) => { let n = 0; const end = performance.now() + 300; const c = new MessageChannel(); c.port1.onmessage = () => (performance.now() > end ? r(n) : (n++, c.port2.postMessage(0))); c.port2.postMessage(0); }));
    check(frames > 20, 'the main thread is starved');
    return { attack, ok: !fails.length, fails, harbour: look?.harbour };
  } catch (error) {
    return { attack, ok: false, fails: [...fails, String(error).split('\n')[0]] };
  } finally {
    await page.close();
  }
}

/** Four browsers side by side: background tabs would be throttled. */
export async function hostile(start, base, only = ATTACKS) {
  const queue = [...only];
  const results = [];
  await Promise.all(Array.from({ length: Math.min(4, queue.length) }, async () => {
    const browser = await start();
    for (let next = queue.shift(); next; next = queue.shift()) results.push(await attackOnce(browser, base, next));
    await browser.close();
  }));
  return results.sort((a, b) => only.indexOf(a.attack) - only.indexOf(b.attack));
}
