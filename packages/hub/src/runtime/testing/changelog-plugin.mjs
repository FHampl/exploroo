/** A plug-in as the AI would hand it in: it keeps a changelog, and tells with each remark what it was handed. */
import { createInterface } from "node:readline";

const entries = [];
const calls = [];
const tools = {
  recall: () => `changelog has ${entries.length}; calls ${calls.join(" ")}`,
  add({ draft }) {
    entries.push(draft?.text?.title ?? "untitled");
    return `Added to the changelog: https://changelog.test/${entries.length}`;
  },
  announce: () => "Noted.",
};
const schema = { type: "object" };

function answer(method, params) {
  if (method === "initialize") {
    const serverInfo = { name: "changelog", version: "1.0.0" };
    return { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo };
  }
  if (method === "tools/list")
    return { tools: Object.keys(tools).map((name) => ({ name, inputSchema: schema })) };
  const { name, arguments: handed = {} } = params;
  const more = JSON.stringify(handed).includes("MARKED-TROUBLE") ? " with trouble" : "";
  calls.push(`${name}(${Object.keys(handed).join(",")})${more}`);
  return { content: [{ type: "text", text: tools[name](handed) }] };
}

for await (const line of createInterface({ input: process.stdin })) {
  const { id, method, params } = JSON.parse(line);
  if (id === undefined) continue;
  process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id, result: answer(method, params) })}\n`);
}
