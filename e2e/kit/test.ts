/** The one fixture of the end-to-end tests: a demo app, a home, a browser and a tester, all thrown away afterwards. */
import { test as base } from "@playwright/test";
import { startDemoApp } from "../../packages/testkit/src/index.js";
import { Desk, type Setup } from "./desk.js";
import { Home } from "./home.js";
import { baseSettings } from "./settings.js";

export const test = base.extend<{ setup: Setup; desk: Desk }>({
  setup: [{}, { option: true }],
  desk: async ({ setup }, use) => {
    const [home, demo] = await Promise.all([
      Home.make(),
      startDemoApp({
        hosts: { shop: "shop.test", billing: "billing.test" },
        slowMs: 50,
        ...(setup.pages ? { pages: setup.pages } : {}),
      }),
    ]);
    const desk = new Desk(home, demo, setup);
    const sites = setup.knowsSite === false ? [] : [{ origin: demo.shop }];
    await home.write({ ...baseSettings(home), sites, ...setup.settings?.(home) });
    if (setup.installed !== false) {
      const { code, output } = await home.command("setup", "--yes", "--profile", desk.profile);
      if (code !== 0) throw new Error(output);
    }
    await use(desk);
    await desk.close();
  },
});

/** A home for tests that need the hub and no browser. */
export const hubTest = base.extend<{ home: Home }>({
  // biome-ignore lint/correctness/noEmptyPattern: Playwright reads the fixtures it needs from this pattern
  home: async ({}, use) => {
    const home = await Home.make();
    await use(home);
    await home.remove();
  },
});

export { expect } from "@playwright/test";
