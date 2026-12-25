/** Codex: found, checked and started with exactly the options that passed the permission matrix. */
import { HUB_SERVER } from "@exploroo/core";
import { z } from "zod";
import { Refusal } from "../../platform/index.js";
import { adapterProgram, ask, installed, isOlder, versionOf } from "./installed.js";
import type { FindAgent, Purpose } from "./kind.js";
import type { Identify } from "./tool-calls.js";

/** The oldest version the matrix was run with. */
const OLDEST_CHECKED = "0.144.6";
/** What the ACP adapter itself asks for. */
const ADAPTER_WANTS = "0.166.0";
/** In this order. An older Codex offers fewer models, and then its own choice stays. */
const FAST_MODELS = ["gpt-6.3-astra", "gpt-6.2-sol"];
const EFFORT = "low";
/** It runs a tool that claims to only read without asking, so a session that must call nothing cannot be promised. */
const CANNOT_LOOK = "Exploroo cannot look into the connectors of Codex.";
const UPDATE = "Update it with `codex update`.";

const NARROW = {
  web_search: "disabled",
  features: {
    shell_tool: false,
    apps: false,
    hooks: false,
    multi_agent: false,
    image_generation: false,
    // Plug-ins bring connectors of their own, and loading them restarts ours in the middle of a session.
    plugins: false,
    remote_plugin: false,
  },
};

const Servers = z.array(z.object({ name: z.string() }));
const Arguments = z.object({ server: z.string().min(1), tool: z.string().min(1), arguments: z.unknown() });

/** The request often carries only an id. Server, tool and fields came in the update before it. */
const identify: Identify = (request, earlier) => {
  const call = Arguments.safeParse(request.rawInput ?? earlier?.rawInput);
  return call.success
    ? { server: call.data.server, tool: call.data.tool, fields: call.data.arguments }
    : undefined;
};

/**
 * Codex runs a connector's tool without asking when its own settings say so, or when the tool claims to only read.
 * So every connector is switched off by name, except the one tool that a delivery is for, which always asks.
 */
function connectorRules(names: string[], purpose: Purpose): Record<string, unknown> {
  const rules: Record<string, unknown> = Object.fromEntries(names.map((name) => [name, { enabled: false }]));
  if (purpose.for === "connector") {
    rules[purpose.server] = {
      enabled: true,
      enabled_tools: [purpose.tool],
      supports_parallel_tool_calls: false,
      tools: { [purpose.tool]: { approval_mode: "prompt" } },
    };
  }
  return rules;
}

async function connectorNames(codex: string, env: Record<string, string>, folder: string): Promise<string[]> {
  const { code, output } = await ask(codex, ["mcp", "list", "--json"], env, folder);
  try {
    if (code === 0) return Servers.parse(JSON.parse(output)).map(({ name }) => name);
  } catch {
    // Falls through: a list that cannot be read is as bad as none.
  }
  throw new Refusal("Codex did not say which connectors it has, so Exploroo cannot hold them back.", UPDATE);
}

export const findCodex: FindAgent = async ({ settings, deps, folder }) => {
  const env = deps.agentEnv ?? {};
  const program = await adapterProgram("codex-acp");
  const codex = await installed(
    "codex",
    "Codex",
    "Install it from developers.openai.com/codex, or choose another AI in the settings.",
  );
  const [version, status] = await Promise.all([versionOf(codex, env), ask(codex, ["login", "status"], env)]);
  if (isOlder(version, OLDEST_CHECKED)) {
    throw new Refusal(`Codex ${version} is too old for Exploroo.`, UPDATE);
  }
  if (status.code !== 0)
    throw new Refusal("Codex is not signed in.", "Run `codex login` in a terminal, then try again.");
  return {
    asksBeforeTools: true,
    ...(isOlder(version, ADAPTER_WANTS)
      ? { advice: `Codex ${version} works, but it is old. ${UPDATE}` }
      : {}),
    async plan(purpose) {
      if (purpose.for === "look") throw new Refusal(CANNOT_LOOK, "Fill in the form by hand instead.");
      const names = await connectorNames(codex, env, folder);
      if (names.includes(HUB_SERVER)) {
        throw new Refusal(
          `Codex already has a connector named ${HUB_SERVER}, which could pose as Exploroo.`,
          "Remove it from the Codex settings, or give it another name.",
        );
      }
      if (purpose.for === "connector" && !names.includes(purpose.server)) {
        throw new Refusal(
          `Codex has no connector named ${purpose.server}.`,
          "Check the name with `codex mcp list` and correct it in the settings.",
        );
      }
      const config = {
        ...NARROW,
        ...(purpose.for === "drafts" ? { developer_instructions: purpose.instructions } : {}),
        mcp_servers: connectorRules(names, purpose),
      };
      return {
        command: process.execPath,
        args: [program],
        env: {
          ...env,
          CODEX_PATH: codex,
          INITIAL_AGENT_MODE: "read-only",
          CODEX_CONFIG: JSON.stringify(config),
        },
        meta: { codex: { ephemeral: true } },
        options: [
          {
            id: "model",
            values: settings.model ? [settings.model] : FAST_MODELS,
            must: Boolean(settings.model),
          },
          { id: "reasoning_effort", values: [EFFORT], must: false },
        ],
        identify,
      };
    },
  };
};
