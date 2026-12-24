/** Works out exactly what setup writes and what `--remove` takes away. Nothing is changed here. */
import type { Here, Paths } from "../platform/index.js";
import { type Browser, browserProfile, type Exists, findBrowsers } from "./browsers.js";
import { type Launch, launcherFile, launcherText, manifestText } from "./launcher.js";
import { type RegistryCommand, registryAdd, registryRemove } from "./registry.js";

export interface PlannedFile {
  path: string;
  /** What it is for, in the person's words. */
  what: string;
  text: string;
}

export interface SetupPlan {
  launcher: PlannedFile;
  manifests: PlannedFile[];
  /** Windows only. */
  registry: RegistryCommand[];
  browsers: Browser[];
}

export interface PlanRequest {
  where: Here;
  paths: Paths;
  launch: Launch;
  /** Only this browser profile, instead of the installed browsers. */
  profile?: string | undefined;
  exists?: Exists;
}

/** Every place setup could have written to, installed or not. */
export function allBrowsers({ where, paths, profile, exists }: Omit<PlanRequest, "launch">): Browser[] {
  if (profile) return [browserProfile(profile)];
  const folder = launcherFile(paths, where.system).replace(/[\\/][^\\/]*$/, "");
  return findBrowsers(where, folder, exists);
}

export function planSetup(request: PlanRequest): SetupPlan {
  const { where, paths, launch } = request;
  const launcher = launcherFile(paths, where.system);
  const browsers = allBrowsers(request).filter(({ isInstalled }) => isInstalled);
  const text = manifestText(launcher);
  const byPath = new Map(browsers.map(({ name, manifest }) => [manifest, name]));
  return {
    launcher: { path: launcher, what: "Starts Exploroo", text: launcherText(launch, where.system) },
    manifests: [...byPath].map(([path, what]) => ({ path, what, text })),
    registry: browsers.flatMap(({ registryKey, manifest }) =>
      registryKey ? [registryAdd(registryKey, manifest, where.env)] : [],
    ),
    browsers,
  };
}

export function planRegistryRemoval(browsers: readonly Browser[], { env }: Here): RegistryCommand[] {
  return browsers.flatMap(({ registryKey }) => (registryKey ? [registryRemove(registryKey, env)] : []));
}
