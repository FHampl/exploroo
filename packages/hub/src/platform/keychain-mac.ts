/** The macOS keychain through Apple's `security` tool. Commands go in through its input, not its arguments. */
import type { Keychain } from "./keychain.js";
import { runCommand } from "./processes.js";
import { Refusal } from "./refusal.js";

const COMMAND = "/usr/bin/security";
const NOT_FOUND = 44;
/** `security -i` cuts a line at 4096 characters and runs the rest as a new command. */
const PART = 1800;
const PARTS = /^exploroo-parts:(\d{1,2})$/;

const quoted = (text: string) => `"${text.replace(/[\\"]/g, "\\$&")}"`;
const partOf = (account: string, number: number) => `${account}#${number}`;

async function read(account: string): Promise<string | undefined> {
  const { code, output } = await runCommand({
    command: COMMAND,
    args: ["find-generic-password", "-s", "exploroo", "-a", account, "-w"],
    // Long enough to answer when macOS asks for permission.
    timeoutMs: 60_000,
  });
  if (code === 0) return output.replace(/\n$/, "");
  if (code === NOT_FOUND) return undefined;
  throw new Refusal("macOS did not let Exploroo read its key.", "Unlock your keychain and try again.");
}

async function write(account: string, secret: string): Promise<void> {
  const line = `add-generic-password -U -s exploroo -a ${quoted(account)} -w ${quoted(secret)}\n`;
  await runCommand({ command: COMMAND, args: ["-i"], input: line, timeoutMs: 60_000 });
}

async function erase(account: string): Promise<void> {
  const { code } = await runCommand({
    command: COMMAND,
    args: ["delete-generic-password", "-s", "exploroo", "-a", account],
    timeoutMs: 60_000,
  });
  if (code !== 0 && code !== NOT_FOUND) throw new Refusal("macOS did not let Exploroo remove its key.");
}

async function partCount(account: string): Promise<number> {
  return Number(PARTS.exec((await read(account)) ?? "")?.[1] ?? 0);
}

async function eraseParts(account: string, from: number, to: number): Promise<void> {
  for (let number = from; number <= to; number++) await erase(partOf(account, number));
}

export function macKeychain(): Keychain {
  return {
    async get(account) {
      const first = await read(account);
      const count = Number(PARTS.exec(first ?? "")?.[1] ?? 0);
      if (count === 0) return first;
      const parts: string[] = [];
      for (let number = 1; number <= count; number++) parts.push((await read(partOf(account, number))) ?? "");
      return parts.join("");
    },
    async set(account, secret) {
      const before = await partCount(account);
      const parts = secret.length <= PART ? [] : (secret.match(new RegExp(`.{1,${PART}}`, "g")) ?? []);
      for (const [index, part] of parts.entries()) await write(partOf(account, index + 1), part);
      await write(account, parts.length === 0 ? secret : `exploroo-parts:${parts.length}`);
      await eraseParts(account, parts.length + 1, before);
    },
    async delete(account) {
      const count = await partCount(account);
      await erase(account);
      await eraseParts(account, 1, count);
    },
  };
}
