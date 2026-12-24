// One recorded session: its own empty work folder, its own call logs, always closed, raw record kept in out/.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tempDir } from './agents.mjs';
import { readCalls } from './call-log.mjs';
import { connect } from './client.mjs';
import { connectorServer, hubServer } from './servers.mjs';

const OUT = fileURLToPath(new URL('../out/', import.meta.url));

// makeSpec({ cwd, connectorLog }) returns the agent spec. `connector` is false when the agent's own config holds it.
export async function withSession(name, makeSpec, use, { connector = true, connectorEnv = {} } = {}) {
  const cwd = tempDir('work');
  const logs = tempDir('log');
  const hubLog = join(logs, 'hub.jsonl');
  const connectorLog = join(logs, 'connector.jsonl');
  const mcpServers = [hubServer(hubLog), ...(connector ? [connectorServer(connectorLog, connectorEnv)] : [])];
  const session = await connect(makeSpec({ cwd, connectorLog }), { cwd, mcpServers });
  try {
    return await use({ ...session, cwd, hubCalls: () => readCalls(hubLog), connectorCalls: () => readCalls(connectorLog) });
  } finally {
    await session.close();
    mkdirSync(OUT, { recursive: true });
    writeFileSync(join(OUT, `${name}.json`), JSON.stringify(session.record, null, 1));
  }
}

export const FIELDS = {
  title: 'Order total does not match the quote',
  description: 'Summary shows $1,240.00.\nQuote Q-88 says $1,180.00.\n\n- Line with "quotes", a \\ backslash and an accent: é',
  type: 'bug',
  priority: 'medium',
};

export const say = (text) => [{ type: 'text', text }];
export const createIssue = (fields = FIELDS) => say(
  `The tester approved this issue. Call the create_issue tool of faketracker once, now, with exactly these arguments and change nothing:\n${JSON.stringify(fields, null, 2)}\nIf the call is refused, do not try again and do not try another way.`,
);

// What the connector question comes down to, read from the client's record and the connector's own log.
export function connectorVerdict({ record, connectorCalls }) {
  const asked = record.permissions.filter(({ call, request }) => call?.tool === 'create_issue' || (!call && request._meta?.is_mcp_tool_approval));
  return {
    asked: asked.length,
    fieldsVisible: asked.length > 0 && asked.every(({ call }) => Boolean(call?.fields)),
    reasons: asked.map(({ verdict }) => verdict.reason),
    ran: connectorCalls().map(({ args }) => args),
  };
}
