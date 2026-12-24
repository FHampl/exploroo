/** The folder that relative paths of a destination start from, and the project whose settings may narrow yours. */
import { homedir } from "node:os";
import { join } from "node:path";
import type { Settings } from "@exploroo/protocol";

/** The folder linked to the AI in use. */
export function linkedFolder(settings: Settings): string | undefined {
  const ai = settings.ais[settings.ai];
  return ai?.via === "agent" ? ai.folder : undefined;
}

/** Without a linked project, issues go to a folder of their own that is easy to find. */
export function issuesFolder(settings: Settings): string {
  const moved = process.env.EXPLOROO_HOME;
  return linkedFolder(settings) ?? (moved ? join(moved, "issues") : join(homedir(), "Exploroo"));
}
