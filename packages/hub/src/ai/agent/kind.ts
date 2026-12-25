/** What the adapter must know about an agent before it starts it. */
import type { AiSettings } from "@exploroo/protocol";
import type { AgentTool, AiDeps } from "../deps.js";
import type { Identify } from "./tool-calls.js";

export type AgentSettings = Extract<AiSettings, { via: "agent" }>;

/**
 * Drafting and delivering are two sessions, so a page the drafting AI has read can never touch a delivery.
 * A look at a connector is a third one, in which no call runs, or only one that reads. `folder` is where the person added it.
 */
export type Purpose =
  | { for: "drafts"; instructions: string }
  | ({ for: "connector" } & AgentTool)
  | { for: "look"; server: string; folder?: string };

/** A session option such as the model. */
export interface Wish {
  id: string;
  /** The first one that the agent offers is set. */
  values: string[];
  /** The person chose it, so doing without it would be wrong. */
  must: boolean;
}

/** How one session is started. */
export interface Plan {
  command: string;
  args: string[];
  env: Record<string, string>;
  /** `_meta` of ACP's `session/new`. */
  meta?: Record<string, unknown>;
  /** The mode to set. Without one, the strictest of the modes the agent offers. */
  mode?: string;
  options: Wish[];
  /** Goes before the first prompt when the agent has no other place for standing instructions. */
  preface?: string;
  /** What to check when the connector is not there. */
  connectorHelp?: string;
  identify: Identify;
}

/** What was found on this machine. */
export interface Found {
  /** Only true for versions whose options passed the permission matrix (docs/decisions/0003). */
  asksBeforeTools: boolean;
  /** Set when it works, but the person should do something about it. */
  advice?: string;
  plan(purpose: Purpose): Promise<Plan>;
}

export interface Search {
  settings: AgentSettings;
  deps: AiDeps;
  folder: string;
}

/** Finds the agent and checks it. Throws a `Refusal` that says what is wrong and how to fix it. */
export type FindAgent = (search: Search) => Promise<Found>;
