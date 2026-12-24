/** Proves that the network opens only for chosen hosts, and that the local line lets in one guest for one token. */
import { mkdtemp, readdir, realpath, rm, stat } from "node:fs/promises";
import { createServer, type RequestListener, type Server } from "node:http";
import { type AddressInfo, connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import {
  awaitSignIn,
  checkedAddress,
  createOutbound,
  joinLocalSocket,
  type LocalSocket,
  openLocalSocket,
} from "./index.js";

const posix = process.platform !== "win32";
const servers: Server[] = [];
const sockets: LocalSocket[] = [];
let folder: string;
beforeEach(async () => {
  folder = await realpath(await mkdtemp(join(tmpdir(), "ex-net-")));
});
afterEach(async () => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    server.close();
  }
  await Promise.all(sockets.splice(0).map((socket) => socket.close()));
  await rm(folder, { recursive: true, force: true });
});

async function serve(listener: RequestListener): Promise<string> {
  const server = createServer(listener);
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return `127.0.0.1:${(server.address() as AddressInfo).port}`;
}

test("[SEC-3.a] a host that is not in the settings gets nothing, another port included", async () => {
  let hits = 0;
  const host = await serve((_, response) => response.end(String(++hits)));
  const send = createOutbound(() => ["127.0.0.1:1", "example.com"]);
  await expect(send(`http://${host}/`)).rejects.toThrow("not one of your chosen services");
  await expect(send("http://example.com/")).rejects.toThrow("no secure address");
  await expect(send("file:///etc/passwd")).rejects.toThrow("chosen services");
  expect(hits).toBe(0);
});

test("[SEC-3.a] a redirect to another host is refused and that host sees nothing", async () => {
  let reached = 0;
  const other = await serve((_, response) => response.end(String(++reached)));
  const host = await serve((_, response) => response.writeHead(302, { location: `http://${other}/` }).end());
  await expect(createOutbound(() => [host])(`http://${host}/`)).rejects.toThrow("chosen services");
  expect(reached).toBe(0);
});

test("a redirect between two allowed hosts leaves the key behind, and a write is never sent twice", async () => {
  const seen: unknown[] = [];
  const other = await serve((request, response) => {
    seen.push(request.headers["x-api-key"], request.headers.authorization);
    response.end("there");
  });
  const host = await serve((_, response) => response.writeHead(307, { location: `http://${other}/` }).end());
  const send = createOutbound(() => [host, other]);
  const headers = { "x-api-key": "k", authorization: "k" };
  expect(await (await send(`http://${host}/`, { headers })).text()).toBe("there");
  expect(seen).toEqual([undefined, undefined]);
  await expect(send(`http://${host}/`, { method: "POST", body: "x" })).rejects.toThrow("twice");
  expect(seen).toHaveLength(2);
});

test("a body arrives whole, with its length, and a stopped request stops", async () => {
  const host = await serve(async (request, response) => {
    const body = (await request.toArray()).join("");
    response.end(JSON.stringify([request.headers["content-length"], body]));
  });
  const send = createOutbound(() => [host]);
  const response = await send(`http://${host}/a`, { method: "POST", body: "hello" });
  expect(await response.json()).toEqual(["5", "hello"]);
  expect(response.url).toBe(`http://${host}/a`);
  await expect(send(`http://${host}/`, { signal: AbortSignal.abort() })).rejects.toThrow("abort");
});

test("an answer that is late, silent or too large is given up", async () => {
  const host = await serve((request, response) => {
    if (request.url === "/late") return;
    response.write("x".repeat(600));
    if (request.url === "/large") response.end("x".repeat(600));
  });
  const send = createOutbound(() => [host], { answerWithinMs: 150, silentForMs: 150, maxBytes: 1000 });
  await expect(send(`http://${host}/late`)).rejects.toThrow("in time");
  await expect(send(`http://${host}/silent`).then((answer) => answer.text())).rejects.toThrow("in time");
  await expect(send(`http://${host}/large`).then((answer) => answer.text())).rejects.toThrow("more than");
});

test("the sign-in port takes only its own answer and closes after it", async () => {
  const back = await awaitSignIn();
  expect((await fetch(new URL("/", back.redirectUrl))).status).toBe(404);
  expect((await fetch(`${back.redirectUrl}?code=stolen&state=wrong`)).status).toBe(404);
  await fetch(`${back.redirectUrl}?code=right&state=${back.state}`);
  expect(await back.code).toBe("right");
  await expect(fetch(back.redirectUrl)).rejects.toThrow();
});

test("only a web address is opened in the browser", () => {
  expect(checkedAddress("https://login.example/a?b=c&d")).toBe("https://login.example/a?b=c&d");
  for (const address of ["file:///etc/passwd", "http://login.example/", "ms-settings:x"]) {
    expect(() => checkedAddress(address)).toThrow("secure web address");
  }
});

async function open(): Promise<LocalSocket> {
  const socket = await openLocalSocket(folder);
  sockets.push(socket);
  return socket;
}

test("[SEC-8.b] a token lets in one connection, once, and messages go both ways", async () => {
  const socket = await open();
  const { address, token } = socket.invite((line) =>
    line.onMessage((message) => void line.send({ got: message })),
  );
  const line = await joinLocalSocket(address, token);
  const answers: unknown[] = [];
  const both = new Promise<void>((resolve) => {
    line.onMessage((message) => {
      if (answers.push(message) === 2) resolve();
    });
  });
  await line.send({ text: "a\nb" });
  await line.send({ large: "x".repeat(2_000_000) });
  await both;
  expect(answers[0]).toEqual({ got: { text: "a\nb" } });
  await expect(joinLocalSocket(address, token)).rejects.toThrow("refused");
});

test("[SEC-8.b] a wrong, withdrawn or missing token is refused", async () => {
  const socket = await open();
  let guests = 0;
  const invited = socket.invite(() => guests++);
  await expect(joinLocalSocket(socket.address, "wrong")).rejects.toThrow("refused");
  invited.cancel();
  await expect(joinLocalSocket(socket.address, invited.token)).rejects.toThrow("refused");
  const raw = connect(socket.address);
  raw.on("error", () => {});
  raw.write("x".repeat(5000));
  await new Promise((resolve) => raw.once("close", resolve));
  expect(guests).toBe(0);
});

test.runIf(posix)(
  "[SEC-8.b] the socket is private to you, gone when closed, and works in a deep folder",
  async () => {
    const socket = await open();
    expect((await stat(socket.address)).mode & 0o777).toBe(0o600);
    expect((await stat(folder)).mode & 0o777).toBe(0o700);
    await socket.close();
    expect(await readdir(folder)).toEqual([]);
    const deep = await openLocalSocket(join(folder, "d".repeat(120)));
    sockets.push(deep);
    const { address, token } = deep.invite(() => {});
    (await joinLocalSocket(address, token)).close();
  },
);
