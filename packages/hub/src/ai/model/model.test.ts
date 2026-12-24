/** Proves the API way against a local server that speaks each provider's streaming format. */
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { type AiAdapter, defaultSettings, PolicyGate, type ToolHost } from "@exploroo/core";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { Provider } from "../deps.js";
import { openAi } from "../index.js";
import { messagesStream, responsesStream, type Said } from "../testing/streams.js";

interface Seen {
  path: string;
  headers: Record<string, unknown>;
  // biome-ignore lint/suspicious/noExplicitAny: whatever the SDK sent, looked at by the tests
  body: any;
}
type Reply = Said | { status: number; type?: string; headers?: Record<string, string> } | "hang";

const DRAFT = { id: "c1", name: "submit_issue_draft", input: { title: "Total is wrong" } };
let server: Server;
let address = "";
let seen: Seen[] = [];
let replies: Reply[] = [];
let called: { name: string; input: unknown }[] = [];
let modelStatus = 200;
let speaks: (said: Said) => string = messagesStream;

beforeEach(async () => {
  seen = [];
  replies = [];
  called = [];
  modelStatus = 200;
  server = createServer(async (request, response) => {
    const parts: Buffer[] = [];
    for await (const part of request) parts.push(part as Buffer);
    const path = request.url ?? "";
    if (path.includes("/models/")) {
      return void response
        .writeHead(modelStatus, { "content-type": "application/json" })
        .end('{"id":"m","error":{"message":"secret-key is bad"}}');
    }
    seen.push({ path, headers: request.headers, body: JSON.parse(Buffer.concat(parts).toString()) });
    const reply = replies.shift() ?? { text: "Nothing more." };
    if (reply === "hang") return;
    if ("status" in reply) {
      response.writeHead(reply.status, { "content-type": "application/json", ...reply.headers });
      return void response.end(
        JSON.stringify({ type: "error", error: { type: reply.type, message: "secret-key" } }),
      );
    }
    response.writeHead(200, { "content-type": "text/event-stream" }).end(speaks(reply));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(() => {
  server.closeAllConnections();
  server.close();
});

const tools: ToolHost = {
  async call(name, input) {
    called.push({ name, input });
    if (name === "get_screenshot") {
      return { ok: true, text: "Here", picture: { format: "image/png", data: "AAAA", width: 1, height: 1 } };
    }
    return { ok: name !== "get_errors", text: `${name} answered` };
  },
};

interface Options {
  key?: string | undefined;
  allowed?: boolean;
  silentForMs?: number;
}

async function start(provider: Provider, options: Options = {}) {
  const { key = "secret-key", allowed = true, silentForMs = 5000 } = options;
  speaks = provider === "anthropic" ? messagesStream : responsesStream;
  const settings = defaultSettings();
  const gate = new PolicyGate({ settings: () => settings, extraOrigins: () => (allowed ? [address] : []) });
  const adapter = openAi(
    { via: "api", label: "Model", provider, model: "m" },
    {
      gate,
      openHook: () => ({ ok: false, problem: "Not here." }),
      keychain: { get: async (account) => (account === provider && key ? key : undefined) },
      socket: { invite: () => ({ address: "", token: "", cancel: () => {} }) },
      emptyFolder: "/nowhere",
      limits: { silentForMs },
      addresses: { [provider]: provider === "anthropic" ? address : `${address}/v1` },
    },
  );
  return { adapter, health: await adapter.start({ instructions: "Rules", tools }) };
}

async function send(ai: AiAdapter, card = "The person: Hello", signal = new AbortController().signal) {
  let said = "";
  let failed: string | undefined;
  for await (const event of ai.send({ remarkId: "r", card }, signal)) {
    if (event.type === "text") said += event.text;
    else failed = event.problem;
  }
  return { said, failed };
}

test("CHO-1.b: Claude gets cached rules, nine tools and its own thinking back, and its echo is not read out", async () => {
  const { adapter, health } = await start("anthropic");
  expect(health).toEqual({ ready: true, says: "Model is ready.", asksBeforeTools: true });
  expect(adapter.callConnector).toBeUndefined();
  replies = [{ text: "They differ by 30.00.", uses: [DRAFT] }, { text: "I have drafted it." }];
  expect(await send(adapter)).toEqual({ said: "They differ by 30.00.", failed: undefined });
  expect(called).toEqual([{ name: "submit_issue_draft", input: DRAFT.input }]);
  const [first, second] = seen;
  expect(first?.headers.authorization).toBe("Bearer secret-key");
  expect(first?.body.system[0].cache_control).toEqual({ type: "ephemeral" });
  expect(first?.body.tools).toHaveLength(9);
  expect(second?.body.messages[1].content[0]).toMatchObject({ type: "thinking", signature: "signed" });
  expect(second?.body.messages[2].content[0]).toMatchObject({
    type: "tool_result",
    tool_use_id: "c1",
    is_error: false,
  });
});

test.each(["openai", "xai"] as const)(
  "CHO-1.b: %s stores nothing, and gets its sealed thinking and the answers back",
  async (provider) => {
    const { adapter } = await start(provider);
    const errors = { id: "c2", name: "get_errors", input: {} };
    const picture = { id: "c3", name: "get_screenshot", input: {} };
    replies = [
      { text: "Looking.", uses: [errors, picture] },
      { text: "Found it.", uses: [DRAFT] },
      { text: "Done." },
    ];
    expect(await send(adapter)).toEqual({ said: "Looking.\nFound it.", failed: undefined });
    const [first, second] = seen;
    expect(first?.path).toBe("/v1/responses");
    expect(first?.headers.authorization).toBe("Bearer secret-key");
    expect(first?.body).toMatchObject({ store: false, instructions: "Rules", reasoning: { effort: "low" } });
    expect(first?.body.tools).toHaveLength(9);
    expect(second?.body.input.slice(1)).toMatchObject([
      { type: "reasoning", encrypted_content: "sealed" },
      { type: "function_call", call_id: "c2" },
      { type: "function_call", call_id: "c3" },
      { type: "function_call_output", call_id: "c2", output: "Error: get_errors answered" },
      { type: "function_call_output", call_id: "c3", output: "Here" },
      { role: "user", content: [{ type: "input_image", image_url: "data:image/png;base64,AAAA" }] },
    ]);
  },
);

test("SEC-3.a: a provider the gate does not allow is never contacted", async () => {
  const { health } = await start("anthropic", { allowed: false });
  expect(health.ready).toBe(false);
  expect(seen).toEqual([]);
});

test("CHO-1.d: a missing key, a refused key and an unknown model are told apart, and the key is never repeated", async () => {
  expect((await start("openai", { key: "" })).health.says).toBe("There is no key for Model yet.");
  modelStatus = 401;
  const refused = (await start("openai")).health;
  expect(refused.says).toBe("Model does not accept your key.");
  modelStatus = 404;
  const unknown = (await start("anthropic")).health;
  expect(unknown.says).toBe("Model has no model named m for your key.");
  expect(JSON.stringify([refused, unknown])).not.toContain("secret-key");
});

test("CHO-1.d: a busy provider is asked again, but not when it wants a long wait or has no credit left", async () => {
  const { adapter } = await start("anthropic");
  replies = [{ status: 529, type: "overloaded_error" }, { text: "Here." }];
  expect(await send(adapter)).toEqual({ said: "Here.", failed: undefined });
  replies = [{ status: 429, type: "rate_limit_error", headers: { "retry-after": "60" } }];
  expect((await send(adapter)).failed).toBe("Model is busy right now.");
  replies = [{ status: 400, type: "billing_error" }];
  expect((await send(adapter)).failed).toBe("The account behind your Model key has no credit left.");
  expect(seen).toHaveLength(4);
});

test("CHO-1.d: a silent model, a cut answer and a model in circles each end with a reason", async () => {
  const { adapter } = await start("openai", { silentForMs: 300 });
  replies = ["hang"];
  expect((await send(adapter)).failed).toBeDefined();
  replies = [{ text: "It is", cut: true, uses: [DRAFT] }];
  expect((await send(adapter)).failed).toBe("Model reached its limit before it was done.");
  expect(called).toEqual([]);
  replies = Array.from({ length: 20 }, () => ({ uses: [{ id: "c", name: "get_errors", input: {} }] }));
  expect((await send(adapter)).failed).toBe("Model reached its limit before it was done.");
  expect(called).toHaveLength(8);
});

test("CHO-1.d: a cancelled remark ends at once and without a complaint, and the next one works", async () => {
  const { adapter } = await start("anthropic");
  replies = ["hang"];
  const cancel = new AbortController();
  setTimeout(() => cancel.abort(), 100);
  expect(await send(adapter, "The person: Hello", cancel.signal)).toEqual({ said: "", failed: undefined });
  expect((await send(adapter)).said).toBe("Nothing more.");
});

test("SPD-2.a: remarks sent at once are answered in turn, and earlier ones stay a short summary", async () => {
  const { adapter } = await start("anthropic");
  replies = [{ text: "They differ.", uses: [DRAFT] }];
  await Promise.all([send(adapter, `The person: The total is wrong\n${"x".repeat(5000)}`), send(adapter)]);
  const message = seen.at(-1)?.body.messages[0].content[0].text;
  expect(message).toContain(
    "The person: The total is wrong; you said «They differ.»; you drafted «Total is wrong»",
  );
  expect(message).toMatch(/The card for now:\nThe person: Hello$/);
  for (let more = 0; more < 12; more++) await send(adapter, `The person: ${"word ".repeat(900)}`);
  expect(seen.at(-1)?.body.messages).toHaveLength(1);
  expect(seen.at(-1)?.body.messages[0].content[0].text.length).toBeLessThan(9000);
});
