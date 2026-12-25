/** The folder that relative paths of a destination start from, and the project whose settings may narrow yours. */
import { homedir } from "node:os";
import { join } from "node:path";
import type { Settings } from "@exploroo/protocol";

/** The folder linked to the AI in use. */
export function linkedFolder(settings: Settings): string | undefined {
  const ai = settings.ais[settings.ai];
  return ai?.via === "agent" ? ai.folder : undefined;
}

/** Easy to find in any window that asks for a file. */
function ownFolder(): string {
  const moved = process.env.EXPLOROO_HOME;
  return moved ? join(moved, "issues") : join(homedir(), "Exploroo");
}

/** Without a linked project, issues go to a folder of their own. */
export const issuesFolder = (settings: Settings): string => linkedFolder(settings) ?? ownFolder();

/** Never in the project, where they could end up in its repository. */
export const uploadsFolder = (): string => join(ownFolder(), "pictures to upload");
