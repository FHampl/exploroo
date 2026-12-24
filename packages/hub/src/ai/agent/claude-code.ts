/** Claude Code: found, checked and started with exactly the options that passed the permission matrix. */
import { z } from "zod";
import { Refusal } from "../../platform/index.js";
import { adapterProgram, ask, installed, isOlder, versionOf } from "./installed.js";
import type { FindAgent, Purpose } from "./kind.js";
import type { Identify } from "./tool-calls.js";

/** The first version that takes a session's tools and settings the way the adapter sends them. */
const OLDEST = "2.1.327";
const FAST_MODEL = "sonnet";
const EFFORT = "low";

/** An ask rule beats every allow rule, whoever wrote it. */
const ALWAYS_ASK = { permissions: { ask: ["mcp__*"] } };

const NARROW = {
  /** No built-in tools: no shell, no files, no web. */
  tools: [],
  allowDangerouslySkipPermissions: false,
  /** Page text such as "@/some/file" or "/compact" stays text. */
  verbatimPrompts: true,
  persistSession: false,
};

function optionsFor(purpose: Purpose) {
  if (purpose.for === "drafts") return { ...NARROW, settingSources: [], settings: ALWAYS_ASK };
  // Connectors the person added live in their settings, so these are loaded, with their hooks off.
  const settings = { ...ALWAYS_ASK, disableAllHooks: true };
  return { ...NARROW, settingSources: ["user", "project", "local"], settings };
}

/** Claude Code writes a connector's name into its tool names with everything unusual replaced. */
const inToolNames = (server: string) => server.replace(/[^A-Za-z0-9_-]/g, "_");

const Meta = z.object({
  toolName: z.string(),
  mcpServer: z.object({ name: z.string() }).optional().catch(undefined),
});

/** The connector's own name comes beside the tool name, because the tool name holds only a simplified form. */
function splitName({ toolName, mcpServer }: z.infer<typeof Meta>): { server: string; tool: string } {
  const prefix = mcpServer && `mcp__${inToolNames(mcpServer.name)}__`;
  if (prefix && toolName.startsWith(prefix))
    return { server: mcpServer.name, tool: toolName.slice(prefix.length) };
  const [, server, tool] = /^mcp__(.+?)__(.+)$/.exec(toolName) ?? [];
  return server && tool ? { server, tool } : { server: "built-in", tool: toolName };
}

/** `wanted` is the connector's name in the settings, which a person may have copied in either form. */
function identifyFor(wanted?: string): Identify {
  return (request, earlier) => {
    const meta = Meta.safeParse(request._meta?.claudeCode ?? earlier?._meta?.claudeCode);
    if (!meta.success) return undefined;
    const { server, tool } = splitName(meta.data);
    const same = wanted !== undefined && inToolNames(wanted) === inToolNames(server);
    return { server: same ? wanted : server, tool, fields: request.rawInput ?? earlier?.rawInput };
  };
}

function isSignedIn(output: string): boolean {
  try {
    return (JSON.parse(output) as { loggedIn?: unknown }).loggedIn !== false;
  } catch {
    // An unknown answer is no reason to stop. The session itself says it when the sign-in is missing.
    return true;
  }
}

export const findClaudeCode: FindAgent = async ({ settings, deps }) => {
  const env = deps.agentEnv ?? {};
  const program = await adapterProgram("claude-agent-acp");
  const claude = await installed(
    "claude",
    "Claude Code",
    "Install it from claude.com/claude-code, or choose another AI in the settings.",
  );
  const [version, status] = await Promise.all([
    versionOf(claude, env),
    ask(claude, ["auth", "status"], env).catch(() => ({ output: "" })),
  ]);
  if (isOlder(version, OLDEST)) {
    throw new Refusal(
      `Claude Code ${version} is too old for Exploroo.`,
      "Run `claude update`, then try again.",
    );
  }
  if (!isSignedIn(status.output)) {
    throw new Refusal(
      "Claude Code is not signed in.",
      "Run `claude` in a terminal and sign in, then try again.",
    );
  }
  return {
    asksBeforeTools: true,
    async plan(purpose) {
      const options = { ...optionsFor(purpose), model: settings.model ?? FAST_MODEL, effort: EFFORT };
      const drafting = purpose.for === "drafts";
      return {
        command: process.execPath,
        args: [program],
        env: {
          ...env,
          CLAUDE_CODE_EXECUTABLE: claude,
          // Drafting needs none of the account's connectors, and starts faster without them.
          ...(drafting ? { ENABLE_CLAUDEAI_MCP_SERVERS: "false" } : {}),
        },
        meta: { ...(drafting ? { systemPrompt: purpose.instructions } : {}), claudeCode: { options } },
        mode: "default",
        options: [],
        identify: drafting ? identifyFor() : identifyFor(purpose.server),
      };
    },
  };
};
