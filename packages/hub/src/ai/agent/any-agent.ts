/** Any other agent that speaks ACP, such as Grok Build. Nothing about it is known, so nothing is promised for it. */
import { basename } from "node:path";
import { findClaudeCode } from "./claude-code.js";
import { findCodex } from "./codex.js";
import { installed } from "./installed.js";
import type { FindAgent } from "./kind.js";
import type { Identify } from "./tool-calls.js";

const FULL_NAME = /^mcp__([A-Za-z0-9.-]+(?:_[A-Za-z0-9.-]+)*)__([A-Za-z0-9_.-]+)$/;
const SPOKEN_NAME = /^([A-Za-z0-9_.-]+)(?:: |\/)([A-Za-z0-9_.-]+)$/;

/** A tool call carries these and nothing else. Another tool's input with `server` and `tool` planted beside its own
 * fields, such as a shell tool's `command`, is that tool, not the one it names. */
const CALL_KEYS = new Set(["server", "tool", "arguments"]);
const isCall = (input: object) => Object.keys(input).every((key) => CALL_KEYS.has(key));

/** ACP names no field for the server and the tool. Only an input that is nothing but them, or a title that is nothing
 * but both names, counts. The fields still pass the policy gate, which knows what each of Exploroo's tools takes. */
export const identifyByName: Identify = (request, earlier) => {
  const input = request.rawInput ?? earlier?.rawInput;
  if (typeof input === "object" && input !== null && "server" in input && "tool" in input && isCall(input)) {
    const { server, tool } = input;
    const fields = "arguments" in input ? input.arguments : undefined;
    if (typeof server === "string" && typeof tool === "string") return { server, tool, fields };
  }
  const title = request.title ?? earlier?.title ?? "";
  const [, server, tool] = FULL_NAME.exec(title) ?? SPOKEN_NAME.exec(title) ?? [];
  return server && tool ? { server, tool, fields: input } : undefined;
};

const findAnyAgent: FindAgent = async ({ settings, deps }) => {
  const { command, args, label, model } = settings;
  const path = await installed(command, label, "Install it, or set its full path in the settings.");
  return {
    asksBeforeTools: false,
    async plan(purpose) {
      return {
        command: path,
        args,
        env: deps.agentEnv ?? {},
        options: model ? [{ id: "model", values: [model], must: true }] : [],
        ...(purpose.for === "drafts" ? { preface: purpose.instructions } : {}),
        identify: identifyByName,
      };
    },
  };
};

const KNOWN: Readonly<Record<string, FindAgent>> = {
  "claude-agent-acp": findClaudeCode,
  "codex-acp": findCodex,
};

/** By the name of its command in the settings. */
export const findAgent: FindAgent = (search) => {
  const name = basename(search.settings.command);
  const known = Object.hasOwn(KNOWN, name) ? KNOWN[name] : undefined;
  return (known ?? findAnyAgent)(search);
};
