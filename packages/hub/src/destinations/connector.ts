/** A connector Exploroo holds itself. It makes the one approved call and says how it ended. It never repeats one. */
import type { CallOutcome, Result } from "@exploroo/core";
import type { ConnectorSettings } from "@exploroo/protocol";
import { UnauthorizedError } from "@modelcontextprotocol/sdk/client/auth.js";
import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import {
  StreamableHTTPClientTransport,
  StreamableHTTPError,
} from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import {
  createOutbound,
  findTool,
  hostOf,
  type Keychain,
  Refusal,
  StdioTransport,
  toProblem,
  wasNeverSent,
} from "../platform/index.js";
import {
  type AboutCall,
  callOnce,
  connectClient,
  listTools,
  SignInNeeded,
  type ToolInfo,
} from "./mcp-call.js";
import { readSignIn, signInProvider } from "./sign-in.js";

type ServerSettings = NonNullable<ConnectorSettings["server"]>;
type WebServer = Extract<ServerSettings, { url: string }>;

export interface ConnectorRequest {
  /** The destination's id in the settings. Its key is kept under this name. */
  id: string;
  server: ServerSettings;
  keychain: Keychain;
  startWithinMs?: number;
  answerWithinMs?: number;
}

export interface Connector {
  tools(): Promise<Result<ToolInfo[]>>;
  /** One call. Only the policy gate's approved fields may arrive here. */
  call(
    tool: string,
    fields: Record<string, unknown>,
    signal?: AbortSignal,
    about?: AboutCall,
  ): Promise<CallOutcome>;
  close(): Promise<void>;
}

/** The keychain account that holds a connector's token. */
export const tokenAccount = (id: string) => `connector-${id}`;

interface Way {
  transport: Transport;
  hide: () => string[];
}

async function overWeb({ id, keychain }: ConnectorRequest, server: WebServer): Promise<Way> {
  const url = new URL(server.url);
  const hosts = [hostOf(url)];
  // The SDK's type for its own transport is looser than its interface under our strict settings.
  const open = (options: object) =>
    new StreamableHTTPClientTransport(url, { fetch: createOutbound(() => hosts), ...options }) as Transport;
  if (server.signIn === "none") return { transport: open({}), hide: () => [] };
  if (server.signIn === "token") {
    const token = await keychain.get(tokenAccount(id));
    if (!token) throw new Refusal("The connector's key is missing.", "Add it in the settings.");
    const requestInit = { headers: { authorization: `Bearer ${token}` } };
    return { transport: open({ requestInit }), hide: () => [token] };
  }
  const stored = await readSignIn(keychain, id);
  if (!stored.tokens) throw new SignInNeeded();
  hosts.push(...stored.hosts);
  const hide = () => [stored.tokens?.access_token ?? "", stored.tokens?.refresh_token ?? ""];
  return { transport: open({ authProvider: signInProvider(keychain, id, stored) }), hide };
}

async function overProcess(command: string, args: string[]): Promise<Way> {
  const path = await findTool(command);
  if (!path)
    throw new Refusal(`${command} is not installed, or Exploroo cannot find it.`, "Set its full path.");
  return { transport: new StdioTransport({ command: path, args }), hide: () => [] };
}

function whyNotConnected(error: unknown): { ok: false; problem: string; fix?: string } {
  if (error instanceof Refusal) return toProblem(error, "");
  const status = error instanceof StreamableHTTPError ? error.code : undefined;
  if (error instanceof UnauthorizedError || status === 401 || status === 403) {
    return toProblem(new SignInNeeded(), "");
  }
  const says = wasNeverSent(error) ? "could not be reached" : "did not answer as a connector";
  return {
    ok: false,
    problem: `The connector ${says}.`,
    fix: "Check its address or command in the settings.",
  };
}

export async function openConnector(request: ConnectorRequest): Promise<Result<Connector>> {
  const { server, startWithinMs = 30_000, answerWithinMs = 60_000 } = request;
  try {
    const way =
      "url" in server ? await overWeb(request, server) : await overProcess(server.command, server.args);
    const client = await connectClient(way.transport, startWithinMs);
    return { ok: true, value: connectorOver(client, { answerWithinMs, startWithinMs, hide: way.hide }) };
  } catch (error) {
    return whyNotConnected(error);
  }
}

interface Limits {
  answerWithinMs: number;
  startWithinMs: number;
  hide: () => string[];
}

function connectorOver(client: Client, { answerWithinMs, startWithinMs, hide }: Limits): Connector {
  return {
    async tools() {
      try {
        return { ok: true, value: await listTools(client, startWithinMs) };
      } catch (error) {
        return whyNotConnected(error);
      }
    },
    call: (tool, fields, signal, about = {}) =>
      callOnce(client, tool, fields, {
        timeoutMs: answerWithinMs,
        hide,
        about,
        ...(signal ? { signal } : {}),
      }),
    close: () => client.close(),
  };
}
