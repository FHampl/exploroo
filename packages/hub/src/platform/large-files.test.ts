/** Proves that a large file grows across interruptions, never through a link, and is checked as a whole. */
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { appendBytes, freeSpace, sha256Of } from "./large-files.js";

let folder: string;
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "ex-large-"));
});
afterEach(() => rm(folder, { recursive: true, force: true }));

test("[SPD-5.a] a resumed file goes on where it stopped and has the checksum of the whole", async () => {
  const path = join(folder, "pack.part");
  const first = await appendBytes(path);
  await first.add(Buffer.from("one "));
  await first.close();
  const second = await appendBytes(path);
  expect(second.size).toBe(4);
  await second.add(Buffer.from("two"));
  await second.close();
  expect(await readFile(path, "utf8")).toBe("one two");
  expect(await sha256Of(path)).toBe(createHash("sha256").update("one two").digest("hex"));
  if (process.platform !== "win32") expect((await stat(path)).mode & 0o777).toBe(0o600);
});

test.skipIf(process.platform === "win32")(
  "[SEC-9.a] a link is refused and what it points to stays as it is",
  async () => {
    const target = join(folder, "target");
    await writeFile(target, "mine");
    await symlink(target, join(folder, "link"));
    await expect(appendBytes(join(folder, "link"))).rejects.toThrow("link");
    await expect(appendBytes(folder)).rejects.toThrow();
    expect(await readFile(target, "utf8")).toBe("mine");
  },
);

test("[SPD-5.b] a missing file has no checksum, and a missing folder has the space of its disk", async () => {
  expect(await sha256Of(join(folder, "none"))).toBeUndefined();
  expect(await freeSpace(join(folder, "a", "b"))).toBeGreaterThan(0);
});
