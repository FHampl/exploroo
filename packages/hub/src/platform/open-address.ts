/** Opens a web address in the person's own browser, for a sign-in. */
import { join } from "node:path";
import { findTool } from "./find-tool.js";
import { SYSTEM } from "./paths.js";
import { launch } from "./processes.js";
import { Refusal } from "./refusal.js";

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** The address comes from outside, so only web addresses pass. Anything else could start another program. */
export function checkedAddress(address: string | URL): string {
  const url = new URL(address);
  if (url.protocol === "https:" || (url.protocol === "http:" && LOOPBACK.has(url.hostname))) return url.href;
  throw new Refusal("Only a secure web address can be opened.");
}

export async function openAddress(address: string | URL): Promise<void> {
  const url = checkedAddress(address);
  if (SYSTEM === "mac") return launch("/usr/bin/open", [url]);
  if (SYSTEM === "windows") {
    const root = process.env.SYSTEMROOT ?? "C:\\Windows";
    return launch(join(root, "System32", "rundll32.exe"), ["url.dll,FileProtocolHandler", url]);
  }
  const opener = await findTool("xdg-open");
  if (!opener) throw new Refusal("No browser could be opened.", "Install xdg-utils, then sign in again.");
  return launch(opener, [url]);
}
