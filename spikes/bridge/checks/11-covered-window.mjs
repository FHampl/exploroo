// Q5 extra: a picture of a window that another window covers, and of a minimised one.
import { sleep } from '../lib/env.mjs';
import { main, setup } from '../lib/setup.mjs';
main(async (browser, r) => {
  const s = await setup(browser, { patch: { host_permissions: ['<all_urls>'], optional_host_permissions: [] } });
  const site = await s.br.open(`${s.sites.a}/one`);
  await s.br.send('Target.activateTarget', { targetId: site.targetId }); await sleep(800);
  const windowId = await s.control.eval('chrome.windows.getLastFocused().then((w) => w.id)');
  const shot = async () => { const v = await s.call('shot', windowId); return v.ok ? `picture in ${v.ms} ms` : v.error; };
  const state = () => site.eval('document.visibilityState');
  r.inFront = [await shot(), await state()];
  const { windowId: mine, bounds } = await s.br.send('Browser.getWindowForTarget', { targetId: site.targetId });
  const { targetId } = await s.br.send('Target.createTarget', { url: `${s.sites.b}/one`, newWindow: true });
  const { windowId: cover } = await s.br.send('Browser.getWindowForTarget', { targetId });
  await s.br.send('Browser.setWindowBounds', { windowId: cover, bounds: { left: bounds.left - 10, top: bounds.top - 10, width: bounds.width + 60, height: bounds.height + 60 } });
  await sleep(2500);
  r.covered = [await shot(), await state()];
  r.coverBounds = [bounds, (await s.br.send('Browser.getWindowBounds', { windowId: cover })).bounds].map((b) => `${b.left},${b.top} ${b.width}x${b.height}`);
  await s.br.send('Target.closeTarget', { targetId }); await sleep(1200);
  r.uncovered = [await shot(), await state()];
  await s.br.send('Browser.setWindowBounds', { windowId: mine, bounds: { windowState: 'minimized' } }); await sleep(3000);
  r.minimised = [await shot(), await state(), (await s.br.send('Browser.getWindowBounds', { windowId: mine })).bounds.windowState];
  await s.done();
});
