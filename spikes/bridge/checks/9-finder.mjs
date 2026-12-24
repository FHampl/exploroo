// Q2: Chrome for Testing started by launchd (`open -n`), the way the Finder does it, with --load-extension. Chromium only.
import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { buildExt, IDS } from '../ext/build.mjs';
import { installHost } from '../hub/install.mjs';
import { BROWSERS, newProfile, readLog, until } from '../lib/env.mjs';
const profile = newProfile('finder');
const log = installHost(profile, [IDS.main]);
const app = BROWSERS.chromium.replace(/\/Contents\/.*/, '');
const dir = buildExt('finder', { patch: { background: { service_worker: 'autoconnect.js' } } });
execFileSync('open', ['-n', '-g', '-a', app, '--args', `--user-data-dir=${profile}`, `--load-extension=${dir}`, '--no-first-run', '--use-mock-keychain', 'about:blank'], { env: { HOME: process.env.HOME } }); // `open` hands its own environment over, so give it none
const start = await until(() => readLog(log).find((l) => l.event === 'start'), 40000, 'hub start');
console.log(JSON.stringify({ hubStarted: true, path: start.path, browserParentIsLaunchd: execFileSync('ps', ['-o', 'ppid=', '-p', String(start.ppid)]).toString().trim() === '1' }));
process.kill(start.ppid, 'SIGTERM');
await until(() => { try { process.kill(start.ppid, 0); return false; } catch { return true; } }, 15000, 'browser to close');
rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
