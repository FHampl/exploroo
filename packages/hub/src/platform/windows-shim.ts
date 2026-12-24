/** Reads the small .cmd file that npm and pnpm write on Windows, so its script starts without a command shell. */
import { win32 } from "node:path";
import { Refusal } from "./refusal.js";

const TARGET = /"%(?:~dp0|dp0%)\\?([^"%]+\.(?:js|cjs|mjs|exe))"/gi;

export interface Direct {
  command: string;
  args: string[];
}

/** Windows cannot start a .cmd file without a shell, and a shell would read outside text as commands. */
export function directCommand(shimPath: string, content: string, node: string): Direct {
  const targets = [...content.matchAll(TARGET)]
    .map((match) => match[1] ?? "")
    .filter((target) => win32.basename(target).toLowerCase() !== "node.exe");
  const target = targets[0];
  if (!target) {
    throw new Refusal(
      `${win32.basename(shimPath)} is a command script that cannot be started safely.`,
      "Set the full path of the program's .exe file in the settings.",
    );
  }
  const path = win32.join(win32.dirname(shimPath), target);
  return path.toLowerCase().endsWith(".exe") ? { command: path, args: [] } : { command: node, args: [path] };
}
