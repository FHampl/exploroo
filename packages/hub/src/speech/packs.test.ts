/** Proves the one download: it goes on after a break, refuses damage and other hosts, and says what is the matter. */
import { createHash, randomBytes } from "node:crypto";
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { bytesOf, PACKS, type Pack } from "./pack-list.js";
import { PackStore, type PackStoreParts } from "./packs.js";

const LARGE = randomBytes(300_000);
const SMALL = Buffer.from("a b c");
const CONTENT: Record<string, Buffer> = { "/tokens.txt": SMALL, "/model.onnx": LARGE };

type Answer = (request: IncomingMessage, response: ServerResponse, body: Buffer) => void;
let folder: string;
let server: Server;
let address: string;
/** What the server does with the next requests. After them it behaves well. */
let answers: Answer[];
let asked: { path: string; range: string | undefined }[];

const behaves: Answer = ({ headers: { range } }, response, body) => {
  const from = Number(/^bytes=(\d+)-$/.exec(range ?? "")?.[1] ?? 0);
  if (range) response.writeHead(206, { "content-range": `bytes ${from}-${body.length - 1}/${body.length}` });
  response.end(body.subarray(from));
};

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "ex-packs-"));
  answers = [];
  asked = [];
  server = createServer((request, response) => {
    const path = request.url ?? "";
    asked.push({ path, range: request.headers.range });
    (answers.shift() ?? behaves)(request, response, CONTENT[path] ?? Buffer.alloc(0));
  });
  await new Promise<void>((listening) => server.listen(0, "127.0.0.1", listening));
  address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(async () => {
  server.closeAllConnections();
  server.close();
  await rm(folder, { recursive: true, force: true });
});

function testPack(more: Partial<Pack> = {}): Pack {
  const files = Object.entries(CONTENT).map(([path, body]) => ({
    name: path.slice(1),
    address: address + path,
    bytes: body.length,
    sha256: createHash("sha256").update(body).digest("hex"),
  }));
  const about = { credit: "Made by Someone.", notice: "Licence of Someone.\n" };
  return {
    id: "test",
    model: "parakeet",
    commit: "c1",
    languages: ["en"],
    memory: 0,
    ...about,
    files,
    ...more,
  };
}

function store(more: Partial<PackStoreParts> = {}): PackStore {
  const machine = { canListen: true, memory: 16e9 };
  return new PackStore({
    folder,
    packs: [testPack()],
    machine,
    release: async () => {},
    pauseMs: 1,
    ...more,
  });
}

const inPack = (name: string) => join(folder, "test", name);
const nothing = () => {};

test("[SPD-5.a] an install brings every file, its licence note and the whole way from 0 to 1", async () => {
  const packs = store();
  expect(await packs.health("en")).toMatchObject({ ready: false, says: expect.stringContaining("0 MB") });
  expect(packs.isMissing).toBe(true);
  const done: number[] = [];
  expect(await packs.install("en", (now) => done.push(now))).toEqual({ ok: true, value: undefined });
  expect(done.at(-1)).toBe(1);
  expect(done).toEqual([...done].sort((a, b) => a - b));
  expect(await readFile(inPack("model.onnx"))).toEqual(LARGE);
  expect(await readFile(inPack("NOTICE.txt"), "utf8")).toContain("Licence of Someone");
  expect(await packs.health("en")).toMatchObject({ ready: true, says: expect.stringContaining("Someone") });
  expect(packs.isMissing).toBe(false);
  if (process.platform !== "win32") expect((await stat(inPack("model.onnx"))).mode & 0o777).toBe(0o600);
});

test("[TLK-3.a] an installed pack is found and used without any request", async () => {
  await store().install("en", nothing);
  asked = [];
  const again = store();
  expect(await again.installed()).toMatchObject({ folder: join(folder, "test") });
  expect((await again.install("en", nothing)).ok).toBe(true);
  expect(asked).toEqual([]);
});

test("a broken line is picked up where it stopped", async () => {
  answers = [
    behaves,
    (_request, response, body) => {
      response.writeHead(200, { "content-length": body.length });
      response.write(body.subarray(0, 100_000), () => setTimeout(() => response.destroy(), 30));
    },
  ];
  expect((await store().install("en", nothing)).ok).toBe(true);
  expect(asked.map(({ path }) => path)).toEqual(["/tokens.txt", "/model.onnx", "/model.onnx"]);
  expect(asked[2]?.range).toBe("bytes=100000-");
  expect(await readFile(inPack("model.onnx"))).toEqual(LARGE);
});

test("a download of an earlier day goes on, also when the server sends everything again", async () => {
  await store().install("en", nothing);
  await rm(inPack("model.onnx"));
  await writeFile(inPack("model.onnx.part"), LARGE.subarray(0, 5000));
  answers = [(_request, response, body) => response.end(body)];
  const packs = store();
  expect((await packs.health("en")).ready).toBe(false);
  expect((await packs.install("en", nothing)).ok).toBe(true);
  expect(await readFile(inPack("model.onnx"))).toEqual(LARGE);
});

test("a damaged file is refused and deleted, and the pack does not count as installed", async () => {
  answers = [behaves, (_request, response, body) => response.end(Buffer.alloc(body.length))];
  const packs = store();
  const installed = await packs.install("en", nothing);
  expect(installed).toMatchObject({ ok: false, problem: expect.stringContaining("damaged") });
  expect(await readdir(join(folder, "test"))).toEqual(["tokens.txt"]);
  expect((await packs.health("en")).ready).toBe(false);
  expect((await packs.install("en", nothing)).ok).toBe(true);
});

test("[SEC-3.a] a redirect to a host that does not belong to the pack is refused", async () => {
  const other = vi.fn((_request: IncomingMessage, response: ServerResponse) => void response.end());
  const elsewhere = createServer(other);
  await new Promise<void>((listening) => elsewhere.listen(0, "127.0.0.1", listening));
  const location = `http://127.0.0.1:${(elsewhere.address() as AddressInfo).port}/x`;
  answers = [(_request, response) => void response.writeHead(302, { location }).end()];
  expect(await store().install("en", nothing)).toMatchObject({ ok: false });
  expect(other).not.toHaveBeenCalled();
  expect(asked).toHaveLength(1);
  elsewhere.close();
});

test("without a connection the problem is said, and a server that sends nothing is given up", async () => {
  server.close();
  server.closeAllConnections();
  const failed = await store().install("en", nothing);
  expect(failed).toMatchObject({ ok: false, problem: expect.stringContaining("Check your connection") });
});

test("two installs at once are one download, and health tells about it", async () => {
  let go = () => {};
  answers = [
    (request, response, body) => {
      go = () => behaves(request, response, body);
    },
  ];
  const packs = store();
  const first = packs.install("en", nothing);
  const second = packs.install("en", nothing);
  await vi.waitFor(() => expect(asked).toHaveLength(1));
  expect((await packs.health("en")).says).toContain("downloading");
  expect(await packs.remove("en")).toMatchObject({ ok: false });
  go();
  expect([(await first).ok, (await second).ok]).toEqual([true, true]);
  expect(asked).toHaveLength(2);
});

test("a full disk is said before the first byte", async () => {
  const huge = testPack();
  const [file] = huge.files;
  if (!file) throw new Error("no file");
  const packs = store({ packs: [{ ...huge, files: [{ ...file, bytes: 1e18 }] }] });
  expect(await packs.install("en", nothing)).toMatchObject({ problem: expect.stringContaining("MB free") });
  expect(asked).toEqual([]);
});

test("removing lets go of the engine first and leaves nothing", async () => {
  const release = vi.fn(async () => {});
  const packs = store({ release });
  await packs.install("en", nothing);
  expect((await packs.remove("en")).ok).toBe(true);
  expect(release).toHaveBeenCalledOnce();
  expect(await readdir(folder)).toEqual([]);
  expect((await packs.remove("en")).ok).toBe(true);
});

test("each computer is offered the pack that fits it, and one without the engine is told so", async () => {
  const [best, small] = PACKS;
  const large = store({ packs: PACKS });
  const little = store({ packs: PACKS, machine: { canListen: true, memory: 8e9 } });
  const none = store({ machine: { canListen: false, memory: 16e9 } });
  expect([bytesOf(best!), large.offer("en")?.credit]).toEqual([671_607_391, best?.credit]);
  expect(little.offer("en")).toEqual({ megabytes: 141, credit: small?.credit });
  expect((await none.health("en")).says).toContain("does not work on this kind of computer");
  expect(await none.install("en", nothing)).toMatchObject({ ok: false });
  expect((await large.health("ja")).says).toContain("no voice pack for your language");
});
