/** What the hub gives an AI adapter, and how long the adapter waits for an AI. */
import type { ConnectorCall, Hook, PolicyGate, Result } from "@exploroo/core";
import type { ModelSettings } from "@exploroo/protocol";
import type { z } from "zod";
import type { Keychain, LocalSocket } from "../platform/index.js";

export type Provider = z.infer<typeof ModelSettings>["provider"];

export interface AiLimits {
  startWithinMs: number;
  /** Nothing at all heard from the AI for this long ends the turn. */
  silentForMs: number;
  /** From the opened hook to the connector's answer. */
  deliverWithinMs: number;
}

export const LIMITS: AiLimits = { startWithinMs: 45_000, silentForMs: 90_000, deliverWithinMs: 120_000 };

/** One tool of a connector on the agent. `folder` is where the person added the connector. */
export interface AgentTool {
  server: string;
  tool: string;
  folder?: string;
}

export interface AiDeps {
  gate: Pick<PolicyGate, "decide">;
  /** `gate.openHook` with the approval of this delivery. The adapter never sees or makes an approval. */
  openHook(call: ConnectorCall): Result<Hook>;
  keychain: Pick<Keychain, "get">;
  socket: Pick<LocalSocket, "invite">;
  /** An agent without a linked folder works here. It is created when missing and must stay empty. */
  emptyFolder: string;
  /** Connectors on the agent that issues may go to. Their session is started ahead, so the first delivery is fast. */
  connectors?: AgentTool[];
  limits?: Partial<AiLimits>;
  /** For an agent whose settings live in another folder, such as `CLAUDE_CONFIG_DIR` or `CODEX_HOME`. */
  agentEnv?: Record<string, string>;
  /** How Node starts the tool bridge, when that is not the built file beside this one. */
  bridgeArgs?: string[];
  /** Another address of a provider, for tests. The gate still decides about its host. */
  addresses?: Partial<Record<Provider, string>>;
}

/** What went wrong and what to do next, in words for the person. */
export interface Problem {
  problem: string;
  fix?: string;
}
