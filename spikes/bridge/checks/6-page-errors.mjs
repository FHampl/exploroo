// Q7, Q8: what each listener sees, registration for allowed sites only, injection into a page that is already open.
import { sleep } from '../lib/env.mjs';
import { main, setup } from '../lib/setup.mjs';
const table = (rows) => [...new Set(rows)].sort();
main(async (browser, r) => {
  // a.test is allowed through the manifest here. The run-time prompt is proved in 4-screenshots.mjs.
  const s = await setup(browser, { patch: { host_permissions: ['http://a.test/*'], optional_host_permissions: ['http://*/*', 'https://*/*'] } });
  const already = await s.br.open(`${s.sites.a}/one`);
  const foreign = await s.br.open(`${s.sites.b}/one`);
  r.registered = await s.call('watch', ['http://a.test/*']);
  await sleep(300);
  r.openPageBeforeInjection = (await s.call('seen')).length;
  r.injectedTabs = await s.call('injectOpenTabs', ['http://a.test/*']);
  await already.eval('console.error("after late injection"); setTimeout(() => { throw new Error("late boom"); }); 0'); await sleep(500);
  r.openPageAfterInjection = table((await s.call('seen')).filter((x) => x.kind !== 'timing').map((x) => `${x.via} ${x.kind}: ${x.text}`));
  await s.call('clear');
  await foreign.send('Page.reload'); await s.br.goto(foreign, `${s.sites.b}/errors`); await sleep(1500);
  r.siteThatIsNotAllowed = { layer: (await s.call('seen')).length, webRequest: (await s.call('net')).length };
  r.injectIntoNotAllowed = await s.control.eval(`chrome.tabs.query({}).then((t) => chrome.scripting.executeScript({ target: { tabId: t.find((x) => x.url.includes('b.test')).id }, files: ['layer.js'] })).then(() => 'worked', (e) => e.message)`);
  for (const path of ['errors', 'csp']) {
    await s.call('clear');
    await s.br.goto(already, `${s.sites.a}/${path}`); await sleep(2500);
    const seen = await s.call('seen');
    const clean = (u) => u.replaceAll(`:${s.sites.port}`, '');
    r[path] = {
      mainWorld: table(seen.filter((x) => x.via === 'main').map((x) => clean(`${x.kind}: ${x.text}`))),
      isolatedWorld: table(seen.filter((x) => x.via === 'isolated' && x.kind !== 'timing').map((x) => clean(`${x.kind}: ${x.text}`))),
      resourceTiming: table(seen.filter((x) => x.kind === 'timing').map((x) => clean(`${x.status} ${x.type} ${x.text}`))),
      webRequest: table((await s.call('net')).map((x) => clean(`${x.kind} ${x.status ?? x.error} ${x.type} ${x.url}`))),
    };
  }
  await s.done();
});
