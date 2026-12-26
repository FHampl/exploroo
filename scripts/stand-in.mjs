/** Lets a live run use the real Claude Code with a stand-in tracker, and with none of the person's own connectors. */
import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/** The hub looks for connectors in a home of its own. Claude Code itself runs in the real one, for its sign-in. */
export function useStandIn(home) {
  const place = join(home.folder, "person");
  const tools = join(place, ".local", "bin");
  const claude = execFileSync("/usr/bin/which", ["claude"], { encoding: "utf8" }).trim();
  mkdirSync(tools, { recursive: true });
  writeFileSync(join(tools, "claude"), `#!/bin/sh\nHOME='${homedir()}' exec '${claude}' "$@"\n`);
  chmodSync(join(tools, "claude"), 0o755);
  const mcpServers = { "stand-in": { type: "stdio", ...home.trackerStart } };
  writeFileSync(join(place, ".claude.json"), JSON.stringify({ projects: { [place]: { mcpServers } } }));
  process.env.HOME = place;
  process.env.PATH = `${tools}:${process.env.PATH}`;
  return place;
}
