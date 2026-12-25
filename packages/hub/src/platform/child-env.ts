/** The clean environment of child processes, and the folders where people's tools live. */
import { delimiter, dirname, posix, win32 } from "node:path";
import { listFolder } from "./files.js";
import { type Here, here } from "./paths.js";

const KEPT = ["HOME", "USER", "LOGNAME", "SHELL", "LANG", "LC_ALL", "LC_CTYPE", "TMPDIR", "TZ"];
const KEPT_WINDOWS = [
  "APPDATA",
  "COMSPEC",
  "HOMEDRIVE",
  "HOMEPATH",
  "LOCALAPPDATA",
  "PATHEXT",
  "PROGRAMDATA",
  "PROGRAMFILES",
  "SYSTEMDRIVE",
  "SYSTEMROOT",
  "TEMP",
  "TMP",
  "USERNAME",
  "USERPROFILE",
  "WINDIR",
];

/** Where installers put commands. A browser starts the hub with almost no PATH, so these are looked at directly. */
export function toolFolders({ system, home, env }: Here): string[] {
  if (system === "windows") {
    const { join } = win32;
    const local = env.LOCALAPPDATA ?? join(home, "AppData", "Local");
    const roaming = env.APPDATA ?? join(home, "AppData", "Roaming");
    return [
      join(home, ".local", "bin"),
      join(roaming, "npm"),
      join(local, "pnpm"),
      join(local, "Volta", "bin"),
      join(local, "Microsoft", "WinGet", "Links"),
      join(home, "scoop", "shims"),
      join(home, ".bun", "bin"),
      join(env.PROGRAMFILES ?? "C:\\Program Files", "nodejs"),
      join(env.SYSTEMROOT ?? "C:\\Windows", "System32"),
    ];
  }
  const own = [
    ".local/bin",
    "Library/pnpm",
    ".local/share/pnpm",
    ".npm-global/bin",
    ".volta/bin",
    ".bun/bin",
    ".local/share/mise/shims",
    ".asdf/shims",
  ].map((folder) => posix.join(home, folder));
  return [...own, "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin", "/usr/sbin", "/sbin"];
}

const byVersion = (a: string, b: string) => b.localeCompare(a, "en", { numeric: true });

/** Version managers keep one folder for each version of Node. Newest first. */
export async function versionedFolders({ system, home, env }: Here): Promise<string[]> {
  const { join } = system === "windows" ? win32 : posix;
  const places: [string, string][] = [
    [join(env.NVM_DIR ?? join(home, ".nvm"), "versions", "node"), "bin"],
    [join(home, ".local", "share", "fnm", "node-versions"), "installation/bin"],
    [join(home, "Library", "Application Support", "fnm", "node-versions"), "installation/bin"],
    [join(env.APPDATA ?? join(home, "AppData", "Roaming"), "fnm", "node-versions"), "installation"],
    [join(env.APPDATA ?? join(home, "AppData", "Roaming"), "nvm"), "."],
  ];
  const found = await Promise.all(
    places.map(async ([folder, below]) => {
      const entries = await listFolder(folder).catch(() => []);
      const versions = entries.filter((entry) => entry.folder && /^v?\d/.test(entry.name));
      return versions
        .map(({ name }) => name)
        .sort(byVersion)
        .map((name) => join(folder, name, below));
    }),
  );
  return found.flat();
}

/** Only full paths count: a relative entry in PATH would run whatever the current folder holds. */
export function searchPath({ system, env }: Here): string[] {
  const { isAbsolute, delimiter: between } = system === "windows" ? win32 : posix;
  return (env.PATH ?? env.Path ?? "").split(between).filter((folder) => isAbsolute(folder));
}

/**
 * What a child process sees: the basics, a PATH that finds its own tools, and what is listed. Nothing else, so no key
 * from the person's shell reaches a program that was not given it.
 */
export function childEnv(command: string, listed: Record<string, string> = {}): Record<string, string> {
  const where = here();
  const env: Record<string, string> = {};
  for (const name of where.system === "windows" ? KEPT_WINDOWS : KEPT) {
    const value = where.env[name];
    if (value !== undefined) env[name] = value;
  }
  env.PATH = [
    ...new Set([dirname(command), ...searchPath(where), ...toolFolders(where), dirname(process.execPath)]),
  ].join(delimiter);
  return { ...env, ...listed };
}

/** Windows adds these to every process that was started without them, so they are given, with nothing in them. */
const ADDED_BY_WINDOWS = "HOMEDRIVE HOMEPATH LOGONSERVER PATH TEMP USERDOMAIN USERNAME USERPROFILE".split(
  " ",
);

/** For code nobody but an AI wrote: not even your home folder or name. */
export function bareEnv(): Record<string, string> {
  const root = process.env.SYSTEMROOT;
  if (!root) return {};
  return { ...Object.fromEntries(ADDED_BY_WINDOWS.map((name) => [name, ""])), SYSTEMROOT: root };
}
