/** The small script the browser starts. It holds the full paths, because a browser starts programs with almost no PATH. */
import { posix, win32 } from "node:path";
import { EXTENSION_IDS, NATIVE_HOST } from "@exploroo/protocol";
import type { Paths, System } from "../platform/index.js";

export interface Launch {
  node: string;
  relay: string;
  /** Set when settings and data were moved to another folder. */
  home?: string | undefined;
}

export function launcherFile({ data }: Paths, system: System): string {
  return system === "windows"
    ? win32.join(data, "bin", "exploroo-relay.bat")
    : posix.join(data, "bin", "exploroo-relay");
}

const forShell = (text: string) => `'${text.replaceAll("'", "'\\''")}'`;
/** A path cannot hold a quote on Windows, and a percent sign would name a variable. */
const forBatch = (text: string) => `"${text.replaceAll("%", "%%")}"`;

export function launcherText({ node, relay, home }: Launch, system: System): string {
  const quoted = system === "windows" ? forBatch : forShell;
  const words = [quoted(node), quoted(relay), ...(home ? ["--home", quoted(home)] : [])].join(" ");
  return system === "windows" ? `@echo off\r\n${words} %*\r\n` : `#!/bin/sh\nexec ${words} "$@"\n`;
}

/** `undefined` when this is not a launcher that setup wrote. */
export function readLauncher(text: string, system: System): Launch | undefined {
  const words =
    system === "windows"
      ? [...text.matchAll(/"([^"]*)"/g)].map(([, word = ""]) => word.replaceAll("%%", "%"))
      : [...text.matchAll(/'((?:[^']|'\\'')*)'/g)].map(([, word = ""]) => word.replaceAll("'\\''", "'"));
  const [node, relay, home] = words;
  return node && relay ? { node, relay, home } : undefined;
}

/** The note that lets only our extension start the launcher. */
export function manifestText(launcher: string): string {
  const manifest = {
    name: NATIVE_HOST,
    description: "Exploroo, an overlay for exploratory testing",
    path: launcher,
    type: "stdio",
    allowed_origins: EXTENSION_IDS.map((id) => `chrome-extension://${id}/`),
  };
  return `${JSON.stringify(manifest, null, 2)}\n`;
}
