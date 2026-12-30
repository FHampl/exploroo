/** A scripted ACP agent for tests. The words of the prompt say what it does, and how it behaves comes as argument. */
import { createInterface } from "node:readline";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const behaviour = process.argv[2] ?? "good";
const waiting = new Map();
let bridge;
let client;
let cancelled = () => {};
let last = 0;
let looks = 0;

const write = (message) => process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
const update = (body) => write({ method: "session/update", params: { sessionId: "s1", update: body } });
const say = (text) => update({ sessionUpdate: "agent_message_chunk", content: { type: "text", text } });

function ask(params) {
  const id = `q${++last}`;
  write({ id, method: "session/request_permission", params: { sessionId: "s1", ...params } });
  return new Promise((resolve) => waiting.set(id, resolve));
}

async function joinBridge() {
  client = new Client({ name: "fake-agent", version: "1.0.0" });
  await client.connect(new StdioClientTransport({ ...bridge, stderr: "ignore" }));
}

/** Asks as Codex does: the fields come in an update, and the request holds little more than the id. */
async function askFor(server, tool, fields) {
  const toolCallId = `t${++last}`;
  const rawInput = behaviour === "hidden" ? undefined : { server, tool, arguments: fields };
  update({ sessionUpdate: "tool_call", toolCallId, title: "A tool", status: "pending", rawInput });
  const options = [
    { optionId: "always", name: "Always", kind: "allow_always" },
    { optionId: "yes", name: "Once", kind: "allow_once" },
    { optionId: "no", name: "No", kind: "reject_once" },
  ];
  const { outcome } = await ask({ toolCall: { toolCallId }, options });
  say(`[${outcome.optionId}]`);
  return { toolCallId, allowed: outcome.optionId === "yes" };
}

async function deliver(text) {
  const fields = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
  if (behaviour === "changed") fields.title = "Something else";
  const { toolCallId, allowed } = await askFor("tracker", "create_issue", fields);
  if (!allowed) return "cancelled";
  if (behaviour === "lost") process.exit(1);
  const failed = behaviour === "failing";
  const said = failed ? "Priority high is not allowed." : "Created FAKE-1: https://tracker.invalid/FAKE-1";
  const rawOutput = { content: [{ type: "text", text: said }] };
  update({
    sessionUpdate: "tool_call_update",
    toolCallId,
    status: failed ? "failed" : "completed",
    rawOutput,
  });
  return "end_turn";
}

const TOOL = {
  tool: "create_issue",
  inputSchema: { type: "object", properties: { title: { type: "string" } }, required: ["title"] },
  help: { title: "What it is called." },
};

/** Tells about the tools of a connector, as asked, after what its behaviour does first. */
async function look() {
  looks += 1;
  if (behaviour === "looks-calls") await askFor("tracker", "create_issue", { title: "Just trying" });
  if (behaviour === "looks-late" && looks === 1) say('{"none": "no connector"}');
  else if (behaviour === "looks-odd") say(JSON.stringify({ ...TOOL, help: ["not", "as", "asked"] }));
  else if (behaviour === "looks-none") say('{"none": "no such tool"}');
  else say(`Here it is: ${JSON.stringify(TOOL)}`);
  return "end_turn";
}

/** The tool that changes what the one above made. */
async function lookBeside() {
  if (behaviour === "looks-calls") await askFor("tracker", "update_issue", { id: "1", title: "Just trying" });
  const inputSchema = { type: "object", properties: { id: { type: "string" } }, required: ["id"] };
  say(
    behaviour === "looks-none"
      ? '{"none": "no such tool"}'
      : JSON.stringify({ tool: "update_issue", inputSchema }),
  );
  return "end_turn";
}

/** The two tools that bring a file to an issue. */
function lookForUpload() {
  const inputSchema = { type: "object", properties: { filename: { type: "string" } } };
  const pair = {
    start: { tool: "create_upload", inputSchema },
    finish: { tool: "add_attachments", inputSchema },
  };
  say(behaviour === "looks-none" ? '{"none": "no such tool"}' : JSON.stringify(pair));
  return "end_turn";
}

/** Looks one thing up, tries to create something, and says how the person logs issues, with one odd entry. */
async function learn(text) {
  const read = await askFor("tracker", "get_projects", {});
  const made = await askFor("tracker", "create_issue", { title: "Just trying" });
  const from = `${text.includes("Always project ORD") ? "a note" : "no note"}, ${read.allowed}, ${made.allowed}`;
  const known = [
    { field: "projectKey", name: "Project", from, value: { value: "ORD", words: "Orders" } },
    { odd: 1 },
  ];
  say(
    `I looked. ${JSON.stringify({ known, open: [{ field: "team", name: "Team", help: 5, options: "none" }] })}`,
  );
  return "end_turn";
}

async function prompt(text) {
  if (text.startsWith("Find out how this person logs")) return learn(text);
  if (text.includes("creates an issue. Which other one")) return lookBeside();
  if (text.includes("Some trackers take a file")) return lookForUpload();
  if (text.startsWith("Do not call any tool.")) return look();
  if (text.includes("The person approved this ")) return deliver(text);
  if (text.includes("DIE")) process.exit(1);
  if (text.includes("SHELL"))
    return (await askFor("built-in", "shell", { command: "ls" })).allowed ? "end_turn" : "cancelled";
  if (text.includes("WAIT")) {
    say("Thinking");
    await new Promise((resolve) => {
      cancelled = resolve;
    });
    return "cancelled";
  }
  if (text.includes("RESTART")) {
    await client.close();
    await joinBridge();
  }
  say(text.includes("Standing") ? "Read the rules. " : "I see it.");
  const answer = await client.callTool({ name: "ask_user", arguments: { remarkId: "r", question: text } });
  say(`Done: ${answer.content[0].text}`);
  return "end_turn";
}

const METHODS = {
  initialize: () => ({ protocolVersion: 1, agentCapabilities: {} }),
  "session/new": async ({ mcpServers: [server] }) => {
    if (behaviour === "signed-out") throw new Error("Authentication required");
    if (server) {
      const env = Object.fromEntries(server.env.map(({ name, value }) => [name, value]));
      bridge = { command: server.command, args: server.args, env };
      await joinBridge();
    }
    return { sessionId: "s1" };
  },
  "session/prompt": async (params) => ({
    stopReason: await prompt(params.prompt.map(({ text }) => text).join("\n")),
  }),
  "session/cancel": () => cancelled(),
};

for await (const line of createInterface({ input: process.stdin })) {
  const { id, method, params, result } = JSON.parse(line);
  if (!method) {
    waiting.get(id)?.(result);
    continue;
  }
  Promise.resolve()
    .then(() => METHODS[method]?.(params))
    .then((value) => id !== undefined && write({ id, result: value ?? {} }))
    .catch((error) => write({ id, error: { code: -32000, message: error.message } }));
}
