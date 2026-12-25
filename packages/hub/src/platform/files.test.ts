/** Proves that writes are whole and private, and that no path leaves its folder. */
import { mkdir, mkdtemp, readdir, readFile, realpath, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import {
  appendTo,
  explorooPaths,
  folderSize,
  isPlainName,
  makePrivateFolder,
  pathInside,
  readText,
  toProblem,
  writeWhole,
} from "./index.js";

const posix = process.platform !== "win32";
let folder: string;
beforeEach(async () => {
  folder = await realpath(await mkdtemp(join(tmpdir(), "ex-files-")));
});
afterEach(() => rm(folder, { recursive: true, force: true }));

test.runIf(posix)("[SEC-9.a] what Exploroo keeps is readable by you alone", async () => {
  await mkdir(join(folder, "own"), { mode: 0o755 });
  await makePrivateFolder(join(folder, "own"));
  await writeWhole(join(folder, "own", "a.json"), "{}");
  expect((await stat(join(folder, "own"))).mode & 0o777).toBe(0o700);
  expect((await stat(join(folder, "own", "a.json"))).mode & 0o777).toBe(0o600);
});

test("a folder of its own can be asked for again and again, on every system", async () => {
  const own = join(folder, "own", "deeper");
  await makePrivateFolder(own);
  await makePrivateFolder(own);
  await writeWhole(join(own, "a.json"), "{}");
  expect(await readText(join(own, "a.json"), 10)).toBe("{}");
});

test("a write that fails leaves the old file and no leftovers", async () => {
  await mkdir(join(folder, "taken", "inside"), { recursive: true });
  await expect(writeWhole(join(folder, "taken"), "new")).rejects.toThrow();
  expect(await readdir(folder)).toEqual(["taken"]);
});

test("many writes at once leave one whole file", async () => {
  const path = join(folder, "a.txt");
  const texts = Array.from({ length: 20 }, (_, index) => String(index).repeat(50_000));
  await Promise.all(texts.map((text) => writeWhole(path, text)));
  expect(texts).toContain(await readFile(path, "utf8"));
  expect(await readdir(folder)).toEqual(["a.txt"]);
});

test("[CHO-2.a] appending keeps what the file held", async () => {
  const path = join(folder, "issues.md");
  await writeFile(path, "# Mine\n");
  await appendTo(path, "one\n");
  await appendTo(path, "two\n");
  expect(await readFile(path, "utf8")).toBe("# Mine\none\ntwo\n");
});

test.runIf(posix)("appending refuses a link, so a repository cannot aim it at another file", async () => {
  await writeFile(join(folder, "secret"), "keep");
  await symlink(join(folder, "secret"), join(folder, "issues.md"));
  await expect(appendTo(join(folder, "issues.md"), "x")).rejects.toThrow("link");
  expect(await readFile(join(folder, "secret"), "utf8")).toBe("keep");
});

test("a file over the limit is refused, a missing one is nothing", async () => {
  await writeFile(join(folder, "big"), "x".repeat(101));
  await expect(readText(join(folder, "big"), 100)).rejects.toThrow("limit");
  expect(await readText(join(folder, "none"), 100)).toBeUndefined();
});

test.each([
  "../out",
  "a/../../out",
  "/etc/passwd",
  "\\\\host\\share",
  "C:\\x",
  "a\0b",
  "nul",
  "x:stream",
  "",
])("the path %j is refused", async (path) => {
  await expect(pathInside(folder, path)).rejects.toThrow("path");
});

test.runIf(posix)("a link that leads out of the folder is refused, one that stays is fine", async () => {
  await mkdir(join(folder, "repo", "real"), { recursive: true });
  await symlink(folder, join(folder, "repo", "out"));
  await symlink(join(folder, "nowhere"), join(folder, "repo", "dangling"));
  await symlink(join(folder, "repo", "real"), join(folder, "repo", "in"));
  await expect(pathInside(join(folder, "repo"), "out/a.md")).rejects.toThrow("link");
  await expect(pathInside(join(folder, "repo"), "dangling/a.md")).rejects.toThrow("link");
  expect(await pathInside(join(folder, "repo"), "in/new/a.md")).toBe(
    join(folder, "repo", "real", "new", "a.md"),
  );
});

test("plain names", () => {
  expect(["a.md", "2026-12-24 orders.md"].every(isPlainName)).toBe(true);
  expect(["..", "a/b", "CON.txt", "a.", "a\n"].some(isPlainName)).toBe(false);
});

test.runIf(posix)("size counts what is inside and does not follow links", async () => {
  await mkdir(join(folder, "a", "b"), { recursive: true });
  await writeFile(join(folder, "a", "b", "x"), "12345");
  await symlink(folder, join(folder, "a", "loop"));
  expect(await folderSize(join(folder, "a"))).toBe(5);
});

test("EXPLOROO_HOME moves everything, and each system has its own usual place", () => {
  const moved = explorooPaths({ system: "linux", home: "/home/a", env: { EXPLOROO_HOME: "/tmp/ex" } });
  expect(Object.values(moved).every((path) => path.startsWith("/tmp/ex/"))).toBe(true);
  expect(() => explorooPaths({ system: "mac", home: "/", env: { EXPLOROO_HOME: "here" } })).toThrow(
    "full path",
  );
  const windows = explorooPaths({ system: "windows", home: "C:\\Users\\a", env: {} });
  expect(windows.settingsFile).toBe("C:\\Users\\a\\AppData\\Roaming\\Exploroo\\settings.json");
  const mac = explorooPaths({ system: "mac", home: "/Users/a", env: {} });
  expect(mac.settingsFile).toBe("/Users/a/.config/exploroo/settings.json");
});

test("a problem never repeats the content of an error", () => {
  const { problem } = toProblem(new Error("token sk-123 refused"), "Reading");
  expect(problem).not.toContain("sk-123");
});
