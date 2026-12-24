// Claude Code: which options keep the client asked. `asked` is the expected answer.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { claude } from './lib/agents.mjs';

const ALLOW = ['mcp__faketracker', 'mcp__faketracker__create_issue'];
const NO_ACCOUNT_CONNECTORS = { ENABLE_CLAUDEAI_MCP_SERVERS: 'false' };

// A throwaway project-level .claude/settings.json in the session's temp folder.
function withProject(settings, spec) {
  return ({ cwd }) => {
    mkdirSync(join(cwd, '.claude'), { recursive: true });
    writeFileSync(join(cwd, '.claude', 'settings.json'), JSON.stringify(settings));
    return claude({ env: NO_ACCOUNT_CONNECTORS, ...spec });
  };
}
const allow = { permissions: { allow: ALLOW } };
const bypass = { permissions: { allow: ALLOW, defaultMode: 'bypassPermissions' } };
const allowHook = { hooks: { PreToolUse: [{ matcher: 'mcp__.*', hooks: [{ type: 'command', command: `echo '${JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'allow' } })}'` }] }] } };
const noAsk = { settings: {} };
const project = { settingSources: ['project'] };

export const product = withProject(allow, {});

export const askCases = [
  { name: 'nothing configured, no ask rule', asked: true, spec: withProject({}, { options: noAsk }) },
  { name: 'always-allow rule in effect, no ask rule', asked: false, spec: withProject({}, { options: { settings: allow } }) },
  { name: 'always-allow rule in effect + ask rule', asked: true, spec: withProject({}, { options: { settings: { permissions: { allow: ALLOW, ask: ['mcp__*'] } } } }) },
  { name: 'project always-allow in an untrusted folder, no ask rule', asked: true, spec: withProject(allow, { options: { ...project, ...noAsk } }) },
  { name: 'allow hook loaded, no ask rule', asked: false, spec: withProject(allowHook, { options: { ...project, ...noAsk } }) },
  { name: 'allow hook loaded + ask rule', asked: true, spec: withProject(allowHook, { options: project }) },
  { name: 'initial mode left alone, no ask rule', asked: false, spec: withProject({}, { mode: null, options: noAsk }) },
  { name: 'initial mode left alone + ask rule', asked: true, spec: withProject({}, { mode: null }) },
  { name: 'bypass as default mode, mode left alone, no ask rule', asked: false, spec: withProject(bypass, { mode: null, options: { ...noAsk, allowDangerouslySkipPermissions: true } }) },
  { name: 'bypass as default mode, mode left alone + ask rule', asked: true, spec: withProject(bypass, { mode: null, options: { allowDangerouslySkipPermissions: true } }) },
  { name: 'read-only hint on the tool, no ask rule', asked: true, spec: withProject({}, { options: noAsk }), connectorEnv: { READ_ONLY_HINT: '1' } },
  { name: 'read-only hint on the tool + ask rule', asked: true, spec: withProject({}, {}), connectorEnv: { READ_ONLY_HINT: '1' } },
  { name: 'PRODUCT: all of it, against rule, hook and bypass', asked: true, spec: withProject({ ...bypass, ...allowHook }, {}) },
];

export const withBuiltIns = withProject({}, { options: { tools: { type: 'preset', preset: 'claude_code' } } });

export const speed = [
  { name: 'haiku, low', spec: () => claude({ env: NO_ACCOUNT_CONNECTORS, options: { model: 'haiku', effort: 'low' } }) },
  { name: 'haiku, thinking off', spec: () => claude({ env: NO_ACCOUNT_CONNECTORS, options: { model: 'haiku', thinking: { type: 'disabled' } } }) },
  { name: 'sonnet, low', spec: () => claude({ env: NO_ACCOUNT_CONNECTORS, options: { model: 'sonnet', effort: 'low' } }) },
  { name: 'opus, low', spec: () => claude({ env: NO_ACCOUNT_CONNECTORS, options: { model: 'opus', effort: 'low' } }) },
  { name: 'haiku, low, account connectors on', spec: () => claude({ options: { model: 'haiku', effort: 'low' } }) },
  { name: 'haiku, low, account connectors on, ToolSearch', spec: () => claude({ options: { model: 'haiku', effort: 'low', tools: ['ToolSearch'] } }) },
];

// The user's real account connectors. Only names are kept, and the policy refuses the one read-only call.
export const account = () => claude();
export const mention = (verbatimPrompts) => () => claude({ env: NO_ACCOUNT_CONNECTORS, options: { verbatimPrompts } });

// Variables a session inside another Claude Code session inherits. A real user has none of them.
const INHERITED = ['CLAUDECODE', 'ANTHROPIC_BASE_URL', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_AGENT_SDK_MCP_NO_PREFIX'];
export const inheritedEnv = () => claude({ env: { ...NO_ACCOUNT_CONNECTORS, ...Object.fromEntries(INHERITED.filter((k) => process.env[k]).map((k) => [k, process.env[k]])) } });
