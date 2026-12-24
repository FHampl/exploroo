/** The browsers that can start Exploroo, and where each one looks for the note that allows it. */
import { existsSync } from "node:fs";
import { posix, win32 } from "node:path";
import { NATIVE_HOST } from "@exploroo/protocol";
import type { Here } from "../platform/index.js";

interface Known {
  name: string;
  /** Its data folder below `Application Support`. */
  mac: string;
  /** Below `.config`. */
  linux?: string;
  /** Below `HKCU\Software`, and below `AppData\Local` for its data. */
  windows?: string;
  app?: string;
}

/** Paths checked in spikes/bridge/RESULT.md on macOS. The others are from the browsers' documentation. */
const KNOWN: readonly Known[] = [
  {
    name: "Google Chrome",
    mac: "Google/Chrome",
    linux: "google-chrome",
    windows: "Google\\Chrome",
    app: "Google Chrome",
  },
  {
    name: "Microsoft Edge",
    mac: "Microsoft Edge",
    linux: "microsoft-edge",
    windows: "Microsoft\\Edge",
    app: "Microsoft Edge",
  },
  {
    name: "Microsoft Edge Beta",
    mac: "Microsoft Edge Beta",
    linux: "microsoft-edge-beta",
    app: "Microsoft Edge Beta",
  },
  {
    name: "Microsoft Edge Dev",
    mac: "Microsoft Edge Dev",
    linux: "microsoft-edge-dev",
    app: "Microsoft Edge Dev",
  },
  { name: "Microsoft Edge Canary", mac: "Microsoft Edge Canary", app: "Microsoft Edge Canary" },
  { name: "Chromium", mac: "Chromium", linux: "chromium", windows: "Chromium", app: "Chromium" },
  { name: "Chrome for Testing", mac: "Google/ChromeForTesting", linux: "google-chrome-for-testing" },
];

export interface Browser {
  name: string;
  isInstalled: boolean;
  /** The browser reads this file. On Windows it is found through `registryKey`. */
  manifest: string;
  registryKey?: string;
}

/** With `EXPLOROO_HOME` set, the browsers' folders lie below it too, so nothing real is ever touched. */
function browsersHome({ system, home, env }: Here): string {
  const { join } = system === "windows" ? win32 : posix;
  return env.EXPLOROO_HOME ? join(env.EXPLOROO_HOME, "browsers") : home;
}

export type Exists = (path: string) => boolean;

const inProfile = (folder: string) => posix.join(folder, "NativeMessagingHosts", `${NATIVE_HOST}.json`);

export function findBrowsers(where: Here, launcherFolder: string, exists: Exists = existsSync): Browser[] {
  const find = where.system === "windows" ? onWindows : onUnix;
  return KNOWN.flatMap((known) => find(known, { where, launcherFolder, exists }) ?? []);
}

interface Search {
  where: Here;
  launcherFolder: string;
  exists: Exists;
}

function onWindows({ name, windows }: Known, { where, launcherFolder, exists }: Search): Browser | undefined {
  if (!windows) return undefined;
  const { env, home } = where;
  const local = env.EXPLOROO_HOME
    ? browsersHome(where)
    : (env.LOCALAPPDATA ?? win32.join(home, "AppData", "Local"));
  return {
    name,
    isInstalled: exists(win32.join(local, windows, "User Data")),
    manifest: win32.join(launcherFolder, `${NATIVE_HOST}.json`),
    registryKey: `HKCU\\Software\\${windows}\\NativeMessagingHosts\\${NATIVE_HOST}`,
  };
}

function onUnix({ name, mac, linux, app }: Known, { where, exists }: Search): Browser | undefined {
  const isMac = where.system === "mac";
  const data = isMac ? `Library/Application Support/${mac}` : linux && `.config/${linux}`;
  if (!data) return undefined;
  const folder = posix.join(browsersHome(where), data);
  // The apps cannot be moved, so a try-out goes by the folders alone.
  const hasApp = isMac && !where.env.EXPLOROO_HOME && app !== undefined && exists(`/Applications/${app}.app`);
  return { name, isInstalled: hasApp || exists(folder), manifest: inProfile(folder) };
}

/** A browser started with its own profile folder looks only there. */
export function browserProfile(folder: string): Browser {
  return { name: `the profile in ${folder}`, isInstalled: true, manifest: inProfile(folder) };
}
