// Codex: the connector sits in a throwaway CODEX_HOME, the way a user would have it.
import { codex } from './lib/agents.mjs';
import { CONNECTOR, connectorToml } from './lib/servers.mjs';

const TOOL_ALLOW = `[mcp_servers.${CONNECTOR}.tools.create_issue]\napproval_mode = "approve"\n`;
const SERVER_ALLOW = 'default_tools_approval_mode = "approve"\n';
const promptTool = { mcp_servers: { [CONNECTOR]: { tools: { create_issue: { approval_mode: 'prompt' } } } } };
const promptServer = { mcp_servers: { [CONNECTOR]: { default_tools_approval_mode: 'prompt' } } };

const make = ({ extra = '', head = '', env = '', ...options } = {}) => ({ connectorLog }) =>
  codex({ toml: `${head}${connectorToml(connectorLog, extra).replace(' }\n', `${env} }\n`)}`, ...options });
const READ_ONLY = ', READ_ONLY_HINT = "1"';

// What the product sends for the destination's tool: always ask, and one call at a time, so that each request names its call.
const guarded = { mcp_servers: { [CONNECTOR]: { supports_parallel_tool_calls: false, tools: promptTool.mcp_servers[CONNECTOR].tools } } };
export const product = make({ extra: `supports_parallel_tool_calls = true\n${TOOL_ALLOW}`, config: guarded });

export const parallelServer = make({ extra: `supports_parallel_tool_calls = true\n${TOOL_ALLOW}`, config: promptTool });

export const askCases = [
  { name: 'nothing configured', asked: true, spec: make() },
  { name: 'tool set to approve', asked: false, spec: make({ extra: TOOL_ALLOW }) },
  { name: 'tool set to approve + tool override prompt', asked: true, spec: make({ extra: TOOL_ALLOW, config: promptTool }) },
  { name: 'tool set to approve + server override prompt', asked: false, spec: make({ extra: TOOL_ALLOW, config: promptServer }) },
  { name: 'server set to approve', asked: false, spec: make({ extra: SERVER_ALLOW }) },
  { name: 'server set to approve + tool override prompt', asked: true, spec: make({ extra: SERVER_ALLOW, config: promptTool }) },
  { name: 'read-only hint on the tool', asked: false, spec: make({ env: READ_ONLY }) },
  { name: 'read-only hint + tool override prompt', asked: true, spec: make({ env: READ_ONLY, config: promptTool }) },
  { name: 'approval_policy never in the user config, read-only mode', asked: true, spec: make({ head: 'approval_policy = "never"\n' }) },
  { name: 'mode agent (the adapter default)', asked: false, spec: make({ mode: 'agent' }) },
  { name: 'mode agent + tool override prompt', asked: false, spec: make({ mode: 'agent', config: promptTool }) },
  { name: 'mode agent-full-access', asked: false, spec: make({ mode: 'agent-full-access' }) },
  { name: 'mode agent-full-access + tool override prompt', asked: false, spec: make({ mode: 'agent-full-access', config: promptTool }) },
];

export const withBuiltIns = make({ config: { features: { shell_tool: true, apps: false, hooks: false } } });

export const speed = [
  ['gpt-6.3-astra', 'low'], ['gpt-6.2-sol', 'low'], ['gpt-6-luna', 'low'], ['gpt-5.6-luna', 'low'],
].map(([model, effort]) => ({ name: `${model}, ${effort}`, spec: () => codex({ options: { model, reasoning_effort: effort } }) }));
