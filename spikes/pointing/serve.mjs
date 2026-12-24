import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const root = new URL('./fixtures/', import.meta.url);
export const PORT = 4810;
const STRICT = "default-src 'none'; script-src 'nonce-spike'; style-src 'nonce-spike'; img-src 'self'; require-trusted-types-for 'script'; trusted-types 'none'";

/** One server, three hosts: localhost (allowed), 127.0.0.1 (allowed, cross-origin), blocked.localhost (not allowed). */
export async function serve() {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const name = url.pathname.slice(1).split('/')[0];
    try {
      const body = await readFile(new URL(name.includes('.') ? name : `${name}.html`, root));
      const type = name.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8';
      res.writeHead(200, { 'content-type': type, ...(name === 'hostile' ? { 'content-security-policy': STRICT } : {}) });
      res.end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((ok, fail) => server.once('error', fail).listen(PORT, ok));
  return { close: () => (server.closeAllConnections(), server.close()), base: `http://localhost:${PORT}` };
}
if (process.argv[1] === new URL(import.meta.url).pathname) console.log(await serve());
