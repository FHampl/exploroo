/** Shows a text file in the person's text editor, which can never run what is in it. */
import { isAbsolute, join } from "node:path";
import { findTool } from "./find-tool.js";
import { SYSTEM } from "./paths.js";
import { launch } from "./processes.js";
import { Refusal } from "./refusal.js";

const TEXT = /\.(md|markdown|txt)$/i;

/** Only a full path to a text file passes. */
export function checkedFile(path: string): string {
  if (isAbsolute(path) && TEXT.test(path)) return path;
  throw new Refusal("Only a Markdown or text file can be opened.", "Open it yourself from its folder.");
}

export async function openTextFile(path: string): Promise<void> {
  const file = checkedFile(path);
  if (SYSTEM === "mac") return launch("/usr/bin/open", ["-t", file]);
  if (SYSTEM === "windows")
    return launch(join(process.env.SYSTEMROOT ?? "C:\\Windows", "System32", "notepad.exe"), [file]);
  const opener = await findTool("xdg-open");
  if (!opener) throw new Refusal("The file could not be opened.", "Install xdg-utils, then try again.");
  return launch(opener, [file]);
}
