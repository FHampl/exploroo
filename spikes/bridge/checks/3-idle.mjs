// Q4 long wait: IDLE seconds with no debugger on the worker and no extension page open. MODE says what the connection does meanwhile:
// none (silent open port) | hubBeat (hub sends every 20 s) | workerBeat (worker pings every 20 s) | offscreenPort (the hidden document owns the port).
// The second extension is the control: same code, no native port.
import { loadavg } from 'node:os';
import { buildExt } from '../ext/build.mjs';
import { readLog, sleep } from '../lib/env.mjs';
import { main, setup } from '../lib/setup.mjs';
const IDLE = Number(process.env.IDLE ?? 100);
const MODE = process.env.MODE ?? 'none';
main(async (browser, r) => {
  const s = await setup(browser);
  const other = await s.br.load(buildExt(`idle-control-${browser}`, { key: 'other' }));
  const site = await s.br.open(`${s.sites.a}/one`);
  const hub = MODE === 'offscreenPort' ? await s.call('offscreenPort') : await s.call('connect');
  if (MODE.endsWith('Beat')) await s.call(MODE);
  const before = await s.call('whoami');
  await s.br.send('Target.closeTarget', { targetId: s.control.targetId });
  const start = Date.now();
  const seconds = () => Math.round((Date.now() - start) / 1000);
  const diedAfterS = { worker: null, controlWithoutPort: null };
  // The browser's own counters say why it stopped a worker.
  const reasons = async () => (await s.br.send('Browser.getHistograms', { query: 'ServiceWorker' })).histograms
    .filter((h) => /Stop|Ping|Terminat|Timeout|Lifetime/i.test(h.name)).map((h) => `${h.name}: ${h.buckets.map((b) => `${b.low}x${b.count}`)}`);
  let stopReasons = null;
  while (seconds() < IDLE) {
    await sleep(2000);
    const running = (await s.br.targets()).filter((t) => t.type === 'service_worker').map((t) => t.url).join();
    if (!running.includes(s.id)) {
      if (diedAfterS.worker === null) stopReasons = await reasons();
      diedAfterS.worker ??= seconds();
    }
    if (!running.includes(other)) diedAfterS.controlWithoutPort ??= seconds();
  }
  const hubPids = () => { const l = readLog(s.hubLog); return l.filter((e) => e.event === 'start' && !l.some((x) => x.pid === e.pid && x.event === 'exit')).map((e) => e.pid); };
  const after = async () => {
    const page = await s.br.open(`chrome-extension://${s.id}/page.html`);
    const who = await page.eval('call("whoami")');
    await s.br.send('Target.closeTarget', { targetId: page.targetId });
    return { sameWorker: who.bootId === before.bootId, sameHubAlive: hubPids().includes(hub.pid) };
  };
  Object.assign(r, { mode: MODE, idleS: IDLE, workerAgeAtStartS: Math.round(before.ageMs / 1000), diedAfterS, stopReasons, load: loadavg().map(Math.round), afterIdle: await after() });
  await site.send('Page.reload'); await sleep(500);
  r.afterReload = await after();
  await s.br.goto(site, `${s.sites.b}/one`);
  r.afterOtherSite = await after();
  await s.done();
});
