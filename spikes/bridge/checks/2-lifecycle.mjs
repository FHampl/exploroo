// Q4 without the long wait: worker stopped, hub crash, stubborn hub, detached hub, browser killed.
import { execFileSync } from 'node:child_process';
import { readLog, sleep, until } from '../lib/env.mjs';
import { main, setup } from '../lib/setup.mjs';
// `kill(pid, 0)` also succeeds for a zombie the browser has not reaped yet, so read the process state.
const alive = (pid) => { try { return !execFileSync('ps', ['-o', 'stat=', '-p', String(pid)]).toString().startsWith('Z'); } catch { return false; } };
main(async (browser, r) => {
  const s = await setup(browser);
  const stopWorker = async () => { await s.control.send('ServiceWorker.enable'); await s.control.send('ServiceWorker.stopAllWorkers'); await sleep(800); };
  const first = await s.call('connect');
  const boot = (await s.call('whoami')).bootId;
  await stopWorker();
  r.workerStopped = { hubAlive: alive(first.pid), hub: readLog(s.hubLog).slice(-2).map((l) => l.event) };
  const again = await s.call('connect');
  r.reconnectAfterWorkerStop = { newWorker: (await s.call('whoami')).bootId !== boot, newHub: again.pid !== first.pid, answer: again };
  r.hubCrash = { inFlight: await s.call('ask', { kind: 'crash' }), worker: await s.call('whoami') };
  const t = Date.now();
  const third = await s.call('connect');
  r.reconnectAfterCrash = { answer: third, ms: Date.now() - t };
  await s.call('ask', { kind: 'stubborn' });
  await stopWorker();
  await until(() => !alive(third.pid), 45000, 'stubborn hub to be killed').catch(() => {});
  const log = readLog(s.hubLog).filter((l) => l.pid === third.pid);
  const eof = log.find((l) => l.event === 'stdin-end');
  r.hubThatIgnoresEof = { stillAlive: alive(third.pid), lastEvent: log.at(-1).event, livedMsAfterEof: eof && log.at(-1).t - eof.t };
  if (alive(third.pid)) process.kill(third.pid, 'SIGKILL');
  const fourth = await s.call('connect');
  s.br.child.kill('SIGKILL');
  await sleep(1500);
  r.browserKilled = { hubAlive: alive(fourth.pid), hub: readLog(s.hubLog).slice(-2).map((l) => l.event) };
  s.sites.close();
});
