/** One download for the person, whatever of the two packs is missing. */
import type { Result } from "@exploroo/core";
import { expect, test } from "vitest";
import { BothPacks } from "./both-packs.js";
import type { PackStore } from "./packs.js";

const OK: Result<undefined> = { ok: true, value: undefined };

/** A store that holds a pack or not. `megabytes` is undefined where nothing fits. */
function store(isHere: boolean, megabytes: number | undefined, installed: Result<undefined> = OK) {
  const calls: string[] = [];
  const fake = {
    installed: async () => (isHere ? {} : undefined),
    offer: () => (megabytes === undefined ? undefined : { megabytes, credit: `Credit ${megabytes}.` }),
    health: async (_language: string, beside = 0) => ({
      ready: isHere,
      says: `${(megabytes ?? 0) + beside} MB`,
    }),
    install: async (_language: string, onProgress: (done: number) => void) => {
      calls.push("install");
      onProgress(0.5);
      onProgress(1);
      return installed;
    },
    remove: async () => OK,
  };
  return { store: fake as unknown as PackStore, calls };
}

test("[SPD-5.a] one click brings both, with one honest size and one way from 0 to 1", async () => {
  const packs = new BothPacks(store(false, 600).store, store(false, 400).store);
  expect(await packs.offer("en")).toEqual({ megabytes: 1000, credit: "Credit 600. Credit 400." });
  expect((await packs.health("en")).says).toBe("1000 MB");
  const done: number[] = [];
  expect(await packs.install("en", (now) => done.push(now))).toEqual(OK);
  expect(done).toEqual([0.3, 0.6, 0.8, 1, 1]);
});

test("[TLK-2.a] who can already talk is offered the natural voice alone, and after it the choice", async () => {
  const before = new BothPacks(store(true, 600).store, store(false, 400).store);
  expect(await before.offer("en")).toEqual({ megabytes: 400, credit: "Credit 400." });
  expect(await before.natural("en", undefined)).toEqual({ megabytes: 400, voices: [] });
  const after = new BothPacks(store(true, 600).store, store(true, 400).store);
  expect(await after.offer("en")).toBeUndefined();
  expect(await after.natural("en", undefined)).toMatchObject({ chosen: "heart" });
  expect(await after.natural("en", "michael")).toMatchObject({ chosen: "michael" });
  expect((await after.natural("en", "Samantha"))?.chosen).toBeUndefined();
});

test("a natural voice that does not fit is never mentioned, and a broken download says so", async () => {
  const small = new BothPacks(store(true, 600).store, store(false, undefined).store);
  expect(await small.natural("cs", undefined)).toBeUndefined();
  const broken: Result<undefined> = { ok: false, problem: "The line broke." };
  const ears = store(false, 600, broken);
  const mouth = store(false, 400);
  expect(await new BothPacks(ears.store, mouth.store).install("en", () => {})).toEqual(broken);
  expect(mouth.calls).toEqual([]);
});
