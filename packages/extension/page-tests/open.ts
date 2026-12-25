/** Opens fixture pages in a real browser with the real layer, and speaks to it through the harness worker. */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import {
  type BrowserContext,
  test as base,
  chromium,
  type Locator,
  type Page,
  type Worker,
} from "@playwright/test";
import type { FromPage } from "../src/wire/from-page.js";
import type { RunningState, ToPage } from "../src/wire/to-page.js";
import type { Look, LookedMark } from "./harness/look.js";
import type { Harness, Heard } from "./harness/worker.js";
import { PORT } from "./port.js";

declare const harness: Harness;

export const SITE = `http://localhost:${PORT}`;
export const OTHER_SITE = `http://127.0.0.1:${PORT}`;
/** Plain http and not localhost, so everything that browsers keep for secure pages is missing. */
export const PLAIN_SITE = `http://plain.test:${PORT}`;
export const SHOTS = fileURLToPath(new URL("./.out/shots/", import.meta.url));
const EXTENSION = fileURLToPath(new URL("./.out/extension", import.meta.url));

export const RUNNING: RunningState = {
  on: true,
  sites: [SITE, OTHER_SITE, PLAIN_SITE],
  readValues: [],
  mask: [],
  pointing: false,
  talking: false,
  handsFree: false,
  sign: { state: "on", waiting: 0 },
};
export const POINTING: RunningState = { ...RUNNING, pointing: true };

export interface Browser {
  context: BrowserContext;
  worker: Worker;
}

/** @param scale the device's own scale. Playwright's emulated one draws frames of other origins at half size. */
export async function launch(scale = 1): Promise<Browser & { close(): Promise<void> }> {
  const profile = await mkdtemp(`${tmpdir()}/exploroo-page-`);
  const context = await chromium.launchPersistentContext(profile, {
    channel: "chromium",
    headless: true,
    viewport: { width: 1280, height: 800 },
    args: [
      `--disable-extensions-except=${EXTENSION}`,
      `--load-extension=${EXTENSION}`,
      `--force-device-scale-factor=${scale}`,
      "--host-resolver-rules=MAP *.test 127.0.0.1",
      "--mute-audio",
    ],
    ...(scale === 1 ? {} : { deviceScaleFactor: scale }),
  });
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  const close = async () => {
    await context.close();
    await rm(profile, { recursive: true, force: true });
  };
  return { context, worker, close };
}

/** One tab under test. */
export class Tab {
  readonly #worker: Worker;
  readonly page: Page;
  readonly id: number;

  constructor(worker: Worker, page: Page, id: number) {
    this.#worker = worker;
    this.page = page;
    this.id = id;
  }

  at = (name: string): Locator => this.page.locator(`[data-t=${name}]`).last();

  start = (state: RunningState = RUNNING) =>
    this.#worker.evaluate(([id, given]) => harness.start(id, given), [this.id, state] as const);
  stop = () => this.#worker.evaluate((id) => harness.stop(id), this.id);
  change = (patch: Partial<RunningState>) =>
    this.#worker.evaluate(([id, given]) => harness.change(id, given), [this.id, patch] as const);
  injectLate = () => this.#worker.evaluate(async (id) => void (await harness.injectLate(id)), this.id);
  ask = (message: ToPage, frameId = 0) =>
    this.#worker.evaluate(([id, frame, asked]) => harness.ask(id, frame, asked), [
      this.id,
      frameId,
      message,
    ] as const);
  tellAll = (message: ToPage) =>
    this.#worker.evaluate(async ([id, told]) => void (await harness.tellAll(id, told)), [
      this.id,
      message,
    ] as const);
  holdHere = () => this.#worker.evaluate(() => harness.holdHere());
  heldCount = () => this.#worker.evaluate(() => harness.heldCount());
  release = () => this.#worker.evaluate(() => harness.release());
  flush = () => this.#worker.evaluate((id) => harness.flush(id), this.id);
  measure = () => this.#worker.evaluate((id) => harness.measure(id), this.id);
  areas = () => this.#worker.evaluate((id) => harness.areas(id), this.id);
  looks = () => this.#worker.evaluate((id) => harness.look(id), this.id);
  refused = () => this.#worker.evaluate((id) => harness.refused(id), this.id);
  heard = (): Promise<Heard[]> => this.#worker.evaluate((id) => harness.heard(id), this.id);

  async look(): Promise<Look | undefined> {
    return (await this.looks()).find(({ frameId }) => frameId === 0)?.look;
  }

  async marks(): Promise<LookedMark[]> {
    return (await this.looks()).flatMap(({ look }) => look.marks);
  }

  async said<T extends FromPage["type"]>(type: T): Promise<Extract<FromPage, { type: T }>[]> {
    const all = (await this.heard()).map(({ message }) => message);
    return all.filter((message): message is Extract<FromPage, { type: T }> => message.type === type);
  }

  /** Every step so far as `kind role name`, or `kind title` for pages. */
  async steps(): Promise<string[]> {
    return (await this.said("journey"))
      .flatMap(({ steps }) => steps)
      .map(({ kind, target, place }) => `${kind} ${target ? `${target.role} ${target.name}` : place.title}`);
  }

  async clickOn(name: string): Promise<void> {
    const { x, y } = await middleOf(this.at(name));
    await this.page.mouse.click(x, y);
  }

  async moveTo(name: string): Promise<void> {
    const { x, y } = await middleOf(this.at(name));
    await this.page.mouse.move(x - 2, y);
    await this.page.mouse.move(x, y);
  }
}

export async function middleOf(locator: Locator): Promise<{ x: number; y: number }> {
  const box = await locator.boundingBox();
  if (!box) throw new Error("not on the page");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

export interface Opening {
  /** Undefined opens the page without a session. */
  state?: RunningState | undefined;
  before?: (page: Page) => Promise<void>;
}

export async function openTab(
  { context, worker }: Browser,
  path: string,
  opening: Opening = {},
): Promise<Tab> {
  const page = await context.newPage();
  const id = await worker.evaluate(() => harness.newestTab());
  const tab = new Tab(worker, page, id);
  await opening.before?.(page);
  if ("state" in opening && opening.state) await tab.start(opening.state);
  await page.goto(new URL(path, SITE).href);
  return tab;
}

interface Fixtures {
  open: (path: string, opening?: Opening) => Promise<Tab>;
}

/** One browser for all tests of a worker, one fresh tab for each opening. */
export const test = base.extend<Fixtures, { browserWithLayer: Browser }>({
  browserWithLayer: [
    // biome-ignore lint/correctness/noEmptyPattern: Playwright reads the needed fixtures from this pattern
    async ({}, use) => {
      const browser = await launch();
      await use(browser);
      await browser.close();
    },
    // Closing a browser takes 0.2 s, and more than 20 s when the machine is full of other work.
    { scope: "worker", timeout: 60_000 },
  ],
  open: async ({ browserWithLayer }, use) => {
    const tabs: Tab[] = [];
    await use(async (path, opening = { state: RUNNING }) => {
      const tab = await openTab(browserWithLayer, path, opening);
      tabs.push(tab);
      return tab;
    });
    for (const tab of tabs) {
      await tab.stop().catch(() => undefined);
      await tab.page.close();
    }
  },
});
export { expect } from "@playwright/test";
