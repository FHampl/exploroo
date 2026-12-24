// Q1-3, Q9: where the host is found, minimal environment, pinned ID, refusal, message sizes.
import { buildExt, IDS } from '../ext/build.mjs';
import { installHost } from '../hub/install.mjs';
import { readLog, sleep } from '../lib/env.mjs';
import { main, setup } from '../lib/setup.mjs';
const MB = 1024 * 1024;
main(async (browser, r) => {
  const s = await setup(browser);
  r.version = (await s.br.send('Browser.getVersion')).product;
  r.idIsPinned = s.id === IDS.main;
  r.connect = await s.call('connect');
  const start = readLog(s.hubLog).find((l) => l.event === 'start');
  r.hub = { argv: start.argv, path: start.path, cwdIsLauncherFolder: start.cwd === s.profile, startedByBrowser: start.ppid === s.br.child.pid };
  // Sizes
  for (const mb of [5, 60]) r[`to hub ${mb} MB`] = await s.call('blob', mb * MB);
  const wrap = JSON.stringify({ kind: 'big', data: '' }).length;
  r['to extension exactly 1 MB'] = await s.call('ask', { kind: 'send-big', size: MB - wrap }).then((v) => v.data?.length ?? v);
  r['to extension 1 MB + 1 byte'] = await s.call('ask', { kind: 'send-big', size: MB - wrap + 1 }).then((v) => v.data?.length ?? v);
  await sleep(300);
  r.afterTooBig = { worker: await s.call('whoami'), hub: readLog(s.hubLog).slice(-2).map((l) => l.event), reconnect: await s.call('connect') };
  r['to hub over 64 MiB'] = await s.call('blob', 65 * MB);
  // A second extension with another ID
  const other = await s.br.load(buildExt(`other-${browser}`, { key: 'other' }));
  const page = await s.br.open(`chrome-extension://${other}/page.html`);
  const before = readLog(s.hubLog).length;
  r.otherExtension = { idDiffers: other !== IDS.main, answer: await page.eval('call("connect").catch(e => e.message)'), hubStarted: readLog(s.hubLog).length !== before };
  // `env node` launcher under the same minimal PATH
  await s.call('disconnect');
  installHost(s.profile, [IDS.main], { launcher: 'env' });
  r.envNodeLauncher = await s.call('connect');
  // Which folders does a custom profile read? A host that exists only in the real default folder tells us, without writing there.
  const probe = (name) => s.control.eval(`new Promise(r => { const p = chrome.runtime.connectNative(${JSON.stringify(name)}); p.onDisconnect.addListener(() => r(chrome.runtime.lastError?.message)); setTimeout(() => r('no answer'), 1500); })`);
  r.unknownHost = await probe('dev.exploroo.absent');
  for (const name of (process.env.PROBE_HOSTS ?? '').split(',').filter(Boolean)) r[`probe ${name}`] = await probe(name);
  await s.done();
});
