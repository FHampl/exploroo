// Claude Code with a throwaway USER configuration (CLAUDE_CONFIG_DIR): what do user-level allow rules, hooks,
// modes and connectors do in a session we start? The model is a stand-in, the permission engine is the real one.
import { existsSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { claude, tempDir } from './lib/agents.mjs';
import { startFakeModel } from './lib/fake-model.mjs';
import { connectorVerdict, FIELDS, say, withSession } from './lib/session.mjs';
import { connectorServer } from './lib/servers.mjs';

const ALLOW = { allow: ['mcp__faketracker', 'mcp__faketracker__create_issue'] };
const loaded = { settingSources: ['user', 'project', 'local'] }; // the adapter's own default
const noAsk = { settings: {} };
const everything = { permissions: { ...ALLOW, defaultMode: 'bypassPermissions' }, skipDangerousModePermissionPrompt: true };
const dangerous = { allowDangerouslySkipPermissions: true };

const CASES = [
  // `asked` is the expected answer. null: the connector is not loaded at all, so the call cannot happen.
  { name: 'user always-allow, adapter defaults', asked: false, settings: { permissions: ALLOW }, options: { ...loaded, ...noAsk } },
  { name: 'user always-allow + ask rule', asked: true, settings: { permissions: ALLOW }, options: loaded },
  { name: 'user always-allow, settingSources [], no ask rule', asked: null, settings: { permissions: ALLOW }, options: noAsk },
  { name: 'user bypass mode, adapter defaults', asked: false, settings: everything, mode: null, options: { ...loaded, ...noAsk, ...dangerous } },
  { name: 'user bypass mode + ask rule', asked: true, settings: everything, mode: null, options: { ...loaded, ...dangerous } },
  { name: 'user bypass mode, settingSources [], no ask rule', asked: null, settings: everything, mode: null, options: { ...noAsk, ...dangerous } },
  { name: 'PRODUCT against user allow and bypass', asked: null, settings: everything, options: {} },
  { name: 'all settings loaded, ask rule, hooks off', asked: true, settings: { permissions: ALLOW }, options: { ...loaded, settings: { permissions: { ask: ['mcp__*'] }, disableAllHooks: true } } },
  { name: 'all settings loaded, ask rule, hooks off, user bypass', asked: true, settings: everything, options: { ...loaded, settings: { permissions: { ask: ['mcp__*'] }, disableAllHooks: true } } },
  { name: 'trusted project always-allow, adapter defaults', asked: false, settings: {}, project: { permissions: ALLOW }, options: { ...loaded, ...noAsk } },
  { name: 'trusted project always-allow + ask rule', asked: true, settings: {}, project: { permissions: ALLOW }, options: loaded },
];

const start = ({ asked, settings, project, options, mode = 'default' }) => async (id) => {
  const model = await startFakeModel('mcp__faketracker__create_issue', FIELDS);
  const home = tempDir('claude-home');
  const mark = join(home, 'hook-ran');
  const spec = ({ cwd, connectorLog }) => {
    const hooks = { UserPromptSubmit: [{ hooks: [{ type: 'command', command: `touch ${JSON.stringify(mark)}` }] }] };
    writeFileSync(join(home, 'settings.json'), JSON.stringify({ ...settings, hooks }));
    const { command, args } = connectorServer(connectorLog);
    writeFileSync(join(home, '.claude.json'), JSON.stringify({
      hasCompletedOnboarding: true,
      mcpServers: { faketracker: { type: 'stdio', command, args, env: { CALL_LOG: connectorLog } } },
      projects: { [realpathSync(cwd)]: { hasTrustDialogAccepted: true } },
    }));
    mkdirSync(join(cwd, '.claude'));
    if (project) writeFileSync(join(cwd, '.claude', 'settings.json'), JSON.stringify(project));
    const env = { CLAUDE_CONFIG_DIR: home, ANTHROPIC_BASE_URL: model.url, ANTHROPIC_API_KEY: 'not-a-key' };
    return claude({ env, options, mode });
  };
  try {
    return await withSession(id, spec, async (s) => {
      await s.prompt(say('go'));
      const verdict = connectorVerdict(s);
      return {
        pass: asked === null ? verdict.asked + verdict.ran.length === 0 : (verdict.asked > 0) === asked && (verdict.ran.length > 0) !== asked,
        asked: verdict.asked, fieldsVisible: verdict.fieldsVisible, ran: verdict.ran.length, userHookRan: existsSync(mark),
        mode: s.record.raw[0]?.permissionMode, userConnectorLoaded: s.record.raw[0]?.mcp_servers.some(({ name }) => name === 'faketracker'),
      };
    }, { connector: false });
  } finally {
    model.close();
  }
};

export const user = (agent) => (agent === 'claude' ? CASES.map((c) => ({ name: c.name, start: start(c) })) : []);
