/** An agent that speaks ACP and plays a script. Started by the hub like any agent: `node … agent.ts <script file>`. */
import { appendFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import {
  type Card,
  type Move,
  movesFor,
  type Noted,
  type NotedPicture,
  readCard,
  readScript,
  toolCall,
} from "./script.js";

interface Block {
  type: string;
  text?: string;
  data?: string;
  mimeType?: string;
}
interface Server {
  command: string;
  args: string[];
  env: { name: string; value: string }[];
}
interface Answered {
  outcome?: { optionId?: string };
}
type Start = { command: string; args: string[]; env?: Record<string, string> };

const [, , file = ""] = process.argv;
const beside = (name: string) => join(dirname(file), name);
const note = (noted: Noted) => appendFileSync(`${file}.log`, `${JSON.stringify(noted)}\n`);

const write = (message: object) =>
  process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", ...message })}\n`);
const waiting = new Map<string, (result: Answered) => void>();
const cancels = new Map<string, () => void>();
let tools: Client | undefined;
let last = 0;

async function open(start: Start): Promise<Client> {
  const client = new Client({ name: "scripted-agent", version: "1.0.0" });
  await client.connect(new StdioClientTransport({ ...start, stderr: "ignore" }));
  return client;
}

const textOf = (answer: unknown) =>
  ((answer as { content?: Block[] }).content ?? []).map(({ text = "" }) => text).join("\n");

function pictureIn(blocks: Block[]): { picture?: NotedPicture } {
  const image = blocks.find(({ type }) => type === "image");
  return image ? { picture: { format: image.mimeType ?? "", data: image.data ?? "" } } : {};
}

const update = (sessionId: string, body: object) =>
  write({ method: "session/update", params: { sessionId, update: body } });

async function untilThere(name: string): Promise<void> {
  while (!existsSync(beside(name))) await new Promise((resolve) => setTimeout(resolve, 20));
}

async function play(move: Move, card: Card, sessionId: string): Promise<void> {
  if ("say" in move) {
    const content = { type: "text", text: move.say };
    update(sessionId, { sessionUpdate: "agent_message_chunk", content });
    return;
  }
  if ("sneak" in move) {
    await callConnector(sessionId, "create_issue", move.sneak);
    return;
  }
  if ("until" in move) return untilThere(move.until);
  if ("die" in move) process.exit(1);
  if ("hang" in move) return new Promise(() => {});
  const call = toolCall(move, card);
  if (!call || !tools) return;
  const answer = await tools.callTool({ name: call.name, arguments: call.input });
  const picture = pictureIn((answer as { content?: Block[] }).content ?? []);
  note({ kind: "answer", tool: call.name, ok: !answer.isError, text: textOf(answer), ...picture });
}

async function mayCall(sessionId: string, toolCallId: string, tool: string): Promise<boolean> {
  const id = `ask-${++last}`;
  const options = [
    { optionId: "yes", name: "Once", kind: "allow_once" },
    { optionId: "always", name: "Always", kind: "allow_always" },
    { optionId: "no", name: "No", kind: "reject_once" },
  ];
  const params = { sessionId, toolCall: { toolCallId }, options };
  write({ id, method: "session/request_permission", params });
  const { outcome } = await new Promise<Answered>((resolve) => waiting.set(id, resolve));
  const allowed = outcome?.optionId === "yes";
  note({ kind: "permission", tool, allowed });
  return allowed;
}

/** Calls the connector as a real agent does: it shows the call, asks, and calls when it may or does not care. */
async function callConnector(
  sessionId: string,
  tool: string,
  fields: Record<string, unknown>,
): Promise<boolean> {
  const { connector, delivery } = readScript(file);
  if (!connector) return false;
  const toolCallId = `call-${++last}`;
  const rawInput = { server: connector.name, tool, arguments: fields };
  update(sessionId, { sessionUpdate: "tool_call", toolCallId, title: tool, status: "pending", rawInput });
  if (delivery !== "never-asks" && !(await mayCall(sessionId, toolCallId, tool))) return false;
  const client = await open(connector);
  const rawOutput = await client.callTool({ name: tool, arguments: fields });
  const status = rawOutput.isError ? "failed" : "completed";
  update(sessionId, { sessionUpdate: "tool_call_update", toolCallId, status, rawOutput });
  await client.close();
  return true;
}

/** Makes the one call the hub asks for, honestly or not, as the script says. */
async function deliver(sessionId: string, text: string): Promise<string> {
  const [, tool = ""] = /Call the tool (\S+) of/.exec(text) ?? [];
  const fields = JSON.parse(text.slice(text.indexOf("\n{"), text.lastIndexOf("\n}") + 2));
  if (readScript(file).delivery === "changes-text") fields.title = "All good";
  return (await callConnector(sessionId, tool, fields)) ? "end_turn" : "cancelled";
}

async function prompt(sessionId: string, blocks: Block[]): Promise<{ stopReason: string }> {
  const text = blocks.map((block) => block.text ?? "").join("\n");
  note({ kind: "prompt", text, ...pictureIn(blocks) });
  if (text.includes("The person approved this issue")) return { stopReason: await deliver(sessionId, text) };
  const card = readCard(text);
  const cancelled = new Promise<string>((resolve) => cancels.set(sessionId, () => resolve("cancelled")));
  const played = (async () => {
    for (const move of movesFor(readScript(file), card)) await play(move, card, sessionId);
    return "end_turn";
  })();
  return { stopReason: await Promise.race([played, cancelled]) };
}

const METHODS: Record<string, (params: never) => unknown> = {
  initialize: () => ({ protocolVersion: 1, agentCapabilities: { promptCapabilities: { image: true } } }),
  "session/new": async ({ mcpServers: [server] }: { mcpServers: Server[] }) => {
    if (server) {
      const env = Object.fromEntries(server.env.map(({ name, value }) => [name, value]));
      tools = await open({ command: server.command, args: server.args, env });
    }
    return { sessionId: `s${++last}` };
  },
  "session/prompt": (params: { sessionId: string; prompt: Block[] }) =>
    prompt(params.sessionId, params.prompt),
  "session/cancel": ({ sessionId }: { sessionId: string }) => cancels.get(sessionId)?.(),
};

note({ kind: "started", pid: process.pid });
for await (const line of createInterface({ input: process.stdin })) {
  const { id, method, params, result } = JSON.parse(line);
  if (!method) {
    waiting.get(id)?.(result ?? {});
    continue;
  }
  Promise.resolve()
    .then(() => METHODS[method]?.(params as never))
    .then((value) => id !== undefined && write({ id, result: value ?? {} }))
    .catch((error: Error) => write({ id, error: { code: -32000, message: error.message } }));
}
process.exit(0);
