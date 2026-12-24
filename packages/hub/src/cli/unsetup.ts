/** `exploroo setup --remove`: takes back what setup wrote, and leaves everything that is not ours. */
import { rmdir } from "node:fs/promises";
import { dirname } from "node:path";
import { listFolder, readText, remove } from "../platform/index.js";
import { launcherFile } from "./launcher.js";
import { type RegistryCommand, runRegistry } from "./registry.js";
import type { SetupOptions } from "./setup.js";
import { allBrowsers, planRegistryRemoval } from "./setup-plan.js";
import type { Around } from "./surroundings.js";

/** A file with our name that leads somewhere else was not written by this setup. */
async function leadsTo(launcher: string, manifest: string): Promise<boolean> {
  try {
    const text = await readText(manifest, 100_000);
    return text !== undefined && (JSON.parse(text) as { path?: unknown }).path === launcher;
  } catch {
    return false;
  }
}

/** The browser's folder for such files is taken away when nothing else is in it. */
async function removeWithFolder(path: string): Promise<void> {
  await remove(path);
  if ((await listFolder(dirname(path))).length === 0) await rmdir(dirname(path)).catch(() => {});
}

interface Ours {
  files: string[];
  registry: RegistryCommand[];
}

async function findOurs({ where, paths }: Around, profile: string | undefined): Promise<Ours> {
  const launcher = launcherFile(paths, where.system);
  const browsers = allBrowsers({ where, paths, profile });
  const files = new Set<string>();
  for (const { manifest } of browsers) if (await leadsTo(launcher, manifest)) files.add(manifest);
  const isRegistered = files.size > 0 && !where.env.EXPLOROO_HOME;
  // Other browsers may still use the launcher when only one profile is taken back.
  if (!profile && (await readText(launcher, 100_000)) !== undefined) files.add(launcher);
  return { files: [...files], registry: isRegistered ? planRegistryRemoval(browsers, where) : [] };
}

export async function removeSetup(around: Around, { yes, profile }: SetupOptions): Promise<number> {
  const { terminal, paths } = around;
  const { files, registry } = await findOurs(around, profile);
  if (files.length === 0) {
    terminal.say("There is nothing to remove. Exploroo is not set up here.");
    return 0;
  }
  const entries = registry.map(({ args }) => `reg ${args.join(" ")}`);
  terminal.say(`This removes:\n\n${[...files, ...entries].map((one) => `  ${one}`).join("\n")}\n`);
  if (!yes && !(await terminal.agrees("Remove them?"))) {
    terminal.say("Nothing was removed.");
    if (!terminal.isInteractive) terminal.say("Add --yes to remove them without being asked.");
    return 1;
  }
  // An entry that is missing already is as good as removed.
  for (const command of registry) await runRegistry(command);
  for (const file of files) await removeWithFolder(file);
  terminal.say("Removed. Your browser no longer starts Exploroo.");
  terminal.say(`Your settings stay in ${paths.settingsFile}`);
  terminal.say(`Drafts and remarks that are not sent yet stay in ${paths.data}`);
  return 0;
}
