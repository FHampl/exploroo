/** Proves that keys go in and out of the keychain, and never into a log or an error. */
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { createKeychain, createLog, type Keychain, Refusal } from "./index.js";

const account = `test-throwaway-${process.pid}`;
const onMac = process.platform === "darwin";

afterEach(async () => {
  if (onMac) await createKeychain().delete(account);
});

test.runIf(onMac)(
  "a key is stored, replaced and removed in the real keychain",
  async () => {
    const keychain = createKeychain();
    expect(await keychain.get(account)).toBeUndefined();
    for (const secret of [`a"b\\c d'e$x\`y`, "x1".repeat(5000), "short"]) {
      await keychain.set(account, secret);
      expect((await keychain.get(account)) === secret).toBe(true);
    }
    await keychain.delete(account);
    await keychain.delete(account);
    expect(await keychain.get(account)).toBeUndefined();
  },
  20_000,
);

test("a secret that would break out of its line is refused and not repeated", async () => {
  const stored: string[] = [];
  const fake: Keychain = {
    get: async () => undefined,
    set: async (_, secret) => void stored.push(secret),
    delete: async () => {},
  };
  const keychain = createKeychain(fake);
  const problem = await keychain.set("a", "sk-1\ndelete-keychain").catch((error) => error);
  expect(problem).toBeInstanceOf(Refusal);
  expect(problem.message).not.toContain("sk-1");
  await expect(keychain.set('a" -A', "sk-1")).rejects.toThrow("name");
  expect(stored).toEqual([]);
  await expect(keychain.set("a", "sk-1")).rejects.toThrow("did not store");
});

test("[SEC-5.a] the log keeps names, numbers and codes, never words, keys or error messages", async () => {
  const folder = await mkdtemp(join(tmpdir(), "ex-log-"));
  const log = createLog(folder);
  log.note("delivery.done", { ms: 12, destination: "markdown", words: "the total is wrong" });
  log.note("delivery.done", { key: "sk-ant-9f8a7b6c5d4e3f21", token: "eyJhbGciOiJIUzI1NiJ9.eyJzdWIi" });
  log.problem("ai.failed", new Error("key sk-secret refused"));
  log.note("Remark: my password is hunter2");
  await log.settled();
  const text = await readFile(join(folder, "hub.log"), "utf8");
  expect(text.trim().split("\n")).toHaveLength(4);
  expect(text).toContain('"destination":"markdown"');
  expect(text).not.toMatch(/total is|sk-|eyJ|hunter2/);
  await rm(folder, { recursive: true, force: true });
});
