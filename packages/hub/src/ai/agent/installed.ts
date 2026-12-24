/** Asks an installed agent for its version, and finds the ACP adapter that speaks for it. */
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { fileSize, findTool, Refusal, runCommand } from "../../platform/index.js";

const requireHere = createRequire(import.meta.url);
const QUICK_MS = 15_000;

/** Beside the built hub, else in the packages: found by folder, because their export lists do not name the program. */
export async function adapterProgram(name: "claude-agent-acp" | "codex-acp"): Promise<string> {
  const built = fileURLToPath(new URL(`./${name}.js`, import.meta.url));
  if ((await fileSize(built)) > 0) return built;
  try {
    const folder = dirname(requireHere.resolve(`@agentclientprotocol/${name}/package.json`));
    return join(folder, "dist", "index.js");
  } catch {
    throw new Refusal("A part of Exploroo that talks to this agent is missing.", "Install Exploroo again.");
  }
}

export async function installed(command: string, label: string, install: string): Promise<string> {
  const path = await findTool(command);
  if (path) return path;
  throw new Refusal(`${label} is not installed, or Exploroo cannot find it.`, install);
}

export async function ask(command: string, args: string[], env: Record<string, string>, folder?: string) {
  return runCommand({ command, args, env, timeoutMs: QUICK_MS, ...(folder ? { folder } : {}) });
}

/** `2.1.358` in whatever the program prints. */
export async function versionOf(command: string, env: Record<string, string>): Promise<string> {
  const { output } = await ask(command, ["--version"], env);
  return /\d+\.\d+\.\d+/.exec(output)?.[0] ?? "0.0.0";
}

export function isOlder(version: string, than: string): boolean {
  return version.localeCompare(than, "en", { numeric: true }) < 0;
}
