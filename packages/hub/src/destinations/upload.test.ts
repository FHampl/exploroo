/** One picture goes to one address, as it is, and nothing of that address is told. */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import type { PictureFile } from "@exploroo/core";
import { afterEach, expect, test } from "vitest";
import { sendPicture } from "./index.js";

const servers: Server[] = [];
afterEach(() => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    server.close();
  }
});

async function storage(answer: (request: IncomingMessage, body: Buffer, response: ServerResponse) => void) {
  const server = createServer(async (request, response) => {
    const parts: Buffer[] = [];
    for await (const part of request) parts.push(part as Buffer);
    answer(request, Buffer.concat(parts), response);
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/file?sign=secret`;
}

const BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1, 2, 255]);
const PICTURE: PictureFile = { format: "image/png", data: BYTES.toString("base64") };
const send = (address: string) =>
  sendPicture({ address, headers: { "Content-Type": "image/png" } }, PICTURE, AbortSignal.timeout(5000));

test("[SPD-3.f] the bytes arrive as they are, with their size and type", async () => {
  const seen: unknown[] = [];
  const address = await storage(({ method, headers }, body, response) => {
    seen.push(method, headers["content-type"], headers["content-length"], body.equals(BYTES));
    response.end();
  });
  expect(await send(address)).toEqual({ ok: true, value: undefined });
  expect(seen).toEqual(["PUT", "image/png", "8", true]);
});

test("[SEC-3.c] a refusal, a redirect and a silent storage are told without the address, and nothing goes elsewhere", async () => {
  let strayed = 0;
  const elsewhere = await storage((_request, _body, response) => {
    strayed += 1;
    response.end();
  });
  const refusing = await storage((_request, _body, response) => void response.writeHead(403).end("secret"));
  const moving = await storage(
    (_request, _body, response) => void response.writeHead(307, { location: elsewhere }).end(),
  );
  for (const address of [refusing, moving, "http://127.0.0.1:1/file?sign=secret"]) {
    const told = await send(address);
    expect(told).toMatchObject({ ok: false });
    expect(JSON.stringify(told)).not.toMatch(/secret|127\.0\.0\.1/);
  }
  expect(strayed).toBe(0);
});
