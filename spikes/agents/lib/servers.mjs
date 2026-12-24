// The MCP servers that a session gets, in the shape of ACP's session/new.
import { fileURLToPath } from 'node:url';

const path = (file) => fileURLToPath(new URL(`../${file}`, import.meta.url));
const stdio = (name, file, env) => ({
  name, command: process.execPath, args: [path(file)], env: Object.entries(env).map(([key, value]) => ({ name: key, value })),
});

export const CONNECTOR = 'faketracker';
export const hubServer = (log) => stdio('exploroo', 'hub-mcp.mjs', { CALL_LOG: log });
export const connectorServer = (log, env = {}) => stdio(CONNECTOR, 'connector-mcp.mjs', { CALL_LOG: log, ...env });
export const servers = (log, env) => [hubServer(log), connectorServer(log, env)];

// The same connector as the user would have it in Codex's config.toml. `extra` holds approval settings.
export const connectorToml = (log, extra = '') => `[mcp_servers.${CONNECTOR}]
command = ${JSON.stringify(process.execPath)}
args = [${JSON.stringify(path('connector-mcp.mjs'))}]
env = { CALL_LOG = ${JSON.stringify(log)} }
${extra}`;
