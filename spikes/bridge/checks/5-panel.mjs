// Q6: the real side panel: opening it, whether it stays, driving it, and a picture of page plus panel. Also streaming a tab (Q5 extra).
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { OUT, sleep, until } from '../lib/env.mjs';
import { main, setup } from '../lib/setup.mjs';
import { clickAction, connectUi, uiArgs } from '../lib/ui.mjs';
main(async (browser, r) => {
  const port = browser === 'edge' ? 9371 : 9370;
  const s = await setup(browser, { args: uiArgs(port) });
  const ui = await connectUi(port);
  const front = async (p) => { await s.br.send('Target.activateTarget', { targetId: p.targetId }); await sleep(700); };
  const panelTargets = async () => (await s.br.targets()).filter((t) => t.url.endsWith('/panel.html'));
  const site = await s.br.open(`${s.sites.a}/one`);
  await front(site);
  r.stream = {};
  await clickAction(ui);
  await until(async () => (await panelTargets()).length, 10000, 'panel');
  r.openedByIcon = { log: await s.call('log'), targetTypes: (await panelTargets()).map((t) => t.type), contexts: await s.call('panel') };
  const panel = await s.br.attach((await panelTargets()).find((t) => t.type === 'page' || t.type === 'other').targetId);
  const loadedAt = await panel.eval('loadedAt');
  const same = async () => ({ open: (await s.call('panel')) === 1, sameDocument: (await panel.eval('loadedAt').catch(() => 0)) === loadedAt });
  // A trusted click in the real panel, once the opening animation has given it a size
  await until(() => panel.eval('innerWidth > 100'), 10000, 'panel size');
  const box = await panel.eval('(() => { const b = document.getElementById("b").getBoundingClientRect(); return { x: b.x + 10, y: b.y + 10, w: innerWidth, h: innerHeight }; })()');
  for (const type of ['mousePressed', 'mouseReleased']) await panel.send('Input.dispatchMouseEvent', { type, x: box.x, y: box.y, button: 'left', clickCount: 1 });
  r.clickInPanel = { text: await panel.eval('document.getElementById("s").textContent'), panelSize: `${box.w}x${box.h}` };
  // Pictures of both parts, no macOS permission involved
  for (const [name, t] of [['page', site], ['panel', panel]]) writeFileSync(join(OUT, `${browser}-${name}.png`), Buffer.from((await t.send('Page.captureScreenshot')).data, 'base64'));
  // A tab stream started from the click: does it survive a move to another origin?
  r.stream.start = await s.call('stream');
  await s.br.goto(site, `${s.sites.b}/one`); await sleep(1000);
  r.stream.afterOtherOrigin = await s.call('frame');
  r.stays = { navigation: await same() };
  const other = await s.br.open(`${s.sites.b}/two`); await front(other);
  r.stays.otherTab = await same();
  await front(site); r.stays.backToFirstTab = await same();
  await site.send('Page.reload'); await sleep(500); r.stays.reload = await same();
  // Keyboard command, sent into the page through CDP, then through the browser's own UI
  await s.call('closePanel'); await sleep(800);
  r.closed = (await s.call('panel')) === 0;
  await front(other);
  const before = (await s.call('log')).length;
  const key = { key: 'Y', code: 'KeyY', windowsVirtualKeyCode: 89, nativeVirtualKeyCode: 16, modifiers: 4 | 8 };
  await other.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...key }); await other.send('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
  await sleep(1200);
  r.commandThroughCdp = { log: (await s.call('log')).slice(before), panels: await s.call('panel'), shot: await s.call('shot'), registered: await s.control.eval('chrome.commands.getAll()') };
  await s.done();
});
