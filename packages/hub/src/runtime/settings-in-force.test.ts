/** Proves which settings are in force when the file is broken at the moment the hub starts. */
import { mkdtemp, readdir, readFile, realpath, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { systemClock } from "./clock.js";
import { settingsInForce } from "./settings-in-force.js";

let folder: string;
beforeEach(async () => {
  folder = await realpath(await mkdtemp(join(tmpdir(), "ex-force-")));
});
afterEach(() => rm(folder, { recursive: true, force: true }));

const file = () => join(folder, "settings.json");
const place = () => ({ settingsFile: file(), data: join(folder, "data") });
const hub = () => settingsInForce(place(), systemClock, { keepsLastGood: true });
const GOOD = '{"privacy":{"mask":["ACME-internal"]},"sites":[{"origin":"http://shop.test"}]}';

test("CUS-1.a: after a typo and a restart the last good settings are in force, masks included", async () => {
  await writeFile(file(), GOOD);
  await hub();
  await writeFile(file(), GOOD.replace(',"sites"', '"sites"'));
  const again = await hub();
  expect(again.book.current.privacy.mask).toEqual(["ACME-internal"]);
  expect(again.book.current.sites).toHaveLength(1);
  expect(again.problems().join()).toContain("last good settings");
  expect((await settingsInForce(place(), systemClock)).book.current.privacy.mask).toEqual(["ACME-internal"]);
});

test("CUS-1.a: a broken file without any good settings before says so, and claims nothing", async () => {
  await writeFile(file(), "{");
  const first = await hub();
  expect(first.book.hasGood).toBe(false);
  expect(first.problems().join()).not.toContain("last good settings stay");
});

test("CUS-1.a: a change made in the panel is among the last good settings too", async () => {
  await writeFile(file(), GOOD);
  const first = await hub();
  first.book.propose([{ path: ["privacy", "mask"], value: ["NEW"] }], "person");
  expect(await first.save(first.book.file)).toMatchObject({ ok: true });
  await writeFile(file(), "{");
  expect((await hub()).book.current.privacy.mask).toEqual(["NEW"]);
});

test("CUS-1.a: a change that met an edit by hand is refused once, and the next one keeps both", async () => {
  await writeFile(file(), GOOD);
  const settings = await hub();
  const stop = await settings.watch(() => {});
  await writeFile(file(), GOOD.replace("ACME-internal", "BY-HAND"));
  const change = async () => {
    const made = settings.book.propose([{ path: ["reply", "length"], value: "medium" }], "person");
    const saved = await settings.save(settings.book.file);
    if (!saved.ok && made.status === "applied") settings.book.undo(made.changeId);
    return saved;
  };
  expect(await change()).toMatchObject({ ok: false, problem: expect.stringContaining("edited") });
  await vi.waitFor(() => expect(settings.book.current.privacy.mask).toEqual(["BY-HAND"]));
  expect(await change()).toMatchObject({ ok: true });
  expect(JSON.parse(await readFile(file(), "utf8"))).toMatchObject({
    privacy: { mask: ["BY-HAND"] },
    reply: { length: "medium" },
  });
  stop();
});

test.skipIf(process.platform === "win32")(
  "SEC-5.a: only you can read the kept settings, and a command writes none",
  async () => {
    await writeFile(file(), GOOD);
    await settingsInForce(place(), systemClock);
    expect(await readdir(folder)).toEqual(["settings.json"]);
    await hub();
    const [name] = await readdir(join(folder, "data"));
    expect((await stat(join(folder, "data", name!))).mode & 0o777).toBe(0o600);
  },
);
