/** One tester's desk: a demo app, a throwaway home and profile, a browser, and the panel beside the app. */
import { join } from "node:path";
import type { DemoApp } from "../../packages/testkit/src/index.js";
import { Browser, type BrowserOptions } from "./browser.js";
import type { Home, Json } from "./home.js";
import { Tester } from "./tester.js";

export interface Setup extends BrowserOptions {
  /** On top of the scripted AI. `destination: "tracker"` sends issues to the fake tracker. */
  settings?: (home: Home) => Json;
  pages?: Record<string, string>;
  /** False leaves the hub unknown to the browser. */
  installed?: boolean;
  /** False leaves the settings without a site, as on the first day. */
  knowsSite?: boolean;
}

export class Desk {
  readonly home: Home;
  readonly demo: DemoApp;
  readonly #options: Setup;
  #browser: Browser | undefined;

  constructor(home: Home, demo: DemoApp, options: Setup) {
    this.home = home;
    this.demo = demo;
    this.#options = options;
  }

  get browser(): Browser {
    if (!this.#browser) throw new Error("Open the app first.");
    return this.#browser;
  }

  get profile(): string {
    return join(this.home.folder, "test", "profile");
  }

  /** Opens a page of the app and the panel beside it. After a crash it starts the browser again. */
  async open(page = "orders.html"): Promise<Tester> {
    this.#browser = await Browser.start(this.profile, this.#options);
    const app = await this.browser.page();
    await app.goto(`${this.demo.shop}/${page}`);
    return new Tester(app, await this.browser.openPanel(app));
  }

  async start(page?: string): Promise<Tester> {
    const tester = await this.open(page);
    await tester.startSession();
    return tester;
  }

  async close(): Promise<void> {
    await this.#browser?.close().catch(() => {});
    await this.demo.close();
    await this.home.remove();
  }
}
