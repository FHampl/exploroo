/** Catches the one answer of a browser sign-in on this machine, on the only port Exploroo ever opens. */
import { randomBytes, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage } from "node:http";
import { Refusal } from "./refusal.js";

export interface SignInReturn {
  redirectUrl: string;
  /** Goes along with the sign-in. An answer without it is not ours. */
  state: string;
  /** The code to exchange for tokens. The port is closed when this settles. */
  code: Promise<string>;
  close(): void;
}

const same = (a: string, b: string) =>
  a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** `undefined` for anything that is not the answer to this sign-in, such as another program knocking. */
function answerIn(request: IncomingMessage, expected: URL, state: string): URLSearchParams | undefined {
  if (request.method !== "GET" || request.headers.host !== expected.host) return undefined;
  const url = new URL(request.url ?? "/", expected);
  if (!same(url.pathname, expected.pathname)) return undefined;
  return same(url.searchParams.get("state") ?? "", state) ? url.searchParams : undefined;
}

/** Listens on 127.0.0.1 from the click on "Sign in" until the answer, at most a few minutes. */
export async function awaitSignIn(timeoutMs = 180_000): Promise<SignInReturn> {
  const state = randomBytes(24).toString("base64url");
  const server = createServer({ maxHeaderSize: 16_384, requestTimeout: 10_000 });
  await new Promise<void>((listening, failed) => {
    server.once("error", () => failed(new Refusal("The sign-in could not be prepared on this machine.")));
    server.listen(0, "127.0.0.1", listening);
  });
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  const expected = new URL(`http://127.0.0.1:${port}/${randomBytes(12).toString("base64url")}`);
  let resolve: (code: string) => void = () => {};
  let reject: (why: Refusal) => void = () => {};
  const code = new Promise<string>((done, failed) => {
    resolve = done;
    reject = failed;
  });
  // Closing without anyone waiting for the code is not an error of its own.
  code.catch(() => {});
  const close = () => {
    clearTimeout(timer);
    reject(new Refusal("The sign-in was stopped."));
    server.close();
  };
  const timer = setTimeout(() => {
    reject(new Refusal("The sign-in took too long.", "Start it again and finish it in the browser."));
    close();
  }, timeoutMs);
  server.on("request", (request, response) => {
    response.setHeader("connection", "close").setHeader("content-type", "text/plain; charset=utf-8");
    const answer = answerIn(request, expected, state);
    if (!answer) return void response.writeHead(404).end();
    const given = answer.get("code");
    response.end(given ? "Signed in. You can close this tab." : "Not signed in. You can close this tab.");
    if (given) resolve(given);
    else reject(new Refusal("The service did not sign you in.", "Start the sign-in again."));
    close();
  });
  return { redirectUrl: expected.href, state, code, close };
}
