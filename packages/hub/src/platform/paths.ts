/** Where Exploroo keeps things on each system. `EXPLOROO_HOME` moves all of it to one other folder. */
import { homedir } from "node:os";
import { posix, win32 } from "node:path";
import { Refusal } from "./refusal.js";

export type System = "mac" | "windows" | "linux";

export const SYSTEM: System =
  process.platform === "win32" ? "windows" : process.platform === "darwin" ? "mac" : "linux";

export interface Here {
  system: System;
  home: string;
  env: Readonly<Record<string, string | undefined>>;
}

export interface Paths {
  settingsFile: string;
  data: string;
  /** Undelivered remarks and drafts. */
  journal: string;
  /** Pictures of open remarks. */
  evidence: string;
  plugins: string;
  /** Voice and speech packs. */
  packs: string;
  logs: string;
  /** Holds the local socket while a hub runs. */
  run: string;
  /** Encrypted keys, on Windows only. */
  keys: string;
}

export const here = (): Here => ({ system: SYSTEM, home: homedir(), env: process.env });

function roots({ system, home, env }: Here): { config: string; data: string } {
  const { join, isAbsolute } = system === "windows" ? win32 : posix;
  const moved = env.EXPLOROO_HOME;
  if (moved) {
    if (!isAbsolute(moved))
      throw new Refusal("EXPLOROO_HOME must be a full path.", "Start it with / or a drive.");
    return { config: moved, data: join(moved, "data") };
  }
  if (system === "windows") {
    return {
      config: join(env.APPDATA ?? join(home, "AppData", "Roaming"), "Exploroo"),
      data: join(env.LOCALAPPDATA ?? join(home, "AppData", "Local"), "Exploroo"),
    };
  }
  const data = system === "mac" ? "Library/Application Support/Exploroo" : ".local/share/exploroo";
  return { config: join(home, ".config", "exploroo"), data: join(home, data) };
}

export function explorooPaths(where: Here = here()): Paths {
  const { join } = where.system === "windows" ? win32 : posix;
  const { config, data } = roots(where);
  return {
    settingsFile: join(config, "settings.json"),
    data,
    journal: join(data, "pending", "journal.jsonl"),
    evidence: join(data, "pending", "evidence"),
    plugins: join(data, "plugins"),
    packs: join(data, "packs"),
    logs: join(data, "logs"),
    run: join(data, "run"),
    keys: join(data, "keys"),
  };
}
