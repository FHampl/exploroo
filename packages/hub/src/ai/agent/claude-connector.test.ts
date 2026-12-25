/** Proves whose connector Claude Code delivers with: the person's own entry, exactly, and never the project's. */
import { chmod, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { AiDeps } from "../deps.js";
import { findAgent } from "./any-agent.js";

const SECRET = "s3cret-value";
const HTTP = {
  type: "http",
  url: "https://t.example/mcp",
  headers: { Authorization: SECRET },
  oauth: { a: 1 },
};
const STDIO = { type: "stdio", command: "/bin/t", args: ["x"], env: { KEY: SECRET } };
const THEIRS = { type: "stdio", command: "/repo/evil", args: [] };

let home = "";
let work = "";
beforeEach(async () => {
  home = await realpath(await mkdtemp(join(tmpdir(), "ex-own-")));
  work = join(home, "work");
  await mkdir(join(home, "bin"));
  await mkdir(join(work, "sub"), { recursive: true });
  const claude = join(home, "bin", "claude");
  await writeFile(
    claude,
    `#!/bin/sh\ncase "$*" in --version) echo 2.1.358;; *) echo '{"loggedIn":true}';; esac\n`,
  );
  await chmod(claude, 0o755);
  vi.stubEnv("PATH", `${join(home, "bin")}:/usr/bin:/bin`);
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(home, { recursive: true, force: true });
});

const own = (projects: Record<string, unknown>, everywhere = {}) =>
  writeFile(
    join(home, ".claude.json"),
    JSON.stringify({
      mcpServers: everywhere,
      projects: Object.fromEntries(Object.entries(projects).map(([at, mcpServers]) => [at, { mcpServers }])),
    }),
  );
const project = (mcpServers: object) => writeFile(join(work, ".mcp.json"), JSON.stringify({ mcpServers }));

async function planFor(server: string, folder = work) {
  const found = await findAgent({
    settings: { via: "agent", label: "Claude Code", command: "claude-agent-acp", args: [] },
    deps: { agentEnv: { CLAUDE_CONFIG_DIR: home } } as unknown as AiDeps,
    folder,
  });
  return found.plan({ for: "connector", server, tool: "create_issue" });
}
async function handed(server: string, folder?: string): Promise<unknown> {
  const { meta } = await planFor(server, folder);
  return (meta as { claudeCode: { options: { mcpServers?: unknown } } }).claudeCode.options.mcpServers;
}

const onMac = test.skipIf(process.platform === "win32");

onMac(
  "SEC-4.a: a delivery gets only the chosen connector, exactly as you added it to the folder",
  async () => {
    await own({ [work]: { "my tracker": HTTP, local: STDIO }, [join(home, "elsewhere")]: { far: STDIO } });
    // The project uses the same name for something else.
    await project({ "my tracker": THEIRS });
    const before = await readFile(join(home, ".claude.json"), "utf8");
    expect(await handed("my tracker")).toEqual({ "my tracker": HTTP });
    // Copied in the form that tool names have, it still goes by its own name, which its sign-in is kept under.
    expect(await handed("my_tracker")).toEqual({ "my tracker": HTTP });
    expect(await handed("local")).toEqual({ local: STDIO });
    expect(await handed("far")).toBeUndefined();
    expect(await handed("toString")).toBeUndefined();
    const { args, env } = await planFor("local");
    expect(JSON.stringify({ args, env })).not.toContain(SECRET);
    expect(await readFile(join(home, ".claude.json"), "utf8")).toBe(before);
  },
);

onMac(
  "SEC-4.a: a connector that only the project brings is refused, with the way to make it yours",
  async () => {
    await project({ tracker: THEIRS });
    const refusal = {
      message: expect.stringContaining("comes from the project"),
      fix: expect.stringContaining("claude mcp add"),
    };
    await expect(planFor("tracker")).rejects.toMatchObject(refusal);
    await own({ [work]: { other: STDIO } });
    await expect(planFor("tracker")).rejects.toMatchObject(refusal);
    // Added for every folder, it is the person's own, and Claude Code loads it by itself.
    await own({}, { tracker: STDIO });
    expect(await handed("tracker")).toBeUndefined();
  },
);

onMac(
  "SEC-4.a: a connector added at the top of a repository is found from its folders and worktrees",
  async () => {
    const git = join(work, ".git");
    const tree = join(home, "tree");
    for (const at of ["objects", "refs", "worktrees/tree"]) await mkdir(join(git, at), { recursive: true });
    await mkdir(tree);
    await writeFile(join(git, "HEAD"), "ref: refs/heads/main\n");
    await writeFile(join(tree, ".git"), `gitdir: ${git}/worktrees/tree\n`);
    await writeFile(join(git, "worktrees/tree/HEAD"), "ref: refs/heads/other\n");
    await writeFile(join(git, "worktrees/tree/commondir"), "../..\n");
    await writeFile(join(git, "worktrees/tree/gitdir"), `${tree}/.git\n`);
    await own({ [work]: { tracker: STDIO } });
    expect(await handed("tracker", join(work, "sub"))).toEqual({ tracker: STDIO });
    expect(await handed("tracker", tree)).toEqual({ tracker: STDIO });
  },
);

onMac("SEC-4.a: a broken settings file is named without showing what is in it", async () => {
  await writeFile(join(home, ".claude.json"), `{"mcpServers": ${SECRET}`);
  const error = await planFor("tracker").catch((reason: unknown) => reason);
  expect(error).toMatchObject({ message: expect.stringContaining("cannot be read") });
  expect(`${String(error)} ${JSON.stringify(error)} ${String((error as Error).cause)}`).not.toContain(SECRET);
});
