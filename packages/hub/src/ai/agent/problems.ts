/** Says in plain words why an agent did not start or did not finish. Never quotes the agent, which may quote a key. */
import { RequestError, type StopReason } from "@agentclientprotocol/sdk";
import { Refusal } from "../../platform/index.js";
import type { Problem } from "../deps.js";

const SIGN_IN_NEEDED = -32000;

const SIGN_IN: Readonly<Record<string, string>> = {
  "claude-agent-acp": "Run `claude` in a terminal and sign in, then try again.",
  "codex-acp": "Run `codex login` in a terminal, then try again.",
};

export function whyFailed(error: unknown, label: string, command: string): Problem {
  if (error instanceof Refusal) return { problem: error.message, ...(error.fix ? { fix: error.fix } : {}) };
  if (error instanceof RequestError && error.code === SIGN_IN_NEEDED) {
    return {
      problem: `${label} is not signed in.`,
      fix: SIGN_IN[command] ?? `Sign in to ${label}, then try again.`,
    };
  }
  if (error instanceof RequestError) {
    return {
      problem: `${label} reported an error (${error.code}).`,
      fix: "Try again. If it happens again, start it once in a terminal to see why, or choose another AI.",
    };
  }
  return { problem: `${label} stopped before it was done.`, fix: "Try again, or choose another AI." };
}

/** `undefined` when the turn ended as it should. */
export function whyCutShort(reason: StopReason, label: string, refusedATool: boolean): Problem | undefined {
  if (reason === "end_turn") return undefined;
  // Codex ends its turn this way when the gate refuses one of its tools. Nobody cancelled anything.
  if (reason === "cancelled" && refusedATool) return undefined;
  if (reason === "refusal")
    return {
      problem: `${label} declined to work on this remark.`,
      fix: "Say it in other words, or choose another AI.",
    };
  if (reason === "cancelled") return { problem: `${label} stopped before it was done.`, fix: "Try again." };
  return {
    problem: `${label} reached its limit before it was done.`,
    fix: "Try again with a shorter remark.",
  };
}
