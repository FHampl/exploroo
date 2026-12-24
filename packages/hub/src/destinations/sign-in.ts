/** Signing in to a connector through the browser, and keeping that sign-in in the system keychain. */
import { randomBytes } from "node:crypto";
import type { Result } from "@exploroo/core";
import {
  auth,
  discoverAuthorizationServerMetadata,
  discoverOAuthProtectedResourceMetadata,
  extractWWWAuthenticateParams,
  type OAuthClientProvider,
} from "@modelcontextprotocol/sdk/client/auth.js";
import {
  type OAuthClientInformationMixed,
  OAuthClientInformationSchema,
  type OAuthTokens,
  OAuthTokensSchema,
} from "@modelcontextprotocol/sdk/shared/auth.js";
import { z } from "zod";
import {
  awaitSignIn,
  createOutbound,
  hostOf,
  type Keychain,
  type Outbound,
  openAddress,
  Refusal,
  type SignInReturn,
  toProblem,
} from "../platform/index.js";
import { SignInNeeded } from "./mcp-call.js";

/** What the keychain holds. `hosts` are the sign-in services the person agreed to. */
const Stored = z.object({
  tokens: OAuthTokensSchema.loose().optional(),
  client: OAuthClientInformationSchema.loose().optional(),
  hosts: z.array(z.string()).default([]),
});
type Stored = z.infer<typeof Stored>;

export const signInAccount = (id: string) => `connector-${id}-sign-in`;

/** The keychain takes plain characters only. */
const toPlain = (value: unknown) =>
  JSON.stringify(value).replace(
    /[^\x20-\x7e]/g,
    (one) => `\\u${one.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );

export async function readSignIn(keychain: Keychain, id: string): Promise<Stored> {
  const text = await keychain.get(signInAccount(id));
  if (!text) return { hosts: [] };
  try {
    return Stored.parse(JSON.parse(text));
  } catch {
    return { hosts: [] };
  }
}

interface Flow {
  back: SignInReturn;
  open: (address: string) => Promise<void>;
}

/** Without a flow it only uses and renews what is stored. It never opens the browser by surprise then. */
export function signInProvider(
  keychain: Keychain,
  id: string,
  stored: Stored,
  flow?: Flow,
): OAuthClientProvider {
  let verifier = "";
  const save = () => keychain.set(signInAccount(id), toPlain(stored));
  return {
    redirectUrl: flow?.back.redirectUrl ?? "http://127.0.0.1/",
    clientMetadata: {
      client_name: "Exploroo",
      redirect_uris: [flow?.back.redirectUrl ?? "http://127.0.0.1/"],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    },
    state: () => flow?.back.state ?? randomBytes(16).toString("hex"),
    clientInformation: () => stored.client as OAuthClientInformationMixed | undefined,
    async saveClientInformation(client) {
      if (!flow) throw new SignInNeeded();
      stored.client = client;
    },
    tokens: () => stored.tokens as OAuthTokens | undefined,
    async saveTokens(tokens) {
      // A renewed token often comes without a new refresh token. The old one stays valid then.
      stored.tokens = { ...(stored.tokens ?? {}), ...tokens };
      await save();
    },
    async redirectToAuthorization(address) {
      if (!flow) throw new SignInNeeded();
      await flow.open(address.href);
    },
    saveCodeVerifier(value) {
      verifier = value;
    },
    codeVerifier: () => verifier,
  };
}

export interface SignInRequest {
  id: string;
  url: string;
  keychain: Keychain;
  /** Asks the person about a sign-in service at another host than the connector. Its answer is a click. */
  allowHost(host: string): Promise<boolean>;
  open?: (address: string) => Promise<void>;
  timeoutMs?: number;
}

/** Collects the hosts the sign-in needs, asking for each one that is new. */
async function agreeOnHosts(
  request: SignInRequest,
  hosts: string[],
  send: Outbound,
): Promise<URL | undefined> {
  const agree = async (address: string | undefined) => {
    if (!address || hosts.includes(hostOf(address))) return;
    const host = hostOf(address);
    if (!(await request.allowHost(host)))
      throw new Refusal(`The sign-in needs ${host}, and you did not allow it.`);
    hosts.push(host);
  };
  const knock = await send(request.url, { method: "GET", headers: { accept: "text/event-stream" } });
  void knock.body?.cancel();
  const { resourceMetadataUrl } = extractWWWAuthenticateParams(knock);
  const about = resourceMetadataUrl ? { resourceMetadataUrl } : {};
  const resource = await discoverOAuthProtectedResourceMetadata(request.url, about, send).catch(
    () => undefined,
  );
  const service = resource?.authorization_servers?.[0] ?? new URL("/", request.url).href;
  await agree(service);
  const metadata = await discoverAuthorizationServerMetadata(service, { fetchFn: send });
  await agree(metadata?.token_endpoint);
  await agree(metadata?.registration_endpoint);
  return resourceMetadataUrl;
}

/** Opens the browser once and waits for the person. Nothing is stored unless the sign-in succeeds. */
export async function signIn(request: SignInRequest): Promise<Result<undefined>> {
  const hosts = [hostOf(request.url)];
  const send = createOutbound(() => hosts, { answerWithinMs: 20_000, maxBytes: 1_000_000 });
  let back: SignInReturn | undefined;
  try {
    const resourceMetadataUrl = await agreeOnHosts(request, hosts, send);
    back = await awaitSignIn(request.timeoutMs);
    const stored: Stored = { hosts: hosts.slice(1) };
    const flow = { back, open: request.open ?? openAddress };
    const provider = signInProvider(request.keychain, request.id, stored, flow);
    const options = {
      serverUrl: request.url,
      fetchFn: send,
      ...(resourceMetadataUrl ? { resourceMetadataUrl } : {}),
    };
    if ((await auth(provider, options)) === "REDIRECT") {
      const authorizationCode = await back.code;
      await auth(provider, { ...options, authorizationCode });
    }
    return { ok: true, value: undefined };
  } catch (error) {
    return toProblem(error, "The sign-in");
  } finally {
    back?.close();
  }
}
