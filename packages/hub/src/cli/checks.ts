/** The things doctor looks at. Each check answers with what it saw, and how to fix it when it is not right. */
import { existsSync } from "node:fs";
import type { Health } from "@exploroo/core";
import { EXTENSION_IDS } from "@exploroo/protocol";
import { openAi } from "../ai/index.js";
import { fileSize, folderSize, freeSpace, type Here, readText, runCommand } from "../platform/index.js";
import { toolSchema } from "../runtime/couriers.js";
import type { Browser } from "./browsers.js";
import { type Launch, launcherFile, readLauncher } from "./launcher.js";
import { leadsToManifest } from "./registry.js";
import { allBrowsers } from "./setup-plan.js";
import type { Around } from "./surroundings.js";

const SETUP = "Run exploroo setup.";
const HUB_WITHIN_MS = 25_000;
const LITTLE_ROOM = 300_000_000;

export async function readInstalled({ paths, where }: Around): Promise<Launch | undefined> {
  const text = await readText(launcherFile(paths, where.system), 100_000).catch(() => undefined);
  return text === undefined ? undefined : readLauncher(text, where.system);
}

export async function checkSettings({ settings, paths }: Around): Promise<Health> {
  const problems = settings.problems();
  if (problems.length > 0)
    return { ready: false, says: problems.join(" "), fix: "exploroo settings shows the line." };
  const isThere = (await fileSize(paths.settingsFile)) > 0;
  return {
    ready: true,
    says: isThere ? paths.settingsFile : "The defaults are in use. You have no settings file yet.",
  };
}

/** "Chrome, Edge and Chromium". */
export const inOneLine = (names: string[]) => names.join(", ").replace(/, ([^,]*)$/, " and $1");

type Allowed = "right" | "missing" | "others";

/** Whom the browser lets start Exploroo. Any extension beside our own is one too many. */
async function whoIsAllowed(manifest: string, launcher: string): Promise<Allowed> {
  try {
    const { path, allowed_origins: allowed } = JSON.parse((await readText(manifest, 100_000)) ?? "{}");
    const wanted = EXTENSION_IDS.map((id) => `chrome-extension://${id}/`);
    if (!Array.isArray(allowed)) return "missing";
    if (!allowed.every((one) => wanted.includes(one))) return "others";
    return path === launcher && wanted.every((one) => allowed.includes(one)) ? "right" : "missing";
  } catch {
    return "missing";
  }
}

/** Windows leads a browser to its manifest through the registry, which a try-out leaves alone. */
const isRegistered = async ({ registryKey: key, manifest }: Browser, { env }: Here) =>
  !key || env.EXPLOROO_HOME !== undefined || leadsToManifest({ key, manifest, env });

export async function checkBrowsers(around: Around, profile?: string): Promise<Health> {
  const { paths, where } = around;
  const launcher = launcherFile(paths, where.system);
  const installed = allBrowsers({ where, paths, profile }).filter(({ isInstalled }) => isInstalled);
  if (installed.length === 0) {
    const fix = "Install Chrome, Edge or Chromium, open it once, then run exploroo setup.";
    return { ready: false, says: "No browser was found that Exploroo works with.", fix };
  }
  const states = await Promise.all(
    installed.map(async (browser) => ({
      name: browser.name,
      allowed: (await isRegistered(browser, where))
        ? await whoIsAllowed(browser.manifest, launcher)
        : "missing",
    })),
  );
  const names = (allowed: Allowed) =>
    inOneLine(states.filter((one) => one.allowed === allowed).map(({ name }) => name));
  if (names("others")) {
    const says = `In ${names("others")}, other extensions may start Exploroo too.`;
    return { ready: false, says, fix: "Run exploroo setup. After that only Exploroo's own extension may." };
  }
  if (names("missing")) return { ready: false, says: `Not set up for ${names("missing")}.`, fix: SETUP };
  return { ready: true, says: `Set up for ${names("right")}.` };
}

/** Starts the relay the way the browser does, and with it the hub. */
export async function checkHub(around: Around): Promise<Health> {
  const launch = await readInstalled(around);
  if (!launch) return { ready: false, says: "The launcher for your browser is missing.", fix: SETUP };
  if (!existsSync(launch.node)) {
    const says = `Your browser starts Exploroo with ${launch.node}, and that Node is gone.`;
    return { ready: false, says, fix: "Run exploroo setup again. It takes the Node you use now." };
  }
  if (!existsSync(launch.relay)) {
    return {
      ready: false,
      says: `Exploroo is no longer at ${launch.relay}.`,
      fix: "Run exploroo setup again.",
    };
  }
  const isWindows = around.where.system === "windows";
  const home = launch.home ? ["--home", launch.home] : [];
  // A batch file needs a command shell, so on Windows its content is started instead.
  const start = isWindows
    ? { command: launch.node, args: [launch.relay, ...home, "--check"] }
    : { command: launcherFile(around.paths, around.where.system), args: ["--check"] };
  const { code } = await runCommand({ ...start, timeoutMs: HUB_WITHIN_MS }).catch(() => ({ code: 1 }));
  if (code === 0) return { ready: true, says: "Your browser can start Exploroo, and it answers." };
  const fix = `Look at ${around.paths.logs} for the reason, then run exploroo setup again.`;
  return { ready: false, says: "Exploroo did not start.", fix };
}

/** A model is asked whether it takes the key. An agent is only asked for its version and its sign-in. */
export async function checkAi({ settings, probes, aiDeps }: Around): Promise<Health> {
  const { ai, ais } = settings.book.current;
  const chosen = ais[ai];
  if (!chosen) return { ready: false, says: "No AI is chosen.", fix: "Choose one in the panel." };
  const found = await probes.ai(ai, chosen);
  if (!found.ready || chosen.via === "agent") return found;
  const model = openAi(chosen, aiDeps);
  const tools = { call: async () => ({ ok: false, text: "" }) };
  const health = await model.start({ instructions: "", tools });
  await model.stop();
  return health;
}

export async function checkDestination({ settings, probes, keychain }: Around): Promise<Health> {
  const { destination, destinations } = settings.book.current;
  const chosen = destinations[destination];
  if (!chosen) return { ready: false, says: "No destination is chosen.", fix: "Choose one in the panel." };
  const found = await probes.destination(destination, chosen);
  if (!found.ready || chosen.kind !== "connector" || chosen.heldBy === "agent") return found;
  const schema = await toolSchema(destination, chosen, keychain);
  if (schema.ok) return { ready: true, says: `${chosen.label} answers and offers ${chosen.tool}.` };
  return { ready: false, says: schema.problem, ...(schema.fix ? { fix: schema.fix } : {}) };
}

const size = (bytes: number) =>
  bytes >= 1e9 ? `${Math.round(bytes / 1e9)} GB` : `${Math.round(bytes / 1e6)} MB`;

export async function checkDisk({ settings, paths }: Around): Promise<Health> {
  const cap = settings.book.current.storage.capMegabytes * 1e6;
  const used = await folderSize(paths.evidence);
  const free = await freeSpace(paths.data);
  const room = free === undefined ? "" : ` This disk has ${size(free)} free.`;
  const says = `Pictures of open remarks use ${size(used)} of ${size(cap)}.${room}`;
  if (used >= cap) return { ready: false, says, fix: "Send or dismiss waiting drafts in the panel." };
  if (free !== undefined && free < LITTLE_ROOM)
    return { ready: false, says, fix: "Make some room on this disk." };
  return { ready: true, says };
}
