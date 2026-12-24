// Append-only JSON-lines log shared by the two MCP servers and the client.
import { appendFileSync, existsSync, readFileSync } from 'node:fs';

export function appendCall(file, tool, args) {
  appendFileSync(file, `${JSON.stringify({ at: Date.now(), tool, args })}\n`);
}

export function readCalls(file) {
  if (!existsSync(file)) return [];
  return readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
}
