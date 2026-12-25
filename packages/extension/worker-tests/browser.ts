/** Starts a real browser with the built extension, a throwaway profile, two test sites and the played hub. */
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { type BrowserContext, test as base, type CDPSession, chromium, type Page } from "@playwright/test";
import { FakeHub } from "./fake-hub.js";

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const isEdge = process.env.EXPLOROO_BROWSER === "edge";

export interface Sites {
  a: string;
  b: string;
}

export interface Options {
  /** `real` asks for the site's permission. `test` has it for `*.test`. */
  build: "real" | "test";
  args: string[];
  headless: boolean;
  hasHub: boolean;
}

export interface Started {
  context: BrowserContext;
  cdp: CDPSession;
  hub: FakeHub;
  sites: Sites;
  id: string;
  app: Page;
  /** Presses the toolbar icon on a page, and gives the real side panel. */
  openPanel(page?: Page): Promise<Page>;
  /** Runs code in the hidden document with the microphone. */
  inOffscreen(expression: string): Promise<void>;
  /** Stops the worker the way the browser does. */
  stopWorker(): Promise<void>;
}

async function serve() {
  const server = createServer(async (request, response) => {
    const name = new URL(request.url ?? "/", "http://x").pathname.slice(1);
    if (name === "missing") return response.writeHead(404).end("no");
    if (name === "reset") return request.socket.destroy();
    const body = /^[a-z]+\.(html|js)$/.test(name) && (await readFile(here(`./fixtures/${name}`)));
    const type = name.endsWith(".js") ? "text/javascript" : "text/html; charset=utf-8";
    return response.writeHead(body ? 200 : 204, { "content-type": type }).end(body || "");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  const close = () => {
    server.closeAllConnections();
    server.close();
  };
  return { sites: { a: `http://a.test:${port}`, b: `http://b.test:${port}` }, close };
}

async function until<T>(find: () => Promise<T | undefined>, what: string): Promise<T> {
  for (const end = Date.now() + 15_000; Date.now() < end; ) {
    const found = await find();
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`Waited in vain for ${what}`);
}

function launch(profile: string, { args, headless }: Options): Promise<BrowserContext> {
  return chromium.launchPersistentContext(profile, {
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
}

async function start(profile: string, options: Options, hub: FakeHub, sites: Sites): Promise<Started> {
  const context = await launch(profile, options);
  const browser = context.browser();
  if (!browser) throw new Error("The browser gave no connection.");
  const cdp = await browser.newBrowserCDPSession();
  const path = here(options.build === "real" ? "../dist" : "../dist-test");
  // Not in Playwright's list of known commands.
  const send = cdp.send.bind(cdp) as unknown as (
    name: string,
    input: object,
  ) => Promise<Record<string, never>>;
  const { id } = await send("Extensions.loadUnpacked", { path });
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  // A click before the worker listens is lost.
  await worker.evaluate(() => chrome.runtime.id);
  const app = context.pages()[0] ?? (await context.newPage());
  await app.goto(`${sites.a}/shop.html`);
  const [port] = (await readFile(`${profile}/DevToolsActivePort`, "utf8")).split("\n");
  /** A new connection every time, because an older one does not hear of panels in other windows. */
  const panelBeside = async (page: Page) => {
    const joined = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
    const panels = joined
      .contexts()
      .flatMap((one) => one.pages().filter((it) => it.url().endsWith("/panel.html")));
    for (const panel of panels) {
      // The click on the icon lets the panel see this address.
      const query = () => chrome.tabs.query({ active: true, currentWindow: true });
      const [tab] = await panel.evaluate(query).catch(() => []);
      if (tab?.url === page.url()) return panel;
    }
    await joined.close();
    return undefined;
  };
  const started: Started = {
    context,
    cdp,
    hub,
    sites,
    id: String(id),
    app,
    async openPanel(page = app) {
      await page.bringToFront();
      const { targetInfos } = await cdp.send("Target.getTargets", { filter: [{}] });
      const tab = targetInfos.find(({ type, url }) => type === "tab" && url === page.url());
      await send("Extensions.triggerAction", { id, targetId: tab?.targetId });
      return until(() => panelBeside(page), "the panel");
    },
    async inOffscreen(expression) {
      const { targetInfos } = await cdp.send("Target.getTargets", { filter: [{}] });
      const hidden = targetInfos.find(({ type, url }) => type !== "tab" && url.endsWith("/offscreen.html"));
      if (!hidden) throw new Error("There is no hidden document.");
      const { sessionId } = await cdp.send("Target.attachToTarget", { targetId: hidden.targetId });
      const message = JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression } });
      const answered = new Promise((resolve) => cdp.once("Target.receivedMessageFromTarget", resolve));
      await cdp.send("Target.sendMessageToTarget", { sessionId, message });
      await answered;
      await cdp.send("Target.detachFromTarget", { sessionId });
    },
    async stopWorker() {
      const session = await context.newCDPSession(app);
      await session.send("ServiceWorker.enable");
      await session.send("ServiceWorker.stopAllWorkers");
      await session.detach();
    },
  };
  return started;
}

export const test = base.extend<{ options: Options; started: Started }>({
  options: [{ build: "test", args: [], headless: true, hasHub: true }, { option: true }],
  started: async ({ options }, use) => {
    const profile = await mkdtemp(`${tmpdir()}/exploroo-worker-`);
    const hub = new FakeHub();
    if (options.hasHub) await hub.install(profile);
    const { sites, close } = await serve();
    const started = await start(profile, options, hub, sites);
    await use(started);
    await started.context.close();
    close();
    await hub.close();
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  },
});

/** Starts a session through the real panel. */
export async function startSession(started: Started): Promise<Page> {
  const panel = await started.openPanel();
  await panel.getByRole("button", { name: "Start session" }).click();
  await started.hub.wait((message) => message.type === "session" && message.action === "start");
  await started.app.waitForFunction(() => document.documentElement.childElementCount > 2);
  return panel;
}
