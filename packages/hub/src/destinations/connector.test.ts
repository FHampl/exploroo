/** Proves that a connector gets exactly one call, and that its ending is told truthfully. */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import type { Result } from "@exploroo/core";
import { afterEach, expect, test, vi } from "vitest";
import type { Keychain } from "../platform/index.js";
import { type Connector, openConnector, signIn, tokenAccount } from "./index.js";

const FIELDS = { title: "Total is wrong", body: "On http://localhost:3000/orders" };
const servers: Server[] = [];
const open: Connector[] = [];
afterEach(async () => {
  vi.unstubAllEnvs();
  await Promise.all(open.splice(0).map((connector) => connector.close()));
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    server.close();
  }
});

function memoryKeychain(
  entries: Record<string, string> = {},
): Keychain & { entries: Record<string, string> } {
  return {
    entries,
    get: async (account) => entries[account],
    set: async (account, secret) => void Object.assign(entries, { [account]: secret }),
    delete: async (account) => void delete entries[account],
  };
}

function must<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(result.problem);
  return result.value;
}

async function connect(server: Parameters<typeof openConnector>[0]["server"], keychain = memoryKeychain()) {
  const connector = must(await openConnector({ id: "fake", server, keychain, answerWithinMs: 300 }));
  open.push(connector);
  return connector;
}

const stdio = () =>
  connect({
    command: process.execPath,
    args: [join(import.meta.dirname, "testing", "fake-connector.mjs")],
  });

test("[CHO-2.b] a connector over stdio gets one call, and the new issue's link comes back", async () => {
  const connector = await stdio();
  const tools = must(await connector.tools());
  expect(tools.find(({ name }) => name === "create_issue")?.inputSchema).toHaveProperty("properties.title");
  expect(await connector.call("create_issue", FIELDS)).toEqual({
    status: "done",
    link: "https://tracker.example/ABC-1",
    issue: { key: "ABC-1" },
    says: "Created ABC-1: https://tracker.example/ABC-1",
  });
  expect(await connector.call("count_calls", FIELDS)).toMatchObject({ says: "1" });
});

test("[CHO-2.b] no answer means unknown, and the call is not repeated", async () => {
  const connector = await stdio();
  expect(await connector.call("never_answer", FIELDS)).toMatchObject({
    status: "unknown",
    problem: expect.stringContaining("may exist"),
  });
  expect(await connector.call("count_calls", FIELDS)).toMatchObject({ says: "1" });
  expect(await connector.call("end_suddenly", FIELDS)).toMatchObject({ status: "unknown" });
  expect(await connector.call("create_issue", FIELDS)).toMatchObject({ status: "refused" });
});

test("a refusal keeps the connector's reason, and a stopped call is not sent", async () => {
  const connector = await stdio();
  expect(await connector.call("refuse", FIELDS)).toEqual({
    status: "refused",
    problem: "The title is not allowed.",
    answer: "The title is not allowed.",
  });
  expect(await connector.call("create_issue", FIELDS, AbortSignal.abort())).toMatchObject({
    status: "refused",
  });
  expect(await connector.call("count_calls", FIELDS)).toMatchObject({ says: "0" });
});

test("a connector does not see your keys", async () => {
  vi.stubEnv("SECRET_API_KEY", "x");
  const seen = await (await stdio()).call("show_env", FIELDS);
  expect(seen).toMatchObject({ status: "done", says: expect.not.stringContaining("SECRET_API_KEY") });
});

test("a connector that is missing says so", async () => {
  const request = { id: "a", keychain: memoryKeychain(), server: { command: "ex-no-such-tool", args: [] } };
  expect(await openConnector(request)).toMatchObject({
    ok: false,
    problem: expect.stringContaining("not installed"),
  });
});

type Answer = (request: IncomingMessage, response: ServerResponse, body: Record<string, never>) => void;

/** Speaks just enough MCP over HTTP. `onCall` answers the tool call, `before` can turn a request away. */
async function webConnector(onCall: Answer, before: Answer = () => {}) {
  const calls: unknown[] = [];
  const server = createServer(async (request, response) => {
    const text = (await request.toArray()).join("");
    const body = text.startsWith("{") ? JSON.parse(text) : {};
    before(request, response, body);
    if (response.writableEnded) return;
    if (request.method !== "POST") return void response.writeHead(405).end();
    if (body.method === "tools/call") {
      calls.push(body.params);
      return onCall(request, response, body);
    }
    if (body.id === undefined) return void response.writeHead(202).end();
    const { protocolVersion } = body.params;
    const serverInfo = { name: "web", version: "1" };
    reply(response, body.id, { protocolVersion, capabilities: { tools: {} }, serverInfo });
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, calls };
}

function reply(response: ServerResponse, id: unknown, result: unknown): void {
  response.setHeader("content-type", "application/json");
  response.end(JSON.stringify({ jsonrpc: "2.0", id, result }));
}

test("[CHO-2.b] over HTTP the approved fields arrive as they are, with the key from the keychain", async () => {
  const seen = new Set<string | undefined>();
  const structuredContent = {
    page: { url: "http://localhost:3000/orders" },
    issue: { url: "https://t.example/7" },
  };
  const { url, calls } = await webConnector(
    (_, response, { id }) => reply(response, id, { content: [], structuredContent }),
    (request) => void seen.add(request.headers.authorization),
  );
  const keychain = memoryKeychain({ [tokenAccount("fake")]: "key-1" });
  const connector = await connect({ url, signIn: "token" }, keychain);
  expect(await connector.call("create", FIELDS)).toMatchObject({
    status: "done",
    link: "https://t.example/7",
  });
  expect(calls).toEqual([{ name: "create", arguments: FIELDS }]);
  expect([...seen]).toEqual(["Bearer key-1"]);
});

test.each([
  [400, "refused"],
  [502, "unknown"],
  [307, "refused"],
  [0, "unknown"],
])("[CHO-2.b] an HTTP answer %i counts as %s, after one call", async (status, expected) => {
  const { url, calls } = await webConnector((request, response) => {
    if (status === 0) return void request.socket.destroy();
    response.writeHead(status, { location: "http://other.example/" }).end("bad key-1");
  });
  const connector = await connect(
    { url, signIn: "token" },
    memoryKeychain({ [tokenAccount("fake")]: "key-1" }),
  );
  const outcome = await connector.call("create", FIELDS);
  expect(outcome.status).toBe(expected);
  expect(JSON.stringify(outcome)).not.toContain("key-1");
  expect(calls).toHaveLength(1);
});

/** A sign-in service in front of the connector. It hands out `token-1`, and `token-2` for a renewal. */
function signInService(accepted: { token: string }): Answer {
  return (request, response) => {
    const base = `http://${request.headers.host}`;
    const json = (value: unknown) =>
      response.setHeader("content-type", "application/json").end(JSON.stringify(value));
    const { pathname } = new URL(request.url ?? "/", base);
    if (pathname.startsWith("/.well-known/oauth-protected-resource")) {
      return json({ resource: `${base}/`, authorization_servers: [base] });
    }
    if (pathname.startsWith("/.well-known/")) {
      return json({
        issuer: base,
        authorization_endpoint: `${base}/authorize`,
        token_endpoint: `${base}/token`,
        registration_endpoint: `${base}/register`,
        response_types_supported: ["code"],
        code_challenge_methods_supported: ["S256"],
      });
    }
    if (pathname === "/register") {
      return json({
        client_id: "c1",
        redirect_uris: ["http://127.0.0.1/"],
        token_endpoint_auth_method: "none",
      });
    }
    if (pathname === "/token") {
      return json({ access_token: accepted.token, token_type: "Bearer", refresh_token: "renew-1" });
    }
    if (request.headers.authorization !== `Bearer ${accepted.token}`) response.writeHead(401).end();
  };
}

test("a browser sign-in is kept in the keychain, renewed when it runs out, and never opens by surprise", async () => {
  const accepted = { token: "token-1" };
  const { url, calls } = await webConnector(
    (_, response, { id }) => reply(response, id, { content: [{ type: "text", text: "ok" }] }),
    signInService(accepted),
  );
  const keychain = memoryKeychain();
  const server = { url, signIn: "browser" as const };
  expect(await openConnector({ id: "fake", server, keychain })).toMatchObject({
    ok: false,
    problem: expect.stringContaining("sign in"),
  });
  const allowHost = vi.fn(async () => true);
  const browser = async (address: string) => {
    const { searchParams } = new URL(address);
    void fetch(`${searchParams.get("redirect_uri")}?code=abc&state=${searchParams.get("state")}`);
  };
  must(await signIn({ id: "fake", url, keychain, allowHost, open: browser }));
  expect(allowHost).not.toHaveBeenCalled();
  accepted.token = "token-2";
  const connector = await connect(server, keychain);
  expect(await connector.call("create", FIELDS)).toMatchObject({ status: "done" });
  expect(calls).toHaveLength(1);
  expect(Object.values(keychain.entries).join()).toContain("token-2");
});

test("[SEC-3.a] a sign-in at another host needs your yes", async () => {
  const other = await webConnector(() => {}, signInService({ token: "t" }));
  const redirecting = await webConnector(
    () => {},
    (request, response) => {
      if (!request.url?.includes("oauth-protected-resource")) return void response.writeHead(401).end();
      response.setHeader("content-type", "application/json");
      response.end(
        JSON.stringify({ resource: `http://${request.headers.host}/`, authorization_servers: [other.url] }),
      );
    },
  );
  const allowHost = vi.fn(async () => false);
  const keychain = memoryKeychain();
  const result = await signIn({
    id: "fake",
    url: redirecting.url,
    keychain,
    allowHost,
    open: async () => {},
  });
  expect(result).toMatchObject({ ok: false, problem: expect.stringContaining("did not allow") });
  expect(allowHost).toHaveBeenCalledWith(new URL(other.url).host);
  expect(keychain.entries).toEqual({});
});

test("[SPD-3.f][SEC-3.c] the answer to a step of an upload comes as data, with nothing of it as text", async () => {
  const connector = await stdio();
  const signal = AbortSignal.timeout(5000);
  expect(await connector.call("create_upload", FIELDS, signal, { step: "picture" })).toEqual({
    status: "done",
    says: "",
    data: { uploadUrl: "https://put.example/1?sign=secret" },
  });
});
