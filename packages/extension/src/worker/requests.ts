/** Failed requests of the session's tabs, as the browser saw them. Never what was sent or received. */
import type { Trouble } from "@exploroo/protocol";
import { bareAddress } from "../page/redact/scrub.js";

type Ended = Pick<
  chrome.webRequest.OnCompletedDetails,
  "method" | "url" | "timeStamp" | "tabId" | "statusCode"
>;
type Failed = Pick<
  chrome.webRequest.OnErrorOccurredDetails,
  "method" | "url" | "timeStamp" | "tabId" | "error"
>;

/** The page changed its mind, or something in the browser blocks on purpose. The app did nothing wrong. */
const NOT_THE_APP = /ERR_ABORTED|ERR_BLOCKED_BY_CLIENT|ERR_CACHE_MISS/;
const EVERY = { urls: ["http://*/*", "https://*/*"] };
const TOGETHER_MS = 150;
const MOST = 50;

const common = ({ method, url, timeStamp }: Ended | Failed) => ({
  at: Math.round(timeStamp),
  kind: "request" as const,
  method: method.slice(0, 10),
  address: bareAddress(url),
});

export function troubleOfAnswer(details: Ended): Trouble | undefined {
  const { statusCode: status } = details;
  if (status < 400) return undefined;
  return { ...common(details), status, message: `The server answered ${status}` };
}

export function troubleOfFailure(details: Failed): Trouble | undefined {
  if (NOT_THE_APP.test(details.error)) return undefined;
  return { ...common(details), message: `No answer: ${details.error.slice(0, 200)}` };
}

export interface RequestWork {
  /** Whether the tab belongs to the session and shows a covered page. Asked when the worker is ready. */
  isOurs(tabId: number): Promise<boolean>;
  report(trouble: Trouble[]): void;
}

export class Requests {
  readonly #work: RequestWork;
  #found: Trouble[] = [];
  #timer: ReturnType<typeof setTimeout> | undefined;

  constructor(work: RequestWork) {
    this.#work = work;
  }

  /** A listener does not see a site that was allowed after it was added, so it is added anew every time. */
  listen(): void {
    this.stop();
    chrome.webRequest.onCompleted.addListener(this.#ended, EVERY);
    chrome.webRequest.onErrorOccurred.addListener(this.#failed, EVERY);
  }

  stop(): void {
    chrome.webRequest.onCompleted.removeListener(this.#ended);
    chrome.webRequest.onErrorOccurred.removeListener(this.#failed);
  }

  readonly #ended = (details: chrome.webRequest.OnCompletedDetails): void => {
    void this.#take(details.tabId, troubleOfAnswer(details));
  };

  readonly #failed = (details: chrome.webRequest.OnErrorOccurredDetails): void => {
    void this.#take(details.tabId, troubleOfFailure(details));
  };

  async #take(tabId: number, trouble: Trouble | undefined): Promise<void> {
    if (!trouble || !(await this.#work.isOurs(tabId))) return;
    // A page that fails in a loop gets no more than this per message.
    if (this.#found.length < MOST) this.#found.push(trouble);
    this.#timer ??= setTimeout(() => this.flush(), TOGETHER_MS);
  }

  flush(): void {
    clearTimeout(this.#timer);
    this.#timer = undefined;
    if (this.#found.length > 0) this.#work.report(this.#found.splice(0));
  }
}
