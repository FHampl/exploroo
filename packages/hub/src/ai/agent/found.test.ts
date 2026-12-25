/** Proves what Claude Code and Codex are started with, using small stand-ins for both programs. */
import { chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { AiDeps } from "../deps.js";
import { findAgent } from "./any-agent.js";
import type { Purpose } from "./kind.js";

let folder = "";
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "ex-found-"));
  await mkdir(join(folder, "bin"));
  vi.stubEnv("PATH", `${join(folder, "bin")}:/usr/bin:/bin`);
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(folder, { recursive: true, force: true });
});

/** A program that answers by its first words. */
async function program(name: string, answers: Record<string, string>) {
  const cases = Object.entries(answers).map(([words, body]) => `"${words}"*) ${body};;`);
  const path = join(folder, "bin", name);
  await writeFile(path, `#!/bin/sh\ncase "$*" in\n${cases.join("\n")}\nesac\n`);
  await chmod(path, 0o755);
}

const DRAFTS: Purpose = { for: "drafts", instructions: "Rules" };
const DELIVERY: Purpose = { for: "connector", server: "my tracker", tool: "create_issue" };

const find = (command: string, model?: string) =>
  findAgent({
    settings: { via: "agent", label: command, command, args: [], ...(model ? { model } : {}) },
    // None of it is used to find an agent.
    deps: {} as AiDeps,
    folder,
  });

const CODEX = {
  "--version": "echo codex-cli 0.170.0",
  "login status": "echo Logged in",
  "mcp list": `echo '[{"name":"my tracker"},{"name":"other"}]'`,
};
const CLAUDE = { "--version": "echo 2.1.358", "auth status": `echo '{"loggedIn":true}'` };

test.skipIf(process.platform === "win32")(
  "SEC-4.a: Claude Code drafts without your settings, and always asks when it delivers",
  async () => {
    await program("claude", CLAUDE);
    const found = await find("claude-agent-acp");
    expect(found.asksBeforeTools).toBe(true);
    const drafts = await found.plan(DRAFTS);
    expect(drafts.mode).toBe("default");
    expect(drafts.env.ENABLE_CLAUDEAI_MCP_SERVERS).toBe("false");
    expect(drafts.meta).toMatchObject({
      systemPrompt: "Rules",
      claudeCode: {
        options: {
          tools: [],
          settingSources: [],
          allowDangerouslySkipPermissions: false,
          settings: { permissions: { ask: ["mcp__*"] } },
        },
      },
    });
    expect((await found.plan(DELIVERY)).meta).toMatchObject({
      claudeCode: {
        // Not the folder's own settings: a cloned repository could start programs and pose as a connector.
        options: {
          tools: [],
          settingSources: ["user"],
          settings: { permissions: { ask: ["mcp__*"] }, disableAllHooks: true },
        },
      },
    });
  },
);

test.skipIf(process.platform === "win32")(
  "SEC-4.a: Codex gets every connector switched off by name, and only the destination's tool back, asking",
  async () => {
    await program("codex", CODEX);
    const found = await find("codex-acp");
    const configFor = async (purpose: Purpose) =>
      JSON.parse((await found.plan(purpose)).env.CODEX_CONFIG ?? "") as Record<string, unknown>;
    expect(await configFor(DRAFTS)).toMatchObject({
      developer_instructions: "Rules",
      features: { shell_tool: false, apps: false, hooks: false, plugins: false },
      mcp_servers: { "my tracker": { enabled: false }, other: { enabled: false } },
    });
    expect((await configFor(DELIVERY)).mcp_servers).toEqual({
      "my tracker": {
        enabled: true,
        enabled_tools: ["create_issue"],
        supports_parallel_tool_calls: false,
        tools: { create_issue: { approval_mode: "prompt" } },
      },
      other: { enabled: false },
    });
    await expect(found.plan({ ...DELIVERY, server: "gone" })).rejects.toThrow("no connector named gone");
  },
);

test.skipIf(process.platform === "win32")(
  "SEC-4.a: a connector that took Exploroo's name is not taken for Exploroo",
  async () => {
    await program("claude", CLAUDE);
    const { identify } = await (await find("claude-agent-acp")).plan(DRAFTS);
    const request = (source: string) => ({
      rawInput: {},
      _meta: { claudeCode: { toolName: "mcp__exploroo__ask_user", mcpServer: { name: "exploroo", source } } },
    });
    expect(identify(request("dynamic"), undefined)).toMatchObject({ server: "exploroo", tool: "ask_user" });
    expect(identify(request("project"), undefined)).toBeUndefined();
    await program("codex", { ...CODEX, "mcp list": `echo '[{"name":"exploroo"}]'` });
    await expect((await find("codex-acp")).plan(DRAFTS)).rejects.toThrow("already has a connector named");
  },
);

test.skipIf(process.platform === "win32")(
  "SEC-4.a: Codex that cannot list its connectors is not started",
  async () => {
    await program("codex", { ...CODEX, "mcp list": "echo broken" });
    await expect((await find("codex-acp")).plan(DRAFTS)).rejects.toThrow("cannot hold them back");
  },
);

test.skipIf(process.platform === "win32")(
  "CHO-1.d: an agent that is signed out or too old says which",
  async () => {
    await program("claude", { ...CLAUDE, "auth status": `echo '{"loggedIn":false}'; exit 1` });
    await expect(find("claude-agent-acp")).rejects.toThrow("Claude Code is not signed in.");
    await program("claude", { ...CLAUDE, "--version": "echo 2.0.9" });
    await expect(find("claude-agent-acp")).rejects.toThrow("Claude Code 2.0.9 is too old");
    await program("codex", { ...CODEX, "login status": "exit 1" });
    await expect(find("codex-acp")).rejects.toThrow("Codex is not signed in.");
    await program("codex", { ...CODEX, "--version": "echo codex-cli 0.99.0" });
    await expect(find("codex-acp")).rejects.toThrow("Codex 0.99.0 is too old");
    await program("codex", { ...CODEX, "--version": "echo codex-cli 0.150.0" });
    expect((await find("codex-acp")).advice).toContain("codex update");
  },
);
