/** Keys on Windows: encrypted by the system for this account only (DPAPI), each in its own file. */
import { join } from "node:path";
import { makePrivateFolder, readText, remove, writeWhole } from "./files.js";
import type { Keychain } from "./keychain.js";
import { runCommand } from "./processes.js";
import { Refusal } from "./refusal.js";

const PURPOSE = "exploroo";

/** The script is fixed. The secret arrives through its input, in base64. */
function script(action: "Protect" | "Unprotect"): string {
  return [
    "$ErrorActionPreference = 'Stop'",
    "Add-Type -AssemblyName System.Security",
    "$bytes = [Convert]::FromBase64String([Console]::In.ReadToEnd().Trim())",
    `$purpose = [Text.Encoding]::UTF8.GetBytes('${PURPOSE}')`,
    `$done = [Security.Cryptography.ProtectedData]::${action}($bytes, $purpose, 'CurrentUser')`,
    "[Console]::Out.Write([Convert]::ToBase64String($done))",
  ].join("\n");
}

async function convert(action: "Protect" | "Unprotect", input: string): Promise<string> {
  const root = process.env.SYSTEMROOT ?? "C:\\Windows";
  const encoded = Buffer.from(script(action), "utf16le").toString("base64");
  const { code, output } = await runCommand({
    command: join(root, "System32", "WindowsPowerShell", "v1.0", "powershell.exe"),
    args: ["-NoProfile", "-NonInteractive", "-EncodedCommand", encoded],
    input,
    timeoutMs: 30_000,
  });
  if (code !== 0 || output === "") throw new Refusal("Windows did not let Exploroo use its key.");
  return output.trim();
}

export function windowsKeychain(folder: string): Keychain {
  const file = (account: string) => join(folder, `${account}.key`);
  return {
    async get(account) {
      const stored = await readText(file(account), 200_000);
      if (stored === undefined) return undefined;
      return Buffer.from(await convert("Unprotect", stored), "base64").toString("utf8");
    },
    async set(account, secret) {
      const stored = await convert("Protect", Buffer.from(secret, "utf8").toString("base64"));
      await makePrivateFolder(folder);
      await writeWhole(file(account), stored);
    },
    delete: (account) => remove(file(account)),
  };
}
