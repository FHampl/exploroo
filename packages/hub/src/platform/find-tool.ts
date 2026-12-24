/** Finds a program the person installed, also when the browser started the hub with almost no PATH. */
import { constants } from "node:fs";
import { access, stat } from "node:fs/promises";
import { posix, win32 } from "node:path";
import { searchPath, toolFolders, versionedFolders } from "./child-env.js";
import { type Here, here } from "./paths.js";
import { runCommand } from "./processes.js";

const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/;
const MARK = "exploroo-found:";
const SHELLS = /\/(?:ba|z|da|k)?sh$/;

async function isProgram(path: string): Promise<boolean> {
  try {
    await access(path, constants.X_OK);
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}

async function firstProgram(folders: string[], names: string[], where: Here): Promise<string | undefined> {
  const { join } = where.system === "windows" ? win32 : posix;
  for (const folder of folders) {
    for (const name of names) {
      const path = join(folder, name);
      if (await isProgram(path)) return path;
    }
  }
  return undefined;
}

/** The last resort: the person's own shell knows folders that no list does. Slow, so it has a time limit. */
async function askLoginShell(name: string, where: Here): Promise<string | undefined> {
  const shell = where.env.SHELL;
  if (where.system === "windows" || !shell || !SHELLS.test(shell)) return undefined;
  const script = `printf '\\n${MARK}%s\\n' "$(command -v -- "$1")"`;
  const answer = await runCommand({
    command: shell,
    args: ["-l", "-i", "-c", script, "exploroo", name],
    env: { HOME: where.home },
    timeoutMs: 4000,
  }).catch(() => undefined);
  const line = answer?.output.split("\n").findLast((candidate) => candidate.startsWith(MARK));
  const path = line?.slice(MARK.length).trim();
  return path && posix.isAbsolute(path) && (await isProgram(path)) ? path : undefined;
}

/** The full path of a program, given its name or a full path. `undefined` when it is not installed. */
export async function findTool(nameOrPath: string, where: Here = here()): Promise<string | undefined> {
  const { isAbsolute } = where.system === "windows" ? win32 : posix;
  if (isAbsolute(nameOrPath)) return (await isProgram(nameOrPath)) ? nameOrPath : undefined;
  if (!NAME.test(nameOrPath)) return undefined;
  const names =
    where.system === "windows" && !/\.(exe|cmd)$/i.test(nameOrPath)
      ? [`${nameOrPath}.exe`, `${nameOrPath}.cmd`]
      : [nameOrPath];
  return (
    (await firstProgram([...searchPath(where), ...toolFolders(where)], names, where)) ??
    (await firstProgram(await versionedFolders(where), names, where)) ??
    (await askLoginShell(nameOrPath, where))
  );
}
