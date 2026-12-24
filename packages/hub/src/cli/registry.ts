/** The Windows registry entries that lead a browser to its manifest. */
import { win32 } from "node:path";
import { Refusal, runCommand } from "../platform/index.js";

export interface RegistryCommand {
  command: string;
  args: string[];
}

const program = (env: Readonly<Record<string, string | undefined>>) =>
  win32.join(env.SYSTEMROOT ?? "C:\\Windows", "System32", "reg.exe");

type Env = Readonly<Record<string, string | undefined>>;

export const registryAdd = (key: string, manifest: string, env: Env): RegistryCommand => ({
  command: program(env),
  args: ["add", key, "/ve", "/t", "REG_SZ", "/d", manifest, "/f"],
});

export const registryRemove = (key: string, env: Env): RegistryCommand => ({
  command: program(env),
  args: ["delete", key, "/f"],
});

export const registryQuery = (key: string, env: Env): RegistryCommand => ({
  command: program(env),
  args: ["query", key, "/ve"],
});

export async function runRegistry(
  command: RegistryCommand,
): Promise<{ code: number | null; output: string }> {
  return runCommand({ ...command, timeoutMs: 10_000 });
}

export async function changeRegistry(command: RegistryCommand): Promise<void> {
  const { code } = await runRegistry(command);
  if (code !== 0) throw new Refusal("Windows did not let Exploroo change the browser's registry entry.");
}
