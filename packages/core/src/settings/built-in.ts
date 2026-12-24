/** The AIs and destinations Exploroo knows without any setup. Tune commands and model ids here. */
import type { AiSettings, DestinationSettings } from "@exploroo/protocol";

const CLAUDE_MODEL = "claude-sonnet-5-6";
const GPT_MODEL = "gpt-6.2-sol";
const GROK_MODEL = "grok-4.7";

/** How each agent is started to speak ACP. */
const CLAUDE_CODE = { command: "claude-agent-acp", args: [] };
const CODEX = { command: "codex-acp", args: [] };
const GROK_BUILD = { command: "grok", args: ["agent", "stdio"] };

export const BUILT_IN_AIS: Readonly<Record<string, AiSettings>> = {
  "claude-code": { via: "agent", label: "Claude Code", ...CLAUDE_CODE },
  codex: { via: "agent", label: "Codex", ...CODEX },
  grok: { via: "agent", label: "Grok Build", ...GROK_BUILD },
  claude: { via: "api", label: "Claude", provider: "anthropic", model: CLAUDE_MODEL },
  gpt: { via: "api", label: "GPT", provider: "openai", model: GPT_MODEL },
  "grok-api": { via: "api", label: "Grok", provider: "xai", model: GROK_MODEL },
};

export const BUILT_IN_DESTINATIONS: Readonly<Record<string, DestinationSettings>> = {
  markdown: { kind: "file", label: "Markdown file", path: "exploroo-issues.md", approval: true },
  report: { kind: "report", label: "Session report", folder: "exploroo-reports", approval: true },
};
