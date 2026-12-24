/** Proves that children get a clean environment, no shell, a time limit, and end with the hub. */
import { chmod, mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { findTool, runCommand, startProcess } from "./index.js";
import { directCommand } from "./windows-shim.js";

const posix = process.platform !== "win32";
const node = process.execPath;
let folder: string;
beforeEach(async () => {
  folder = await realpath(await mkdtemp(join(tmpdir(), "ex-run-")));
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(folder, { recursive: true, force: true });
});

const isAlive = (pid: number) => {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
};

async function program(path: string, text = "#!/bin/sh\necho hi\n"): Promise<string> {
  await mkdir(join(path, ".."), { recursive: true });
  await writeFile(path, text);
  await chmod(path, 0o755);
  return path;
}

test("a child sees only the basics and what is listed", async () => {
  vi.stubEnv("SECRET_API_KEY", "do-not-pass");
  const args = ["-p", "JSON.stringify(process.env)"];
  const { output } = await runCommand({ command: node, args, env: { LISTED: "yes" }, timeoutMs: 5000 });
  const env = JSON.parse(output);
  expect(env.LISTED).toBe("yes");
  expect(output).not.toContain("do-not-pass");
  const bare = await runCommand({ command: node, args, bare: true, timeoutMs: 5000 });
  expect(JSON.parse(bare.output).HOME).toBeUndefined();
});

test("arguments are never read by a shell, and a bare name is refused", async () => {
  const text = `$(touch ${join(folder, "made")}); "x" & y`;
  const { output } = await runCommand({
    command: node,
    args: ["-p", "process.argv[1]", text],
    timeoutMs: 5000,
  });
  expect(output.trim()).toBe(text);
  await expect(startProcess({ command: "node" })).rejects.toThrow("full path");
  await expect(startProcess({ command: join(folder, "none") })).rejects.toThrow("could not be started");
});

test("a command that hangs or floods is ended", async () => {
  const hang = runCommand({ command: node, args: ["-e", "setInterval(()=>{},9)"], timeoutMs: 200 });
  await expect(hang).rejects.toThrow("in time");
  const args = ["-e", "setInterval(()=>process.stdout.write('x'.repeat(9999)),1)"];
  await expect(runCommand({ command: node, args, timeoutMs: 5000, maxBytes: 50_000 })).rejects.toThrow(
    "too much",
  );
});

const STUBBORN = `
  const { spawn } = require("node:child_process");
  const child = spawn(process.execPath, ["-e", "process.on('SIGTERM',()=>{});setInterval(()=>{},9)"], { stdio: "ignore" });
  process.on("SIGTERM", () => {});
  console.log(child.pid);
  setInterval(() => {}, 9);
`;

test("stopping ends the child and everything it started, also when they do not listen", async () => {
  const child = await startProcess({ command: node, args: ["-e", STUBBORN] });
  const [first] = await child.output.take(1).toArray();
  const grandchild = Number(String(first));
  expect(isAlive(grandchild)).toBe(true);
  await child.stop(150);
  await vi.waitFor(() => expect(isAlive(grandchild)).toBe(false));
  expect(isAlive(child.pid)).toBe(false);
});

test.runIf(posix).each(["SIGTERM", "exit"])(
  "[SPD-3.d] no child outlives a hub that ends by %s",
  async (how) => {
    const module = pathToFileURL(join(import.meta.dirname, "processes.ts")).href;
    const hub = join(folder, "hub.mjs");
    const end = how === "exit" ? "process.exit(0)" : "process.kill(process.pid, 'SIGTERM')";
    await writeFile(
      hub,
      `import { register } from "node:module";
     register("data:text/javascript," + encodeURIComponent(\`export const resolve = (name, context, next) =>
       next(name.startsWith(".") ? name.replace(/\\\\.js$/, ".ts") : name, context);\`));
     const { startProcess } = await import(${JSON.stringify(module)});
     const child = await startProcess({ command: process.execPath, args: ["-e", ${JSON.stringify(STUBBORN)}] });
     child.output.once("data", (pid) => { console.log(child.pid + " " + String(pid).trim()); setTimeout(() => ${end}, 50); });`,
    );
    const { output } = await runCommand({ command: node, args: ["--no-warnings", hub], timeoutMs: 8000 });
    const pids = output.trim().split(" ").map(Number);
    expect(pids).toHaveLength(2);
    await vi.waitFor(() => expect(pids.some(isAlive)).toBe(false));
  },
);

test.runIf(posix)(
  "a tool is found with an empty PATH: usual folders, version managers, then the shell",
  async () => {
    const where = { system: "linux", home: folder, env: { PATH: "relative:." } } as const;
    expect(await findTool("ex-tool", where)).toBeUndefined();
    const hidden = await program(join(folder, "odd", "ex-tool"));
    const shell = await program(
      join(folder, "bin", "sh"),
      `#!/bin/sh\necho noise\nPATH=${join(folder, "odd")}:/bin:/usr/bin exec /bin/sh "$3" "$4" "$5" "$6"\n`,
    );
    const withShell = { ...where, env: { ...where.env, SHELL: shell } };
    expect(await findTool("ex-tool", withShell)).toBe(hidden);
    await program(join(folder, ".nvm/versions/node/v9.1.0/bin/ex-tool"));
    const newest = await program(join(folder, ".nvm/versions/node/v24.1.0/bin/ex-tool"));
    expect(await findTool("ex-tool", where)).toBe(newest);
    const local = await program(join(folder, ".local/bin/ex-tool"));
    expect(await findTool("ex-tool", where)).toBe(local);
    expect(await findTool("ex-tool; rm", withShell)).toBeUndefined();
    expect(await findTool("../ex-tool", withShell)).toBeUndefined();
  },
);

test("a Windows .cmd file is started as its script, without a shell", () => {
  const npm = `@ECHO off\r\nIF EXIST "%dp0%\\node.exe" (\r\n SET "_prog=%dp0%\\node.exe"\r\n)\r\n"%_prog%" "%dp0%\\node_modules\\tool\\cli.js" %*`;
  expect(directCommand("C:\\npm\\tool.cmd", npm, "C:\\node.exe")).toEqual({
    command: "C:\\node.exe",
    args: ["C:\\npm\\node_modules\\tool\\cli.js"],
  });
  const pnpm = `@"%~dp0\\global\\tool.exe" %*`;
  expect(directCommand("C:\\p\\tool.cmd", pnpm, "n").command).toBe("C:\\p\\global\\tool.exe");
  expect(() => directCommand("C:\\p\\tool.cmd", "@echo %*", "n")).toThrow("safely");
});
