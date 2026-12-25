/** Serves the order desk, the app that the tests test: two sites, planted faults, nothing outside its folder. */
import { readFile } from "node:fs/promises";
import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { extname } from "node:path";
import { fileURLToPath } from "node:url";

const FOLDER = new URL("../../fixtures/demo-app/", import.meta.url);
const NAME = /^[a-z-]+\.(html|css|js)$/;
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css",
  ".js": "text/javascript",
};

export interface DemoOptions {
  /** 0 takes any free port. */
  port?: number;
  /** The names of the two sites. Without them both answer on this computer's own address. */
  hosts?: { shop: string; billing: string };
  /** How long the report takes. Fault "slow-report". */
  slowMs?: number;
  /** More pages, by file name. They win over the order desk's own. */
  pages?: Record<string, string>;
}

export interface DemoApp {
  shop: string;
  billing: string;
  /** Every path that was asked for, with its method and without the query. */
  readonly asked: string[];
  close(): Promise<void>;
}

const send = (response: ServerResponse, status: number, type: string, body: string) =>
  void response.writeHead(status, { "content-type": type }).end(body);

export async function startDemoApp(options: DemoOptions = {}): Promise<DemoApp> {
  const {
    port = 0,
    hosts = { shop: "localhost", billing: "127.0.0.1" },
    slowMs = 1200,
    pages = {},
  } = options;
  const asked: string[] = [];
  let taken = port;
  const answer = async (path: string, response: ServerResponse): Promise<void> => {
    if (path === "api/delivery-slots") return send(response, 500, "text/plain", "No route to the depot");
    if (path === "api/report") {
      setTimeout(() => send(response, 200, "application/json", "{}"), slowMs);
      return;
    }
    const type = TYPES[extname(path)] ?? "text/plain";
    const known = NAME.test(path) && readFile(new URL(path, FOLDER), "utf8").catch(() => undefined);
    const body = pages[path] ?? ((await known) || undefined);
    if (body === undefined) return send(response, 404, "text/plain", "Not found");
    const marked = `<html lang="en" data-billing="${hosts.billing}:${taken}">`;
    send(response, 200, type, body.replace('<html lang="en">', marked));
  };
  const server = createServer((request, response) => {
    const path = new URL(request.url ?? "/", "http://desk").pathname.slice(1) || "orders.html";
    asked.push(`${request.method} /${path}`);
    void answer(path, response);
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  taken = (server.address() as AddressInfo).port;
  return {
    shop: `http://${hosts.shop}:${taken}`,
    billing: `http://${hosts.billing}:${taken}`,
    asked,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { shop } = await startDemoApp({ port: 4800 });
  process.stdout.write(`The order desk is at ${shop}/orders.html\n`);
}
