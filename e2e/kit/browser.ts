/** Starts a real browser with the built extension in a throwaway profile, finds its panel, and ends it like a crash. */
import { readFile } from "node:fs/promises";
import { type BrowserContext, type CDPSession, chromium, type Page } from "@playwright/test";
import { EXTENSION } from "./build.js";

export const isEdge = process.env.EXPLOROO_BROWSER === "edge";

export interface BrowserOptions {
  args?: string[];
  headless?: boolean;
  /** The folder of the built extension. */
  extension?: string;
}

type Send = <T>(name: string, input: object) => Promise<T>;

async function until<T>(find: () => Promise<T | undefined>, what: string): Promise<T> {
  for (const end = Date.now() + 20_000; Date.now() < end; ) {
    const found = await find();
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`Waited in vain for ${what}`);
}

export class Browser {
  readonly context: BrowserContext;
  readonly #cdp: CDPSession;
  readonly #send: Send;
  readonly #id: string;
  readonly #port: string;
  readonly #joined: { close(): Promise<void> }[] = [];

  private constructor(context: BrowserContext, cdp: CDPSession, found: { id: string; port: string }) {
    this.context = context;
    this.#cdp = cdp;
    // The commands for extensions are not in Playwright's list of known ones.
    this.#send = cdp.send.bind(cdp) as unknown as Send;
    this.#id = found.id;
    this.#port = found.port;
  }

  static async start(profile: string, options: BrowserOptions = {}): Promise<Browser> {
    const { args = [], headless = true, extension = EXTENSION } = options;
    const context = await chromium.launchPersistentContext(profile, {
      channel: isEdge ? "msedge" : "chromium",
      headless: headless && !isEdge,
      viewport: null,
      ignoreDefaultArgs: ["--disable-extensions"],
      args: [
        "--remote-debugging-port=0",
        "--enable-unsafe-extension-debugging",
        "--host-resolver-rules=MAP *.test 127.0.0.1",
        "--window-size=1280,860",
        "--mute-audio",
        ...args,
      ],
    });
    const cdp = await context.browser()?.newBrowserCDPSession();
    if (!cdp) throw new Error("The browser gave no connection.");
    const load = cdp.send.bind(cdp) as unknown as Send;
    const { id } = await load<{ id: string }>("Extensions.loadUnpacked", { path: extension });
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
    // A click on the icon before the worker listens is lost.
    await worker.evaluate(() => chrome.runtime.id);
    const [port = ""] = (await readFile(`${profile}/DevToolsActivePort`, "utf8")).split("\n");
    return new Browser(context, cdp, { id, port });
  }

  async page(): Promise<Page> {
    return this.context.pages()[0] ?? this.context.newPage();
  }

  /** Presses the toolbar icon on a page, and gives the side panel beside it. */
  async openPanel(page: Page): Promise<Page> {
    await page.bringToFront();
    const { targetInfos } = await this.#cdp.send("Target.getTargets", { filter: [{}] });
    const tab = targetInfos.find(({ type, url }) => type === "tab" && url === page.url());
    await this.#send("Extensions.triggerAction", { id: this.#id, targetId: tab?.targetId });
    return until(() => this.#panelBeside(page), "the panel");
  }

  /** A new connection every time, because an older one does not hear of new panels. */
  async #panelBeside(page: Page): Promise<Page | undefined> {
    const joined = await chromium.connectOverCDP(`http://127.0.0.1:${this.#port}`);
    const pages = joined.contexts().flatMap((context) => context.pages());
    for (const panel of pages.filter((one) => one.url().endsWith("/panel.html"))) {
      const query = () => chrome.tabs.query({ active: true, currentWindow: true });
      const [tab] = await panel.evaluate(query).catch(() => []);
      if (tab?.url !== page.url()) continue;
      this.#joined.push(joined);
      return panel;
    }
    await joined.close();
    return undefined;
  }

  /** Stops the extension's worker the way the browser does. */
  async stopWorker(page: Page): Promise<void> {
    const session = await this.context.newCDPSession(page);
    await session.send("ServiceWorker.enable");
    await session.send("ServiceWorker.stopAllWorkers");
    await session.detach();
  }

  /** Ends the browser's main process at once, as a crash does. */
  async kill(): Promise<void> {
    const { processInfo } = await this.#cdp.send("SystemInfo.getProcessInfo");
    const main = processInfo.find(({ type }) => type === "browser");
    const closed = this.context.waitForEvent("close");
    if (main) process.kill(main.id, "SIGKILL");
    await closed;
  }

  async close(): Promise<void> {
    await Promise.all(this.#joined.map((one) => one.close().catch(() => {})));
    await this.context.close();
  }
}
