/** Proves that a data folder never has two hubs, and that a crash never blocks the next one. */
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { type LocalSocket, openLocalSocket } from "../platform/index.js";
import { claimFolder } from "./claim.js";
import { Porter } from "./porter.js";

let folder = "";
let socket: LocalSocket;
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "ex-claim-"));
  socket = await openLocalSocket(folder);
});
afterEach(async () => {
  await socket.close();
  await rm(folder, { recursive: true, force: true });
});

const doors = async () => (await readdir(folder)).filter((name) => name.startsWith("door-")).sort();
const leave = (number: number, door: object | string) =>
  writeFile(join(folder, `door-${number}.json`), typeof door === "string" ? door : JSON.stringify(door));
const MINE = { address: "mine", token: "t" };
/** A process that runs, and is not a hub. */
const someoneElse = process.ppid;

test("SPD-3.d: the first hub on a computer makes the folder it needs", async () => {
  const claim = await claimFolder(join(folder, "data", "run"), MINE);
  expect(claim).toBeDefined();
  await claim?.release();
});

test("SPD-3.d: of many that start together, one gets the folder", async () => {
  const claims = await Promise.all(
    Array.from({ length: 20 }, async () => {
      const own = await openLocalSocket(folder);
      const porter = new Porter(own);
      const claim = await claimFolder(folder, porter.door);
      if (claim) porter.keep(claim);
      return { claim, close: () => porter.close().then(() => own.close()) };
    }),
  );
  const winners = claims.filter(({ claim }) => claim);
  expect(winners).toHaveLength(1);
  expect(await doors()).toEqual(["door-1.json"]);
  await Promise.all(claims.map(({ close }) => close()));
  await winners[0]?.claim?.release();
  expect(await doors()).toEqual([]);
});

test("SPD-3.c: a door left by a crash does not block, also when its process number is in use again", async () => {
  await leave(1, { pid: 2 ** 30, address: "gone", token: "t" });
  await leave(4, { pid: someoneElse, address: join(folder, "gone.sock"), token: "t" });
  await leave(5, "");
  expect(await claimFolder(folder, MINE)).toBeDefined();
  expect(await doors()).toEqual(["door-6.json"]);
});

test("SPD-3.c: a hub that answers keeps its folder", async () => {
  const { address, token } = socket.invite(() => {});
  await leave(3, { pid: someoneElse, address, token });
  expect(await claimFolder(folder, MINE)).toBeUndefined();
  expect(await doors()).toEqual(["door-3.json"]);
});
