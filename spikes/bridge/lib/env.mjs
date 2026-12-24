// Browser paths, throwaway profile, test sites. Everything is written under spikes/bridge/out.
import { mkdirSync, mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const OUT = join(ROOT, 'out');
export const BROWSERS = {
  chromium: `${homedir()}/Library/Caches/ms-playwright/chromium-1260/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing`,
  edge: '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
};
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const newProfile = (name) => {
  mkdirSync(OUT, { recursive: true });
  return mkdtempSync(join(OUT, `profile-${name}-`));
};
export async function until(fn, ms = 8000, what = 'condition') {
  const end = Date.now() + ms;
  for (;;) {
    const value = await fn();
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await sleep(150);
  }
}
export const readLog = (file) =>
  existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];

const page = (n) => `<!doctype html><title>${n}</title><body style="background:#dde;font:40px sans-serif">
<h1>${n}</h1><a id=link href="/two">two</a><script>/* inline */</script></body>`;
// a.test and b.test are mapped to this server with --host-resolver-rules.
export async function startSites() {
  const server = createServer((req, res) => {
    const path = req.url.split('?')[0];
    if (path === '/missing') return res.writeHead(404).end('nope');
    if (path === '/boom') return res.writeHead(500).end('boom');
    if (path === '/reset') return req.socket.destroy();
    res.setHeader('content-type', 'text/html');
    if (path === '/csp') res.setHeader('content-security-policy', "script-src 'nonce-x'; default-src 'self'");
    res.end(path === '/errors' || path === '/csp' ? readFileSync(join(ROOT, 'lib/errors.html')) : page(req.headers.host + path));
  }).listen(0, '127.0.0.1');
  await new Promise((r) => server.on('listening', r));
  const { port } = server.address();
  return { a: `http://a.test:${port}`, b: `http://b.test:${port}`, port, close: () => { server.closeAllConnections(); server.close(); } };
}
