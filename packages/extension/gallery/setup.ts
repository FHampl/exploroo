/** Builds the gallery and starts one browser for all workers. */
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

// biome-ignore lint/style/noDefaultExport: Playwright calls the default export
export default async function setup(): Promise<() => Promise<void>> {
  execFileSync(process.execPath, [fileURLToPath(new URL("../build.mjs", import.meta.url)), "--gallery"]);
  // The full browser that is installed anyway, not the separate headless shell.
  const server = await chromium.launchServer({ channel: "chromium" });
  process.env.GALLERY_BROWSER = server.wsEndpoint();
  // A normal close saves a profile nobody needs, which takes up to ten seconds on a busy disk.
  return () => server.kill();
}
