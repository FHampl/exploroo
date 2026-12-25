/** A stand-in for a model over an API: answers like the Messages API, streams, plays the same script, costs nothing. */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { movesFor, readCard, type Script, toolCall } from "./script.js";

interface Asked {
  model: string;
  system: unknown;
  tools: { name: string }[];
  messages: { role: string; content: string | { type: string; text?: string }[] }[];
}

export interface ScriptedModel {
  address: string;
  /** Every request body, for checks on what left the hub. */
  readonly asked: Asked[];
  script: Script;
  /** Answers every request with this status until it is taken away. */
  failsWith: number | undefined;
  close(): Promise<void>;
}

type Block = { type: "text"; text: string } | { type: "tool_use"; id: string; name: string; input: object };

const textIn = (content: Asked["messages"][number]["content"]) =>
  typeof content === "string" ? content : content.map(({ text = "" }) => text).join("\n");

function blocksFor(script: Script, { messages }: Asked): Block[] {
  const last = messages.at(-1);
  const isAnswer = Array.isArray(last?.content) && last.content.some(({ type }) => type === "tool_result");
  if (!last || isAnswer) return [];
  // Earlier remarks stand before the new one in the same message.
  const text = textIn(last.content);
  const card = readCard(text.slice(Math.max(0, text.lastIndexOf("\nRemark ") + 1)));
  return movesFor(script, card).flatMap((move, at): Block[] => {
    if ("say" in move) return [{ type: "text", text: move.say }];
    const call = toolCall(move, card);
    return call ? [{ type: "tool_use", id: `use-${messages.length}-${at}`, ...call }] : [];
  });
}

const USAGE = { input_tokens: 1, output_tokens: 1 };

function stream(response: ServerResponse, model: string, blocks: Block[]): void {
  const send = (type: string, body: object) =>
    response.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...body })}\n\n`);
  response.writeHead(200, { "content-type": "text/event-stream" });
  const open = { id: "msg_1", type: "message", role: "assistant", content: [], stop_reason: null };
  send("message_start", { message: { ...open, model, stop_sequence: null, usage: USAGE } });
  for (const [index, block] of blocks.entries()) {
    const isText = block.type === "text";
    const empty = isText ? { type: "text", text: "" } : { ...block, input: {} };
    send("content_block_start", { index, content_block: empty });
    const delta = isText
      ? { type: "text_delta", text: block.text }
      : { type: "input_json_delta", partial_json: JSON.stringify(block.input) };
    send("content_block_delta", { index, delta });
    send("content_block_stop", { index });
  }
  const stop_reason = blocks.some(({ type }) => type === "tool_use") ? "tool_use" : "end_turn";
  send("message_delta", { delta: { stop_reason, stop_sequence: null }, usage: USAGE });
  send("message_stop", {});
  response.end();
}

async function bodyOf(request: IncomingMessage): Promise<string> {
  let body = "";
  for await (const part of request) body += String(part);
  return body;
}

const sendJson = (response: ServerResponse, status: number, body: object) =>
  void response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));

export async function startScriptedModel(script: Script): Promise<ScriptedModel> {
  const server = createServer(async (request, response) => {
    if (model.failsWith) {
      const error = { type: "api_error", message: "scripted" };
      return sendJson(response, model.failsWith, { type: "error", error });
    }
    if (request.method === "GET") return sendJson(response, 200, { id: "scripted", type: "model" });
    const body: Asked = JSON.parse(await bodyOf(request));
    model.asked.push(body);
    stream(response, body.model, blocksFor(model.script, body));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  const model: ScriptedModel = {
    address: `http://127.0.0.1:${port}`,
    asked: [],
    script,
    failsWith: undefined,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
  return model;
}
