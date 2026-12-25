/** Which connectors an agent already has, by name. No key, address or start command is ever handed on. */
import { basename } from "node:path";
import type { Result } from "@exploroo/core";
import type { AiSettings, FoundConnector } from "@exploroo/protocol";
import { findTool, makePrivateFolder } from "../../platform/index.js";
import type { AiDeps } from "../deps.js";
import { addedConnectors } from "./claude-connector.js";
import { ask } from "./installed.js";
import { whyFailed } from "./problems.js";

/** How Claude Code lists the connectors of the account: `claude.ai Name: address - state`. */
const OF_ACCOUNT = /^(claude\.ai .+?): \S+ - (.+)$/;

/** Those of the account are known only to Claude Code itself. Without its answer, the others are still there. */
async function accountConnectors({ agentEnv = {}, emptyFolder }: AiDeps): Promise<FoundConnector[]> {
  const claude = await findTool("claude");
  if (!claude) return [];
  await makePrivateFolder(emptyFolder);
  const { output } = await ask(claude, ["mcp", "list"], agentEnv, emptyFolder);
  return output.split("\n").flatMap((line) => {
    const [, name, state = ""] = OF_ACCOUNT.exec(line.trim()) ?? [];
    return name ? [{ name, signedOut: /authenti/i.test(state) }] : [];
  });
}

export async function connectorsOf(ai: AiSettings, deps: AiDeps): Promise<Result<FoundConnector[]>> {
  if (ai.via !== "agent" || basename(ai.command) !== "claude-agent-acp") {
    return { ok: false, problem: `Exploroo cannot see which connectors ${ai.label} has.` };
  }
  try {
    const [added, ofAccount] = await Promise.all([
      addedConnectors(deps.agentEnv ?? {}),
      accountConnectors(deps).catch(() => []),
    ]);
    return { ok: true, value: [...added.map((one) => ({ ...one, signedOut: false })), ...ofAccount] };
  } catch (error) {
    return { ok: false, ...whyFailed(error, ai.label, ai.command) };
  }
}
