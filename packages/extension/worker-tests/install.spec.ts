/** What the browser itself says about a copy that was just installed, before any site is allowed. */
import { expect } from "@playwright/test";
import { test } from "./browser.js";

test.use({ options: { build: "real", args: [], headless: true, hasHub: false } });

/** The page of the browser where a person installs it. Its own door to the errors behind the red button. */
interface Developer {
  updateProfileConfiguration(change: { inDeveloperMode: boolean }): Promise<void>;
  getExtensionInfo(id: string): Promise<{ runtimeErrors: Note[]; manifestErrors: Note[] }>;
  reload(id: string, options: object): Promise<unknown>;
}
type Note = { message: string };
declare const chrome: { developerPrivate: Developer };

test("[CHO-1.d] a fresh copy gives the browser no error to show, also when it starts again", async ({
  started,
}) => {
  const { context, id } = started;
  const list = await context.newPage();
  await list.goto("chrome://extensions");
  await list.evaluate(() => chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true }));
  const errors = () =>
    list.evaluate(async (one) => {
      const { runtimeErrors, manifestErrors } = await chrome.developerPrivate.getExtensionInfo(one);
      return [...runtimeErrors, ...manifestErrors].map(({ message }) => message);
    }, id);
  for (const _start of ["installed", "started again"]) {
    await list.evaluate((one) => chrome.developerPrivate.reload(one, { failQuietly: true }), id);
    // The errors come a moment after the worker has run.
    await list.waitForTimeout(1500);
    expect(await errors()).toEqual([]);
  }
});
