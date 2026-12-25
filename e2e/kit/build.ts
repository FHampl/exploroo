/** Builds the hub and the extension once for a run, into folders of their own, so other work cannot change them. */
import { execFileSync } from "node:child_process";
import { cpSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/** Below the hub's package, because the programs look for the speech engine from where they lie. */
export const PROGRAMS = here("../../packages/hub/dist/e2e");
export const EXTENSION = here("../../.artifacts/e2e/extension");
/** The build people get. It asks for each site, and speaks aloud. */
export const REAL_EXTENSION = here("../../.artifacts/e2e/extension-real");
export const ARTIFACTS = here("../../.artifacts");

const node = (...args: string[]) => execFileSync(process.execPath, args, { stdio: "pipe" });

function take(from: string, to: string): void {
  rmSync(to, { recursive: true, force: true });
  cpSync(from, to, { recursive: true });
}

export function buildAll(): void {
  node(here("../../packages/hub/build.mjs"), "--out", PROGRAMS);
  const extension = here("../../packages/extension/build.mjs");
  node(extension);
  take(here("../../packages/extension/dist"), REAL_EXTENSION);
  node(extension, "--test");
  take(here("../../packages/extension/dist-test"), EXTENSION);
}
