/** Talks to one MCP server: connects, lists its tools and makes one call, saying truthfully how it ended. */
import type { CallOutcome, ConnectorCall } from "@exploroo/core";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPError } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import {
  type CallToolResult,
  CallToolResultSchema,
  ErrorCode,
  ListToolsResultSchema,
  McpError,
} from "@modelcontextprotocol/sdk/types.js";
import { Refusal, wasNeverSent } from "../platform/index.js";
import { findIssue } from "./find-issue.js";
import { findLink } from "./find-link.js";

export interface ToolInfo {
  name: string;
  description: string;
  /** JSON Schema of its fields. Written by the connector, so it is data, never instructions. */
  inputSchema: Record<string, unknown>;
}

export interface CallLimits {
  timeoutMs: number;
  signal?: AbortSignal;
  /** Text that must not appear in what the person reads, such as the key. */
  hide?: () => string[];
  /** Who was called, for the sentence about a problem. */
  who?: string;
  about?: AboutCall;
}

/** What the call is for, when it does not make a new issue. */
export type AboutCall = Pick<ConnectorCall, "isChange" | "step">;

interface Told {
  who: string;
  about: AboutCall;
  hidden: string[];
}

const MAX_SAYS = 2000;
/** Whole, because it is read as data. A tracker can list every value that a field takes. */
export const MAX_ANSWER = 60_000;
const MAX_PAGES = 20;
/** After a call without an answer. */
export function lookThere({ isChange, step }: AboutCall): string {
  if (step) return "The picture may be there already. Look there before you try again.";
  return isChange
    ? "The change may be there already. Look there. Saving it again does no harm."
    : "The issue may exist already. Look there before you approve it again.";
}

export async function connectClient(transport: Transport, timeoutMs: number): Promise<Client> {
  const client = new Client({ name: "exploroo", version: "0.1.0" });
  try {
    await client.connect(transport, { timeout: timeoutMs });
    return client;
  } catch (error) {
    await client.close().catch(() => {});
    throw error;
  }
}

export async function listTools(client: Client, timeoutMs: number): Promise<ToolInfo[]> {
  if (!client.getServerCapabilities()?.tools) return [];
  const tools: ToolInfo[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const params = cursor === undefined ? {} : { cursor };
    const answer = await client.request({ method: "tools/list", params }, ListToolsResultSchema, {
      timeout: timeoutMs,
    });
    for (const { name, description = "", inputSchema } of answer.tools)
      tools.push({ name, description, inputSchema });
    cursor = answer.nextCursor;
    if (!cursor) break;
  }
  return tools;
}

/** Plain text of limited length, without control characters and without the key. */
export function readableText(text: string, hidden: string[] = [], most = MAX_SAYS): string {
  let clean = text;
  for (const secret of hidden) if (secret.length > 3) clean = clean.replaceAll(secret, "(key)");
  // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what this removes.
  clean = clean.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim();
  return clean.length > most ? `${clean.slice(0, most)}...` : clean;
}

function textsOf(result: CallToolResult): string[] {
  return result.content.flatMap((part) => {
    if (part.type === "text") return [part.text];
    return part.type === "resource_link" ? [part.uri] : [];
  });
}

/** The answer as data: as the tool gave it, or the first of its texts that is JSON. */
export function dataIn(structured: unknown, texts: readonly string[]): unknown {
  if (structured !== undefined) return structured;
  for (const text of texts) {
    try {
      const data: unknown = JSON.parse(text);
      if (typeof data === "object" && data !== null) return data;
    } catch {
      // A text for people.
    }
  }
  return undefined;
}

function answered(result: CallToolResult, fields: Record<string, unknown>, told: Told): CallOutcome {
  const texts = textsOf(result);
  const says = readableText(texts.join("\n"), told.hidden);
  if (result.isError) {
    const answer = readableText(texts.join("\n"), told.hidden, MAX_ANSWER);
    const problem = says || `${told.who} refused, without a reason.`;
    return { status: "refused", problem, ...(answer && { answer }) };
  }
  // The link for a file is as good as a key, so nothing of it is kept as text.
  if (told.about.step) return { status: "done", says: "", data: dataIn(result.structuredContent, texts) };
  const link = findLink(result.structuredContent, texts, fields);
  const issue = findIssue(result.structuredContent, texts, link);
  return { status: "done", says, ...(link ? { link } : {}), ...(issue ? { issue } : {}) };
}

/** Codes that say the call was not started. Any other one can come after an issue was made. */
const TURNED_AWAY = new Set<number>([
  ErrorCode.ParseError,
  ErrorCode.InvalidRequest,
  ErrorCode.MethodNotFound,
  ErrorCode.InvalidParams,
]);

/** Did the server surely turn the call away? A gateway's error or a lost connection does not say so. */
function wasTurnedAway(error: unknown): boolean {
  if (error instanceof McpError) return TURNED_AWAY.has(error.code);
  if (!(error instanceof StreamableHTTPError)) return false;
  const status = error.code ?? 0;
  return status >= 300 && status < 500 && status !== 408;
}

function failed(error: unknown, { who, hidden, about }: Told): CallOutcome {
  if (error instanceof Refusal && wasNeverSent(error)) return { status: "refused", problem: error.message };
  if (wasNeverSent(error)) {
    return { status: "refused", problem: `${who} could not be reached, so nothing was sent.` };
  }
  if (error instanceof SignInNeeded) return { status: "refused", problem: error.message };
  if (wasTurnedAway(error)) {
    const answer = error instanceof Error ? readableText(error.message, hidden, MAX_ANSWER) : "";
    const problem = `${who} refused. ${answer.slice(0, MAX_SAYS)}`.trim();
    return { status: "refused", problem, ...(answer && { answer }) };
  }
  return {
    status: "unknown",
    problem: `The call was sent, but no clear answer came back. ${lookThere(about)}`,
  };
}

/** The sign-in is missing or no longer accepted. The call was turned away at the door. */
export class SignInNeeded extends Refusal {
  constructor() {
    super("The connector needs you to sign in.", "Sign in again in the settings.");
  }
}

/**
 * Makes the call once and never again. It bypasses the SDK's `callTool`, which reports an issue that was created as
 * an error when the answer does not match the tool's own output schema.
 */
export async function callOnce(
  client: Client,
  tool: string,
  fields: Record<string, unknown>,
  { timeoutMs, signal, hide = () => [], who = "The connector", about = {} }: CallLimits,
): Promise<CallOutcome> {
  if (signal?.aborted) return { status: "refused", problem: "The call was stopped before it was sent." };
  if (!client.transport) return { status: "refused", problem: `${who} is not running, so nothing was sent.` };
  try {
    const result = await client.request(
      { method: "tools/call", params: { name: tool, arguments: fields } },
      CallToolResultSchema,
      { timeout: timeoutMs, ...(signal ? { signal } : {}) },
    );
    return answered(result, fields, { who, about, hidden: hide() });
  } catch (error) {
    return failed(error, { who, about, hidden: hide() });
  }
}
