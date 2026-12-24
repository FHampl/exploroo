// Q4 extra: the browser starts a relay, the hub is detached. Does the session outlive the worker, and does the hub still go away?
import { execFileSync } from 'node:child_process';
import { readLog, sleep, until } from '../lib/env.mjs';
import { main, setup } from '../lib/setup.mjs';
const alive = (pid) => { try { return !execFileSync('ps', ['-o', 'stat=', '-p', String(pid)]).toString().startsWith('Z'); } catch { return false; } };
main(async (browser, r) => {
  const s = await setup(browser, { launcher: 'relay' });
  const first = await s.call('connect');
  await s.control.send('ServiceWorker.enable'); await s.control.send('ServiceWorker.stopAllWorkers'); await sleep(1500);
  r.afterWorkerStop = { hubAlive: alive(first.pid) };
  const again = await s.call('connect');
  r.afterReconnect = { sameHub: again.pid === first.pid, sessionKept: again.remarks === first.remarks + 1 };
  s.br.child.kill('SIGKILL');
  await sleep(1500);
  r.browserKilled = { hubAliveInGrace: alive(again.pid) };
  await until(() => !alive(again.pid), 15000, 'hub to leave');
  r.hubGoneAfterGrace = readLog(s.hubLog).map((l) => l.event);
  s.sites.close();
});
