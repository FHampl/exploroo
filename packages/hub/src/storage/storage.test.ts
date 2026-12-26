/** Proves that open remarks survive a crash, pictures stay under the cap, and hand edits are never lost. */
import {
  appendFile,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { z } from "zod";
import { createEvidenceStore, findProjectSettings, openJournal, openSettingsFile } from "./index.js";

let folder: string;
beforeEach(async () => {
  folder = await realpath(await mkdtemp(join(tmpdir(), "ex-store-")));
});
afterEach(() => rm(folder, { recursive: true, force: true }));

const picture = (bytes: number) => ({
  format: "image/png" as const,
  data: Buffer.alloc(bytes, 7).toString("base64"),
  width: 40,
  height: 30,
});

test("[SPD-3.a] [SEC-9.a] after delivery and dismissal no byte of evidence is left", async () => {
  const store = createEvidenceStore(join(folder, "evidence"), () => 10_000);
  const kept = await store.keep("../../r1", picture(100));
  await store.keep("r2", picture(100));
  expect(kept.ok && (await store.read(kept.value))).toEqual(picture(100));
  expect(await store.picturesOf("../../r1")).toEqual([kept.ok && kept.value]);
  expect(await readdir(folder)).toEqual(["evidence"]);
  await store.drop(["../../r1"]);
  expect(await store.usedBytes()).toBe(100);
  await store.dropAllExcept([]);
  expect(await store.usedBytes()).toBe(0);
  expect(await store.read("../../../etc/passwd")).toBeUndefined();
});

test("[SPD-3.b] [SEC-9.a] the store refuses past its cap and says so, also for pictures at once", async () => {
  const store = createEvidenceStore(folder, () => 250);
  const results = await Promise.all([1, 2, 3].map((n) => store.keep(`r${n}`, picture(100))));
  expect(results.map(({ ok }) => ok)).toEqual([true, true, false]);
  expect(results[2]).toMatchObject({ problem: expect.stringContaining("not kept") });
  expect(await store.usedBytes()).toBe(200);
});

test("[CTX-3.d] [SPD-3.a] the AI's copy lies beside its picture, counts to the disk and goes with it", async () => {
  const store = createEvidenceStore(folder, () => 10_000);
  const small = { data: Buffer.alloc(10, 3).toString("base64"), width: 20, height: 15 };
  const kept = await store.keep("r1", { ...picture(100), forAi: small });
  if (!kept.ok) throw new Error("not kept");
  expect(await store.read(kept.value)).toEqual({ ...picture(100), forAi: small });
  expect(await store.picturesOf("r1")).toEqual([kept.value]);
  expect(await store.usedBytes()).toBe(110);
  await store.dropAllExcept(["r1"]);
  expect(await store.usedBytes()).toBe(110);
  await store.drop(["r1"]);
  expect(await readdir(folder)).toEqual([]);
});

const Entry = z.strictObject({ text: z.string() });
const reopen = () => openJournal(join(folder, "journal.jsonl"), Entry);

test("[SPD-3.c] a crash loses no open remark, and a half-written last line is ignored", async () => {
  const first = await reopen();
  await Promise.all(["a", "b", "c"].map((id) => first.put(id, { text: id })));
  await first.put("a", { text: "a, corrected" });
  await first.remove("b");
  await appendFile(join(folder, "journal.jsonl"), '{"id":"d","value":{"te');
  const second = await reopen();
  expect(second.all()).toEqual([{ text: "a, corrected" }, { text: "c" }]);
  expect(second.damaged).toBe(0);
  await second.put("e", { text: "after" });
  expect((await reopen()).all().map(({ text }) => text)).toEqual(["a, corrected", "c", "after"]);
});

test("[SPD-3.a] the journal leaves no file when nothing is open", async () => {
  const journal = await reopen();
  await journal.put("a", { text: "secret words" });
  await journal.remove("a");
  expect(await readdir(folder)).toEqual([]);
});

test("[SPD-3.a] a write that a crash cut off leaves no words behind once the journal is opened again", async () => {
  const id = "73269ef0-b00b-46b2-92ec-bcdcec78c1c5";
  await writeFile(join(folder, `.j.jsonl.${id}.tmp`), "MARKED words");
  await writeFile(join(folder, `.j.jsonl.damaged.${id}.tmp`), "MARKED words");
  await writeFile(join(folder, `.other.jsonl.${id}.tmp`), "somebody else's");
  await openJournal(join(folder, "j.jsonl"), z.string());
  expect(await readdir(folder)).toEqual([`.other.jsonl.${id}.tmp`]);
});

test("a damaged line is counted and set aside, and the others are kept", async () => {
  const good = JSON.stringify({ id: "a", value: { text: "a" } });
  await writeFile(join(folder, "journal.jsonl"), `rubbish\n${good}\n{"id":"b","value":{"no":1}}\n`);
  const journal = await reopen();
  expect([journal.damaged, journal.all().length]).toEqual([2, 1]);
  expect(await readFile(join(folder, "journal.jsonl.damaged"), "utf8")).toContain("rubbish");
  await journal.remove("a");
  expect(await readdir(folder)).toEqual([]);
});

test("the journal does not grow without end", async () => {
  const journal = await reopen();
  for (let round = 0; round < 12; round++) await journal.put("a", { text: "x".repeat(400_000) });
  expect((await stat(join(folder, "journal.jsonl"))).size).toBeLessThan(3_500_000);
});

const file = () => join(folder, "config", "settings.json");

test("[CUS-1.a] the file is JSON with its schema beside it, and what was saved comes back", async () => {
  const settings = openSettingsFile(file(), { title: "Schema" });
  expect(await settings.load()).toEqual({ ok: true, value: "{}" });
  expect((await settings.save({ destination: "report" })).ok).toBe(true);
  const loaded = await openSettingsFile(file(), {}).load();
  const written = { $schema: "./settings.schema.json", destination: "report" };
  expect(loaded.ok && JSON.parse(loaded.value)).toEqual(written);
  expect(await readFile(join(folder, "config", "settings.schema.json"), "utf8")).toContain("Schema");
});

test.runIf(process.platform !== "win32")(
  "a settings file kept elsewhere through a link stays linked",
  async () => {
    await mkdir(join(folder, "config"));
    await writeFile(join(folder, "dotfile.json"), "{}");
    await symlink(join(folder, "dotfile.json"), file());
    const settings = openSettingsFile(file(), {});
    await settings.load();
    await settings.save({ destination: "report" });
    expect(await readFile(join(folder, "dotfile.json"), "utf8")).toContain("report");
  },
);

test("an edit by hand is told once, and never overwritten", async () => {
  const settings = openSettingsFile(file(), {});
  await settings.load();
  const seen = vi.fn();
  const stop = await settings.watch(seen);
  await settings.save({ destination: "report" });
  await writeFile(file(), '{"destination":"mine"}');
  const late = await settings.save({ destination: "other" });
  expect(late).toMatchObject({ ok: false, problem: expect.stringContaining("edited") });
  await vi.waitFor(() => expect(seen).toHaveBeenCalled(), 3000);
  expect(seen).toHaveBeenLastCalledWith({ ok: true, value: '{"destination":"mine"}' });
  expect(seen).toHaveBeenCalledTimes(1);
  stop();
});

test.runIf(process.platform !== "win32")(
  "CUS-1.a: an edit of the file behind a link is told, also when the link comes to lead elsewhere",
  async () => {
    await mkdir(join(folder, "config"));
    await mkdir(join(folder, "dotfiles"));
    const [one, two] = ["one", "two"].map((name) => join(folder, "dotfiles", `${name}.json`)) as [
      string,
      string,
    ];
    await writeFile(one, "{}");
    await writeFile(two, '{"destination":"two"}');
    await symlink(one, file());
    const settings = openSettingsFile(file(), {});
    await settings.load();
    const seen = vi.fn();
    const stop = await settings.watch(seen);
    await writeFile(one, '{"destination":"mine"}');
    await vi.waitFor(
      () => expect(seen).toHaveBeenLastCalledWith({ ok: true, value: '{"destination":"mine"}' }),
      3000,
    );
    await rm(file());
    await symlink(two, file());
    await vi.waitFor(
      () => expect(seen).toHaveBeenLastCalledWith({ ok: true, value: '{"destination":"two"}' }),
      3000,
    );
    await writeFile(two, '{"destination":"three"}');
    await vi.waitFor(
      () => expect(seen).toHaveBeenLastCalledWith({ ok: true, value: '{"destination":"three"}' }),
      3000,
    );
    stop();
  },
);

test("[CUS-1.b] project settings are found from a folder inside, not beyond the repository", async () => {
  await mkdir(join(folder, ".exploroo"));
  await writeFile(join(folder, ".exploroo", "settings.json"), '{"destination":"x"}');
  await mkdir(join(folder, "a", "b"), { recursive: true });
  const found = await findProjectSettings(join(folder, "a", "b"));
  expect(found).toEqual({ ok: true, value: { folder, text: '{"destination":"x"}' } });
  await mkdir(join(folder, "a", ".git"));
  await writeFile(join(folder, "a", ".git", "HEAD"), "ref");
  expect(await findProjectSettings(join(folder, "a", "b"))).toEqual({ ok: true, value: undefined });
});
