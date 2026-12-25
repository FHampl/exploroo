/** Pictures stay with their remark: through a stopped worker, for many remarks, and under a fixed size. */
import { expect, test } from "vitest";
import { Album } from "./album.js";
import type { Shot } from "./paint.js";
import { fakeStore, packing, shotOf } from "./testing/desk.js";

const taken = async (shot: Shot) => ({ ok: true, shot }) as const;
const textOf = async (album: Album, key: string) => (await album.best(key, [])?.picture.text())?.trim();

async function fill(names: string[], bytes = 10) {
  const store = fakeStore();
  const album = new Album(store, packing);
  await album.ready;
  for (const [index, name] of names.entries()) album.add(name, taken(shotOf(index, [index], bytes)));
  for (const name of names) await album.settled(name);
  await album.written();
  return { store, album };
}

async function reopened(store: ReturnType<typeof fakeStore>) {
  const album = new Album(store, packing);
  await album.ready;
  return album;
}

test("[CTX-3.a] a stopped worker loses neither pictures, marks nor reasons", async () => {
  const { store, album } = await fill(["a", "b"]);
  album.add("c", Promise.resolve({ ok: false, reason: "Covered." }));
  await album.settled("c");
  await album.written();
  const again = await reopened(store);
  expect(await textOf(again, "a")).toBe("tab 0");
  expect(again.best("b", [1])?.marks.map(({ number }) => number)).toEqual([1]);
  expect(again.reason("c")).toBe("Covered.");
});

test("[CTX-3.a] forty remarks that wait keep their own picture each", async () => {
  const names = Array.from({ length: 40 }, (_, index) => `r${index}`);
  const { store, album } = await fill(names);
  expect(await textOf(album, "r0")).toBe("tab 0");
  expect(await textOf(await reopened(store), "r0")).toBe("tab 0");
});

test("[SPD-3.c] what is kept stays below the browser's limit, and a picture the hub has goes first", async () => {
  const { store, album } = await fill(["old", "given", "new"], 3_000_000);
  expect(JSON.stringify([...store.held]).length).toBeLessThan(9_000_000);
  album.given("given");
  album.add("newest", taken(shotOf(9, [], 3_000_000)));
  await album.settled("newest");
  await album.written();
  const again = await reopened(store);
  expect(await textOf(again, "given")).toBeUndefined();
  expect(await textOf(again, "new")).toBe("tab 2");
  expect(await textOf(again, "newest")).toBe("tab 9");
});

test("[SEC-5.a] what was dropped, renamed or cleared leaves nothing behind", async () => {
  const { store, album } = await fill(["a", "b"]);
  album.rename("a", "remark");
  album.drop("b");
  await album.written();
  const again = await reopened(store);
  expect([await textOf(again, "remark"), await textOf(again, "a"), await textOf(again, "b")]).toEqual([
    "tab 0",
    undefined,
    undefined,
  ]);
  again.clear();
  await again.written();
  expect(store.held.size).toBe(0);
});
