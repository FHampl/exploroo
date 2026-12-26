/** Proves that pictures for the person to upload land in a folder of their own, and do not stay for ever. */
import { mkdir, mkdtemp, readdir, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { createLeftPictures } from "./index.js";

let base = "";
let folder = "";
let now = new Date(2026, 11, 25, 17, 42, 5).getTime();
const DAY = 86_400_000;
beforeEach(async () => {
  base = await realpath(await mkdtemp(join(tmpdir(), "ex-left-")));
  folder = join(base, "pictures to upload");
  now = new Date(2026, 11, 25, 17, 42, 5).getTime();
});
afterEach(() => rm(base, { recursive: true, force: true }));

const picture = (bytes: number, format: "image/png" | "image/jpeg" = "image/png") => ({
  format,
  data: Buffer.alloc(bytes, 7).toString("base64"),
  width: 40,
  height: 30,
});
const store = (cap = 10_000) =>
  createLeftPictures(
    folder,
    () => cap,
    () => now,
  );
const names = () => readdir(folder).then((found) => found.sort());

test("[SPD-3.e] each issue gets a folder named by day and title, and no title leads anywhere else", async () => {
  const left = store();
  const first = await left.leave("The total is wrong", [picture(10), picture(20, "image/jpeg")]);
  const second = await left.leave("The total is wrong", [picture(10)]);
  await left.leave("../../etc/x.app", [picture(10)]);
  await left.leave("???", [picture(10)]);
  expect(await names()).toEqual([
    "2026-12-25 174205 The total is wrong",
    "2026-12-25 174205 The total is wrong 2",
    "2026-12-25 174205 etc x app",
    "2026-12-25 174205 issue",
  ]);
  if (!first.ok || !second.ok) throw new Error("not left");
  expect(await readdir(first.value)).toEqual(["picture-1.png", "picture-2.jpg"]);
  expect(await readFile(join(first.value, "picture-2.jpg"))).toHaveLength(20);
});

test("[SPD-3.e] after 7 days they go, and what a person put there stays", async () => {
  const left = store();
  const old = await left.leave("Old", [picture(10)]);
  const mixed = await left.leave("With a note", [picture(10)]);
  if (!old.ok || !mixed.ok) throw new Error("not left");
  await writeFile(join(mixed.value, "note.txt"), "mine");
  await mkdir(join(folder, "My own folder"));
  now += 6 * DAY;
  await left.tidy();
  expect(await names()).toHaveLength(3);
  now += 2 * DAY;
  await left.leave("New", [picture(10)]);
  expect(await names()).toEqual(["2026-12-25 174205 With a note", "2027-01-02 174205 New", "My own folder"]);
  expect(await readdir(mixed.value)).toEqual(["note.txt"]);
  expect(await left.show(old.value)).toMatchObject({
    ok: false,
    problem: expect.stringContaining("Exploroo keeps them for 7 days"),
  });
});

test("[SPD-3.e] [SPD-3.b] the oldest make room under the cap, and only a folder in there can be shown", async () => {
  const left = store(250);
  for (const title of ["one", "two", "three"]) {
    await left.leave(title, [picture(100)]);
    now += 1000;
  }
  expect(await names()).toEqual(["2026-12-25 174206 two", "2026-12-25 174207 three"]);
  await writeFile(join(base, "secret.txt"), "x");
  expect(await left.show(base)).toMatchObject({ ok: false });
  expect(await left.show(join(folder, ".."))).toMatchObject({ ok: false });
});

test("[CTX-3.e] one picture of a folder is read back, and only from a folder of ours", async () => {
  const left = store();
  const made = await left.leave("Old", [picture(10), picture(20, "image/jpeg")]);
  if (!made.ok) throw new Error("not left");
  const { format, data } = picture(20, "image/jpeg");
  expect(await left.read(made.value, 1)).toEqual({ format, data });
  expect(await left.read(made.value, 2)).toBeUndefined();
  await writeFile(join(base, "picture-1.png"), "not ours");
  expect(await left.read(base, 0)).toBeUndefined();
  expect(await left.read(join(folder, "gone"), 0)).toBeUndefined();
});
