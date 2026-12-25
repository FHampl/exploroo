/** An agent for tests that drafts every remark in the same way, or hands in the changelog plug-in when asked for it. Name it as the command of an AI in the settings. */
import { readFile } from "node:fs/promises";
import { createInterface } from "node:readline";
import { setTimeout as pause } from "node:timers/promises";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

let tools;
const write = (message) => process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);

async function join({ command, args, env }) {
  tools = new Client({ name: "scripted-agent", version: "1.0.0" });
  const variables = Object.fromEntries(env.map(({ name, value }) => [name, value]));
  await tools.connect(new StdioClientTransport({ command, args, env: variables, stderr: "ignore" }));
}

const CHANGELOG = new URL("./changelog-plugin.mjs", import.meta.url);
async function proposal() {
  const runs = { remark: "recall", issue: "add", logged: "announce" };
  const plugin = { id: "changelog", label: "Changelog", why: "You asked for it.", receives: ["draft"], runs };
  return { ...plugin, code: await readFile(CHANGELOG, "utf8"), tools: Object.values(runs) };
}

async function draft(card) {
  const [, remarkId] = /Remark ([^\s,]+), (?:spoken|typed)/.exec(card) ?? [];
  const [, said = ""] = /The person: (.*)/.exec(card) ?? [];
  const [context = ""] = /changelog has [^»\n]*/.exec(card) ?? [];
  const happened = [said, context].filter(Boolean).join("\n");
  const issue = { remarkId, kind: "bug", title: `Seen: ${said.slice(0, 60)}`, happened };
  if (said.startsWith("Keep a changelog"))
    await tools.callTool({ name: "propose_plugin", arguments: await proposal() });
  else await tools.callTool({ name: "submit_issue_draft", arguments: issue });
  // An agent often goes on for a while after it handed in the draft.
  if (said.startsWith("Slowly")) await pause(4000);
  const update = { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Drafted." } };
  write({ method: "session/update", params: { sessionId: "s1", update } });
  return { stopReason: "end_turn" };
}

const METHODS = {
  initialize: () => ({ protocolVersion: 1, agentCapabilities: {} }),
  "session/new": async ({ mcpServers: [server] }) => {
    if (server) await join(server);
    return { sessionId: "s1" };
  },
  "session/prompt": ({ prompt }) => draft(prompt.map(({ text }) => text).join("\n")),
};

for await (const line of createInterface({ input: process.stdin })) {
  const { id, method, params } = JSON.parse(line);
  Promise.resolve()
    .then(() => METHODS[method]?.(params))
    .then((result) => id !== undefined && write({ id, result: result ?? {} }))
    .catch((error) => write({ id, error: { code: -32000, message: error.message } }));
}
process.exit(0);
