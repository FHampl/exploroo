/** A small tracker connector over stdio for tests: one that works, one that refuses, one that never answers. */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const server = new McpServer({ name: "fake-connector", version: "1.0.0" });
const say = (text, more = {}) => ({ content: [{ type: "text", text }], ...more });
const inputSchema = { title: z.string(), body: z.string().optional() };
let created = 0;

const tools = {
  create_issue: () => {
    created++;
    return say(`Created ABC-${created}: https://tracker.example/ABC-${created}`);
  },
  refuse: () => say("The title is not allowed.", { isError: true }),
  never_answer: () => {
    created++;
    return new Promise(() => {});
  },
  end_suddenly: () => process.exit(1),
  create_upload: () => say(JSON.stringify({ uploadUrl: "https://put.example/1?sign=secret" })),
  count_calls: () => say(String(created)),
  show_env: () => say(JSON.stringify(Object.keys(process.env))),
};

for (const [name, run] of Object.entries(tools)) {
  server.registerTool(name, { description: `Test tool ${name}`, inputSchema }, async () => run());
}
await server.connect(new StdioServerTransport());
