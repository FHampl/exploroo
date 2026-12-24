// Starts a browser over --remote-debugging-pipe with a throwaway profile and a tiny CDP client.
// Nothing is auto-attached: an attached debugger keeps a service worker alive and would fake the idle test.
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { BROWSERS, newProfile, until, sleep } from './env.mjs';

const COMMON = ['--remote-debugging-pipe', '--enable-unsafe-extension-debugging', '--no-first-run', '--no-default-browser-check',
  '--use-mock-keychain', '--disable-sync', '--window-size=900,700',
  '--host-resolver-rules=MAP a.test 127.0.0.1,MAP b.test 127.0.0.1', '--disable-features=Translate,msEdgeSidebarV2'];
// What launchd gives an app started from the Finder.
export const FINDER_ENV = { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', HOME: process.env.HOME, USER: process.env.USER, TMPDIR: process.env.TMPDIR };

export async function launch(browser, { profile = newProfile(browser), args = [], env = FINDER_ENV, url = 'about:blank' } = {}) {
  const child = spawn(BROWSERS[browser], [...COMMON, `--user-data-dir=${profile}`, `--window-position=${browser === 'edge' ? '560,160' : '20,40'}`, ...args, url],
    { env, stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (d) => { stderr += d; });
  const pending = new Map();
  const listeners = new Set();
  let id = 0;
  let buffer = Buffer.alloc(0);
  child.stdio[4].on('data', (data) => {
    buffer = Buffer.concat([buffer, data]);
    for (let end = buffer.indexOf(0); end >= 0; end = buffer.indexOf(0)) {
      const message = JSON.parse(buffer.subarray(0, end));
      buffer = buffer.subarray(end + 1);
      const waiter = pending.get(message.id);
      if (!waiter) { for (const l of listeners) l(message); continue; }
      pending.delete(message.id);
      message.error ? waiter.reject(new Error(`${waiter.method}: ${message.error.message}`)) : waiter.resolve(message.result);
    }
  });
  child.stdio[3].on('error', () => {});
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    pending.set(++id, { resolve, reject, method });
    setTimeout((n) => pending.delete(n) && reject(new Error(`${method}: no answer in 60 s`)), 60000, id).unref();
    child.stdio[3].write(`${JSON.stringify({ id, method, params, sessionId })}\0`);
  });
  process.on('exit', () => child.kill('SIGKILL'));
  const exited = new Promise((r) => child.on('exit', r));
  const targets = async () => (await send('Target.getTargets', { filter: [{}] })).targetInfos;
  const attach = async (targetId) => {
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const s = (method, params) => send(method, params, sessionId);
    return {
      targetId, sessionId, send: s,
      detach: () => send('Target.detachFromTarget', { sessionId }),
      eval: async (expression, userGesture = false) => {
        const r = await s('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture });
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
        return r.result.value;
      },
    };
  };
  const open = async (pageUrl) => {
    const { targetId } = await send('Target.createTarget', { url: pageUrl });
    const p = await attach(targetId);
    await until(() => p.eval('document.readyState==="complete" && location.href!=="about:blank"').catch(() => false), 60000, pageUrl);
    return p;
  };
  const goto = async (p, pageUrl) => {
    await p.send('Page.navigate', { url: pageUrl });
    await until(() => p.eval(`document.readyState==="complete" && location.href===${JSON.stringify(pageUrl)}`).catch(() => false), 60000, pageUrl);
  };
  const close = async () => {
    send('Browser.close').catch(() => {});
    await Promise.race([exited, sleep(6000).then(() => child.kill('SIGKILL'))]);
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  };
  await send('Browser.getVersion');
  return { browser, child, profile, send, targets, attach, open, goto, close, exited, stderr: () => stderr,
    on: (l) => { listeners.add(l); return () => listeners.delete(l); },
    load: async (path) => (await send('Extensions.loadUnpacked', { path })).id };
}
