// Q6: Playwright on the real side panel. Playwright starts the browser, the icon is clicked through CDP or the command key.
import { rmSync } from 'node:fs';
import { chromium } from 'playwright';
import { buildExt, IDS } from '../ext/build.mjs';
import { BROWSERS, newProfile, sleep, startSites, until } from '../lib/env.mjs';
import { installHost } from '../hub/install.mjs';
const PORT = 9391;
const run = async (browser, r) => {
  const profile = newProfile(`pw-${browser}`);
  installHost(profile, [IDS.main]);
  const sites = await startSites();
  const context = await chromium.launchPersistentContext(profile, { executablePath: BROWSERS[browser], headless: process.env.HEADLESS === '1', viewport: null, timeout: 90000,
    ignoreDefaultArgs: ['--disable-extensions'], args: [`--remote-debugging-port=${PORT}`, '--enable-unsafe-extension-debugging', '--host-resolver-rules=MAP *.test 127.0.0.1'] });
  try {
    const cdp = await context.browser().newBrowserCDPSession();
    const { id } = await cdp.send('Extensions.loadUnpacked', { path: buildExt(`pw-${browser}`) });
    const control = await context.newPage(); await control.goto(`chrome-extension://${id}/page.html`);
    r.worker = await control.evaluate(() => globalThis.call('whoami')); // also waits until the worker listens
    const page = await context.newPage();
    await page.goto(`${sites.a}/one`);
    await page.bringToFront();
    if (process.env.BY === 'key') {
      // page.keyboard.press('Meta+Shift+Y') never reaches chrome.commands. The raw event with a native key code does.
      const key = { key: 'Y', code: 'KeyY', windowsVirtualKeyCode: 89, nativeVirtualKeyCode: 16, modifiers: 4 | 8 };
      const session = await context.newCDPSession(page);
      await session.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...key });
      await session.send('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
    }
    else {
      const { targetInfos: all } = await cdp.send('Target.getTargets', { filter: [{}] });
      await cdp.send('Extensions.triggerAction', { id, targetId: all.find((t) => t.type === 'tab' && t.url === page.url()).targetId });
    }
    await sleep(1500);
    r.workerLog = await control.evaluate(() => globalThis.call('log'));
    const { targetInfos } = await until(async () => { const t = await cdp.send('Target.getTargets', { filter: [{}] }); return t.targetInfos.some((x) => x.url.endsWith('/panel.html')) && t; }, 15000, 'panel target');
    r.panelTargets = targetInfos.filter((t) => t.url.endsWith('/panel.html')).map((t) => t.type);
    await sleep(1000);
    r.inContextPages = context.pages().some((p) => p.url().endsWith('/panel.html'));
    // The panel is not in context.pages(), so a second Playwright client joins over the debugging port and finds it.
    const joined = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
    const panel = joined.contexts().flatMap((c) => c.pages()).find((p) => p.url().endsWith('/panel.html'));
    r.inConnectOverCdpPages = !!panel;
    if (panel) {
      await panel.getByRole('button', { name: 'Talk' }).click({ timeout: 8000 });
      r.afterClick = await panel.locator('#s').textContent();
      r.screenshotBytes = (await panel.screenshot()).length;
    }
    r.id = id === IDS.main;
  } finally { await context.close(); sites.close(); rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
};
const names = process.argv.slice(2).length ? process.argv.slice(2) : ['chromium', 'edge'];
for (const b of names) { const r = {}; try { await run(b, r); } catch (e) { r.FAILED = e.message.slice(0, 600); } console.log(b, JSON.stringify(r, null, 1)); }
process.exit();
