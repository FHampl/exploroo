/** Runs as its own small process: hands the agent's tool calls to the hub and the answers back. Decides nothing. */
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  type CallToolResult,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { joinLocalSocket, type LocalLine } from "../platform/local-socket.js";
import { Answer, Offer } from "./bridge-messages.js";

const { EXPLOROO_SOCKET: address = "", EXPLOROO_TOKENS: tokens = "" } = process.env;

/** An agent that restarts this process gives it the same tokens again, and the used ones are refused. */
async function join([token = "", ...others]: string[]): Promise<LocalLine> {
  try {
    return await joinLocalSocket(address, token);
  } catch (error) {
    if (others.length === 0) throw error;
    return join(others);
  }
}

const line = await join(tokens.split(","));
void line.closed.then(() => process.exit(0));

const waiting = new Map<number, (answer: Answer) => void>();
let last = 0;

const offer = await new Promise<Offer>((resolve) => {
  line.onMessage((message) => {
    const answer = Answer.safeParse(message);
    if (!answer.success) return resolve(Offer.parse(message));
    waiting.get(answer.data.id)?.(answer.data);
    waiting.delete(answer.data.id);
  });
});

function asResult({ ok, text, picture }: Answer): CallToolResult {
  const image = picture ? [{ type: "image" as const, data: picture.data, mimeType: picture.format }] : [];
  return { content: [{ type: "text", text }, ...image], isError: !ok };
}

const server = new Server({ name: "exploroo", version: "0.1.0" }, { capabilities: { tools: {} } });
server.setRequestHandler(ListToolsRequestSchema, () => ({ tools: offer.tools }));
server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
  const id = ++last;
  const answer = new Promise<Answer>((resolve) => waiting.set(id, resolve));
  await line.send({ id, name: params.name, input: params.arguments ?? {} });
  return asResult(await answer);
});
server.onclose = () => process.exit(0);
process.stdin.once("end", () => process.exit(0));
await server.connect(new StdioServerTransport());
