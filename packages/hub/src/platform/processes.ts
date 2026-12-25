/** Starts child processes: full paths, no shell, a clean environment, and the whole tree ends with the hub. */
import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { isAbsolute, join } from "node:path";
import type { Readable, Writable } from "node:stream";
import { bareEnv, childEnv } from "./child-env.js";
import { readText } from "./files.js";
import { SYSTEM } from "./paths.js";
import { codeOf, Refusal } from "./refusal.js";
import { directCommand } from "./windows-shim.js";

export interface ProcessRequest {
  /** A full path. `findTool` gives one for a name. */
  command: string;
  args?: readonly string[];
  /** Added to the clean environment. Every process of this person can read it. */
  env?: Record<string, string>;
  /** Leaves out even the basics such as the home folder. */
  bare?: boolean;
  folder?: string;
  /** Read `errors` when you set this, or the child stops when the pipe is full. Otherwise they are dropped. */
  keepErrors?: boolean;
}

export interface Ending {
  code: number | null;
  signal: string | null;
}

export interface RunningProcess {
  readonly pid: number;
  readonly input: Writable;
  readonly output: Readable;
  readonly errors: Readable | undefined;
  readonly ended: Promise<Ending>;
  /** Closes its input, asks it to end, then ends it and everything it started. */
  stop(graceMs?: number): Promise<void>;
}

const running = new Set<number>();
let watchingForEnd = false;

function endTree(pid: number, signal: "SIGTERM" | "SIGKILL"): void {
  if (SYSTEM === "windows") {
    const taskkill = join(process.env.SYSTEMROOT ?? "C:\\Windows", "System32", "taskkill.exe");
    spawnSync(taskkill, ["/PID", String(pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
    return;
  }
  try {
    process.kill(-pid, signal);
  } catch {
    // The whole group has ended already.
  }
}

/** A process of another account cannot be asked, and is not ours. */
export function isRunning(pid: number): boolean {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
}

/** Asks a program that is not a child to end. It closes its files first where the system lets it. */
export function askToEnd(pid: number): void {
  try {
    process.kill(pid, "SIGTERM");
  } catch {
    // It has ended already.
  }
}

/** Ends every child now. For the moment the hub itself ends. */
export function stopAllProcesses(): void {
  for (const pid of running) endTree(pid, "SIGKILL");
  running.clear();
}

/** A signal ends Node without its `exit` event, so the children are ended first and the signal is sent again. */
function endChildrenWithTheHub(): void {
  if (watchingForEnd) return;
  watchingForEnd = true;
  process.once("exit", stopAllProcesses);
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
    process.once(signal, () => {
      stopAllProcesses();
      if (process.listenerCount(signal) === 0) process.kill(process.pid, signal);
    });
  }
}

async function resolveCommand({
  command,
  args = [],
}: ProcessRequest): Promise<{ command: string; args: string[] }> {
  if (!isAbsolute(command)) throw new Refusal("A program is started by its full path only.");
  if (SYSTEM !== "windows" || !/\.(cmd|bat)$/i.test(command)) return { command, args: [...args] };
  const direct = directCommand(command, (await readText(command, 64_000)) ?? "", process.execPath);
  return { command: direct.command, args: [...direct.args, ...args] };
}

async function spawned(child: ChildProcess, command: string): Promise<number> {
  await new Promise<void>((resolve, reject) => {
    child.once("spawn", resolve);
    child.once("error", (error) => {
      reject(new Refusal(`${command} could not be started (${codeOf(error) ?? "unknown error"}).`));
    });
  });
  if (child.pid === undefined) throw new Refusal(`${command} could not be started.`);
  return child.pid;
}

export async function startProcess(request: ProcessRequest): Promise<RunningProcess> {
  const { command, args } = await resolveCommand(request);
  endChildrenWithTheHub();
  const child = spawn(command, args, {
    env: request.bare ? { ...bareEnv(), ...request.env } : childEnv(command, request.env),
    ...(request.folder ? { cwd: request.folder } : {}),
    stdio: ["pipe", "pipe", request.keepErrors ? "pipe" : "ignore"],
    shell: false,
    windowsHide: true,
    // Its own process group, so everything it starts can be ended with it.
    detached: SYSTEM !== "windows",
  });
  // Writing to a program that has just ended is not a crash of the hub. `ended` tells about it.
  child.stdin?.on("error", () => {});
  const pid = await spawned(child, request.command);
  running.add(pid);
  const ended = new Promise<Ending>((resolve) => {
    child.once("exit", (code, signal) => {
      if (SYSTEM !== "windows") endTree(pid, "SIGKILL");
      running.delete(pid);
      resolve({ code, signal });
    });
  });
  if (!child.stdin || !child.stdout) throw new Refusal(`${request.command} has no input or output.`);
  return {
    pid,
    input: child.stdin,
    output: child.stdout,
    errors: child.stderr ?? undefined,
    ended,
    stop: (graceMs = 1000) => stopGently(child, pid, { ended, graceMs }),
  };
}

async function stopGently(
  child: ChildProcess,
  pid: number,
  { ended, graceMs }: { ended: Promise<Ending>; graceMs: number },
): Promise<void> {
  if (!running.has(pid)) return;
  child.stdin?.end();
  if (await endsWithin(ended, graceMs)) return;
  endTree(pid, "SIGTERM");
  if (await endsWithin(ended, graceMs)) return;
  endTree(pid, "SIGKILL");
  await ended;
}

async function endsWithin(ended: Promise<Ending>, ms: number): Promise<boolean> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<false>((resolve) => {
    timer = setTimeout(() => resolve(false), ms);
  });
  const inTime = await Promise.race([ended.then(() => true), late]);
  clearTimeout(timer);
  return inTime;
}

export interface RunRequest extends Omit<ProcessRequest, "keepErrors"> {
  /** Written to its input, which is then closed. The place for secrets, never `args`. */
  input?: string;
  timeoutMs: number;
  maxBytes?: number;
}

/** Runs a short command to its end. Its error output is dropped, because it can repeat what was typed in. */
export async function runCommand(request: RunRequest): Promise<{ code: number | null; output: string }> {
  const child = await startProcess(request);
  const limit = request.maxBytes ?? 1_000_000;
  const parts: Buffer[] = [];
  let size = 0;
  let problem: string | undefined;
  const giveUp = (why: string) => {
    problem ??= why;
    endTree(child.pid, "SIGKILL");
  };
  const timer = setTimeout(() => giveUp("did not answer in time"), request.timeoutMs);
  const drained = new Promise<void>((resolve) => child.output.once("close", resolve));
  child.output.on("data", (part: Buffer) => {
    size += part.length;
    if (size > limit) giveUp("answered with too much");
    else parts.push(part);
  });
  child.input.end(request.input ?? "");
  const { code } = await child.ended;
  await drained;
  clearTimeout(timer);
  if (problem) throw new Refusal(`${request.command} ${problem}.`);
  return { code, output: Buffer.concat(parts).toString("utf8") };
}

/** Starts a program that outlives the hub, such as the person's browser. Nothing is read from it. */
export async function launch(command: string, args: readonly string[]): Promise<void> {
  if (!isAbsolute(command)) throw new Refusal("A program is started by its full path only.");
  const child = spawn(command, args, {
    env: childEnv(command, displayEnv()),
    stdio: "ignore",
    shell: false,
    detached: true,
    windowsHide: true,
  });
  await spawned(child, command);
  child.unref();
}

/** What a Linux desktop program needs to find the screen. */
function displayEnv(): Record<string, string> {
  const names = ["DISPLAY", "WAYLAND_DISPLAY", "XAUTHORITY", "DBUS_SESSION_BUS_ADDRESS", "XDG_RUNTIME_DIR"];
  return Object.fromEntries(names.flatMap((name) => (process.env[name] ? [[name, process.env[name]]] : [])));
}
