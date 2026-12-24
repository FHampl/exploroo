// Q5: which grant makes chrome.tabs.captureVisibleTab reliable. Real icon clicks and real prompts, through lib/ui.mjs.
import { sleep } from '../lib/env.mjs';
import { main, setup } from '../lib/setup.mjs';
import { answerPrompt, clickAction, connectUi, uiArgs } from '../lib/ui.mjs';
const short = (v) => (v.ok ? `picture in ${v.ms} ms` : v.error.replace('Error: ', ''));
main(async (browser, r) => {
  const port = browser === 'edge' ? 9361 : 9360;
  const s = await setup(browser, { args: uiArgs(port) });
  const ui = await connectUi(port);
  const front = async (p) => { await s.br.send('Target.activateTarget', { targetId: p.targetId }); await sleep(700); };
  const shot = async (p) => { if (p) await front(p); return short(await s.call('shot')); };
  const ask = async (origins, options) => {
    s.control.eval(`globalThis.answer = null; chrome.permissions.request(${JSON.stringify({ origins })}).then((v) => { answer = v; }, (e) => { answer = e.message; }); 0`, true);
    const prompt = await answerPrompt(ui, options).catch((e) => e.message);
    await sleep(500);
    return { prompt, granted: await s.control.eval('answer') };
  };
  // activeTab only
  const tab = await s.br.open(`${s.sites.a}/one`);
  const a = (r.activeTabOnly = { beforeClick: await shot(tab) });
  a.clicked = await clickAction(ui); await sleep(1500);
  a.afterClick = await shot();
  await s.br.goto(tab, `${s.sites.a}/two`); a.sameOriginOtherPage = await shot(tab);
  await tab.send('Page.reload'); await sleep(700); a.reload = await shot(tab);
  await s.br.goto(tab, `${s.sites.b}/one`); a.otherOrigin = await shot(tab);
  await s.br.goto(tab, `${s.sites.a}/one`); a.backOnFirstOrigin = await shot(tab);
  const second = await s.br.open(`${s.sites.a}/one`); a.secondTabSameOrigin = await shot(second);
await s.br.goto(second, `${s.sites.a}/two`);
  const tabTarget = (await s.br.targets()).find((t) => t.type === 'tab' && t.url === `${s.sites.a}/two`);
  await s.br.send('Extensions.triggerAction', { id: s.id, targetId: tabTarget.targetId }).catch((e) => { a.triggerActionError = e.message; });
  await sleep(1000); a.afterCdpTriggerAction = await shot(second);
  // The browser opens the panel itself on an icon click. A click with the panel open closes it, so start closed.
  await s.call('closePanel'); await sleep(800);
  await s.call('behavior', true);
  await s.br.goto(second, `${s.sites.b}/one`); await front(second);
  const clicks = (await s.call('log')).length;
  const auto = (r.openPanelOnActionClick = { panelsBefore: await s.call('panel') });
  await clickAction(ui); await sleep(1500);
  Object.assign(auto, { panelsAfter: await s.call('panel'), shot: await shot(second), onClickedFired: (await s.call('log')).length > clicks });
  await clickAction(ui); await sleep(1200);
  auto.secondClick = { panels: await s.call('panel'), shot: await shot(second) };
  // Optional permission for one site, through the real prompt
  const third = await s.br.open(`${s.sites.b}/one`);
  await front(s.control);
  r.sitePermission = { ...(await ask([`${s.sites.b.replace(/:\d+$/, '')}/*`])), shot: await shot(third) };
  const seen = async () => {
    await s.call('clear'); await s.br.goto(third, `${s.sites.b}/missing`); await sleep(500);
    return (await s.call('net')).filter((n) => n.url.includes('b.test')).map((n) => `${n.status} ${new URL(n.url).pathname}`);
  };
  r.sitePermission.webRequest = await seen();
  await s.call('relisten');
  r.sitePermission.webRequestAfterListeningAgain = await seen();
  // All http and https addresses, then <all_urls>
  await front(s.control);
  r.allHttpAndHttps = { ...(await ask(['http://*/*', 'https://*/*'])), shot: await shot(third) };
  await front(s.control);
  r.allUrls = { ...(await ask(['<all_urls>'])), shot: await shot(third) };
  await s.br.goto(third, `${s.sites.a}/two`); r.allUrls.otherOrigin = await shot(third);
  r.finalPermissions = (await s.call('permissions')).origins;
  await s.done();
  // Test builds that list the hosts in the manifest: no prompt at all
  for (const hosts of [['http://a.test/*'], ['<all_urls>']]) {
    const t = await setup(browser, { patch: { host_permissions: hosts } });
    const p = await t.br.open(`${t.sites.a}/one`);
    await t.br.send('Target.activateTarget', { targetId: p.targetId }); await sleep(700);
    r[`testBuild ${hosts}`] = short(await t.call('shot'));
    await t.done();
  }
});
