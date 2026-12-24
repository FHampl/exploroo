/** Finds the full paths that go into the launcher: a Node that stays where it is, and the relay beside this program. */
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

const HOMEBREW = /^(.*)\/Cellar\/(node(?:@\d+)?)\/[^/]+\/bin\/node$/;

/** Homebrew removes the folder of the old version at every update. Its `opt` link always leads to the present one. */
export function lastingNode(node: string, realPath: (path: string) => string = realpathSync): string {
  const [, root, formula] = HOMEBREW.exec(node) ?? [];
  if (!root) return node;
  const link = `${root}/opt/${formula}/bin/node`;
  try {
    return realPath(link) === realPath(node) ? link : node;
  } catch {
    return node;
  }
}

export const relayProgram = () => fileURLToPath(new URL("./relay.js", import.meta.url));

/** `npx` and `pnpm dlx` run from a cache that is cleared without a word. */
export const isTemporary = (program: string) => /[\\/](?:_npx|dlx)[\\/-]/.test(program);
