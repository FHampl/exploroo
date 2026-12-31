/** The only door to the network. It opens for the hosts the settings name, and for one file to a public address that a tracker gave. */
import { request as plainRequest } from "node:http";
import { request as secureRequest } from "node:https";
import { isIP } from "node:net";
import { leadsInside, publicOnly } from "./outbound-inside.js";
import { codeOf, Refusal } from "./refusal.js";

/** Fits every place that takes its own `fetch`: the MCP client and the model SDKs. */
export type Outbound = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

export interface OutboundLimits {
  /** Until the answer begins. */
  answerWithinMs?: number;
  /** Between two pieces of a streamed answer. */
  silentForMs?: number;
  /** Counted after unpacking. */
  maxBytes?: number;
}

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);
const REDIRECTS = new Set([301, 302, 303, 307, 308]);
const NO_BODY = new Set([101, 204, 205, 304]);
const MAX_REDIRECTS = 5;
/** All that follows a redirect to another allowed host. A key in any other header stays behind. */
const HARMLESS = ["accept", "accept-language", "user-agent"];

/** The request did not leave this machine. */
export class NotAllowed extends Refusal {}

/** The entry an address needs in the allow-list: the host, with its port unless it is the usual one. */
export function hostOf(address: string | URL): string {
  return new URL(address).host.toLowerCase();
}

function check(url: URL, allowed: string[]): void {
  if (!allowed.some((host) => host.toLowerCase() === url.host)) {
    throw new NotAllowed(
      `${url.host} is not one of your chosen services, so nothing was sent.`,
      "Add it as an AI or a destination in the settings if you want it.",
    );
  }
  if (url.protocol === "https:" || (url.protocol === "http:" && LOOPBACK.has(url.hostname))) return;
  throw new NotAllowed(`${url.host} has no secure address, so nothing was sent.`, "Use an https address.");
}

/** Ends the request when nothing arrives for a while. */
function patience(outer: AbortSignal) {
  const late = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  return {
    signal: AbortSignal.any([outer, late.signal]),
    wait(ms: number) {
      clearTimeout(timer);
      timer = setTimeout(() => late.abort(new Refusal("The service did not answer in time.")), ms);
    },
    done: () => clearTimeout(timer),
  };
}

type Patience = ReturnType<typeof patience>;

function limited(response: Response, clock: Patience, limits: Required<OutboundLimits>): Response {
  const tooLarge = () => new Refusal("The service answered with more than Exploroo accepts.");
  if (Number(response.headers.get("content-length") ?? 0) > limits.maxBytes) {
    clock.done();
    void response.body?.cancel();
    throw tooLarge();
  }
  if (!response.body || NO_BODY.has(response.status)) {
    clock.done();
    return response;
  }
  const reader = response.body.getReader();
  let size = 0;
  clock.wait(limits.silentForMs);
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (done) {
          clock.done();
          return controller.close();
        }
        size += value.byteLength;
        if (size > limits.maxBytes) {
          void reader.cancel();
          throw tooLarge();
        }
        clock.wait(limits.silentForMs);
        controller.enqueue(value);
      } catch (error) {
        clock.done();
        controller.error(error);
      }
    },
    cancel(reason) {
      clock.done();
      return reader.cancel(reason);
    },
  });
  const { status, statusText, headers, url } = response;
  // A rebuilt response has no address of its own, and the SDKs report it.
  return Object.defineProperty(new Response(body, { status, statusText, headers }), "url", { value: url });
}

/** Where to go next, or `undefined` when this answer is the last one. Only reads are followed. */
function nextStop(request: Request, response: Response): Request | undefined {
  const location = response.headers.get("location");
  if (!REDIRECTS.has(response.status) || !location || request.redirect === "manual") return undefined;
  if (request.redirect === "error" || (request.method !== "GET" && request.method !== "HEAD")) {
    throw new Refusal("The service moved to another address, and Exploroo does not send twice.");
  }
  const target = new URL(location, request.url);
  const sameOrigin = target.origin === new URL(request.url).origin;
  const kept = [...request.headers].filter(([name]) => sameOrigin || HARMLESS.includes(name));
  return new Request(target, { method: request.method, headers: kept });
}

export function createOutbound(allowedHosts: () => string[], limits: OutboundLimits = {}): Outbound {
  const all = { answerWithinMs: 60_000, silentForMs: 300_000, maxBytes: 50_000_000, ...limits };
  return async (input, init) => {
    const first = new Request(input, init);
    const clock = patience(first.signal);
    let request = first;
    try {
      for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
        check(new URL(request.url), allowedHosts());
        clock.wait(all.answerWithinMs);
        const response = await fetch(request, { redirect: "manual", signal: clock.signal });
        const next = nextStop(request, response);
        if (!next) return limited(response, clock, all);
        void response.body?.cancel();
        request = next;
      }
      throw new Refusal("The service redirected too many times.");
    } catch (error) {
      clock.done();
      throw error;
    }
  };
}

const NEVER_SENT =
  /^(ECONNREFUSED|ENOTFOUND|EAI_AGAIN|EHOSTUNREACH|ENETUNREACH|UND_ERR_CONNECT_TIMEOUT)$|CERT/;

/** True only when the request surely did not reach the service, so trying again cannot do anything twice. */
export function wasNeverSent(error: unknown): boolean {
  return error instanceof NotAllowed || NEVER_SENT.test(codeOf(error) ?? "");
}

export interface FileToSend {
  address: string;
  headers: Record<string, string>;
  bytes: Buffer;
  signal: AbortSignal;
}

/**
 * Sends one file to an address that a service gave for it, and gives the status of the answer.
 * A redirect is an answer like any other and is not followed.
 */
export function putFile({ address, headers, bytes, signal }: FileToSend): Promise<number> {
  const { protocol, hostname, port, pathname, search } = new URL(address);
  const isHere = LOOPBACK.has(hostname);
  const isSecure = protocol === "https:";
  if (!isSecure && !(protocol === "http:" && isHere)) throw new Refusal("That address is not a secure one.");
  const host = hostname.replace(/^\[|\]$/g, "");
  if (!isHere && isIP(host)) throw leadsInside();
  const options = {
    method: "PUT",
    host,
    port: port || (isSecure ? 443 : 80),
    path: pathname + search,
    headers: { ...headers, "Content-Length": bytes.length },
    agent: false,
    signal,
    ...(isHere ? {} : { lookup: publicOnly }),
  } as const;
  return new Promise((resolve, reject) => {
    const sending = (isSecure ? secureRequest : plainRequest)(options, (response) => {
      resolve(response.statusCode ?? 0);
      // What it says beside the status is of no use.
      response.destroy();
    });
    sending.on("error", reject);
    sending.end(bytes);
  });
}
