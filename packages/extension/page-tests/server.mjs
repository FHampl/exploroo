/** Serves the fixture pages. One server, three hosts: localhost and 127.0.0.1 are covered, blocked.localhost is not. */
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";

const PORT = Number(process.argv[2]);
const root = new URL("./fixtures/", import.meta.url);
const STRICT =
  "default-src 'none'; script-src 'nonce-spike'; style-src 'nonce-spike'; img-src 'self'; require-trusted-types-for 'script'; trusted-types 'none'";

const server = createServer(async (request, response) => {
  const name = new URL(request.url, "http://x").pathname.slice(1);
  if (!/^[a-z]+\.(html|js)$/.test(name)) return response.writeHead(name ? 404 : 200).end();
  const headers = {
    "content-type": name.endsWith(".js") ? "text/javascript" : "text/html; charset=utf-8",
    ...(name === "hostile.html" ? { "content-security-policy": STRICT } : {}),
  };
  const body = await readFile(new URL(name, root)).catch(() => undefined);
  return body ? response.writeHead(200, headers).end(body) : response.writeHead(404).end();
});
server.listen(PORT);
