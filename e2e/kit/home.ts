/** A throwaway home for Exploroo: settings, scripted AI, fake tracker, and a look at everything that lies on disk. */
import { execFile, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { mkdir, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import {
  type Behaviour,
  callsIn,
  type Noted,
  type Script,
  type TrackerCall,
} from "../../packages/testkit/src/index.js";
import { PROGRAMS } from "./build.js";

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const run = promisify(execFile);
/** Lets plain Node start the testkit's programs from their sources. An address, because Windows takes no path here. */
const FROM_SOURCE = [
  "--import",
  new URL("../../packages/hub/src/ai/testing/run-ts.mjs", import.meta.url).href,
];
const TESTKIT = "../../packages/testkit/src";

export type Json = Record<string, unknown>;

export interface HomeFile {
  path: string;
  bytes: Buffer;
}

/** Links are not followed: the voice pack behind one is large and not the home's own. */
function filesBelow(folder: string): HomeFile[] {
  if (!existsSync(folder)) return [];
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return filesBelow(path);
    // A file may go while the hub works on it.
    const isThere = entry.isFile() && existsSync(path);
    return isThere ? [{ path, bytes: readFileSync(path) }] : [];
  });
}

export class Home {
  readonly folder: string;
  readonly script: string;
  readonly trackerLog: string;

  private constructor(folder: string) {
    this.folder = folder;
    this.script = join(folder, "test", "script.json");
    this.trackerLog = join(folder, "test", "tracker.jsonl");
  }

  static async make(): Promise<Home> {
    const folder = join(await realpath(tmpdir()), `ex-${randomBytes(4).toString("hex")}`);
    const home = new Home(folder);
    await mkdir(dirname(home.script), { recursive: true });
    await home.play([]);
    return home;
  }

  /** What the scripted AI does from now on. Without rules it drafts whatever is said. */
  async play(rules: Script["rules"], more: Omit<Script, "rules"> = {}): Promise<void> {
    await writeFile(this.script, JSON.stringify({ rules, ...more }));
  }

  /** Lets a script go on that waits with `until`. */
  async let(name: string): Promise<void> {
    await writeFile(join(dirname(this.script), name), "");
  }

  /** What the scripted AI was given and what it was answered. */
  noted<K extends Noted["kind"]>(kind: K): Extract<Noted, { kind: K }>[] {
    const log = `${this.script}.log`;
    const lines = existsSync(log) ? readFileSync(log, "utf8").split("\n").filter(Boolean) : [];
    return lines
      .map((line): Noted => JSON.parse(line))
      .filter((one): one is Extract<Noted, { kind: K }> => one.kind === kind);
  }

  get robot(): Json {
    const args = [...FROM_SOURCE, here(`${TESTKIT}/scripted/agent.ts`), this.script];
    return { via: "agent", label: "Robot", command: process.execPath, args };
  }

  /** How the fake tracker is started as a program. */
  get trackerStart(): { command: string; args: string[] } {
    return {
      command: process.execPath,
      args: [...FROM_SOURCE, here(`${TESTKIT}/tracker/stdio.ts`), this.trackerLog],
    };
  }

  /** The fake tracker as a destination that Exploroo calls itself, unless told otherwise. */
  tracker(more: Json = {}): Json {
    return {
      kind: "connector",
      label: "Fake tracker",
      heldBy: "exploroo",
      server: this.trackerStart,
      tool: "create_issue",
      fields: {
        title: { text: "{title}" },
        description: { text: "{body}" },
        type: { text: "{kind}", translate: { improvement: "feature" } },
        priority: { text: "{priority}" },
      },
      ...more,
    };
  }

  /** The tracker holds these issues. */
  get tracked(): TrackerCall[] {
    return callsIn(this.trackerLog);
  }

  /** The changes of its issues that the tracker took. */
  get changed(): Json[] {
    const log = `${this.trackerLog}.changes`;
    const lines = existsSync(log) ? readFileSync(log, "utf8").split("\n").filter(Boolean) : [];
    return lines.map((line): Json => JSON.parse(line));
  }

  async trackerNow(behaviour: Behaviour): Promise<void> {
    await writeFile(`${this.trackerLog}.behaviour`, behaviour);
  }

  get settingsFile(): string {
    return join(this.folder, "settings.json");
  }

  async write(settings: Json): Promise<void> {
    await writeFile(this.settingsFile, JSON.stringify(settings, null, 2));
  }

  async settings(): Promise<Json> {
    return JSON.parse(await readFile(this.settingsFile, "utf8"));
  }

  /** The `exploroo` command, in this home. */
  async command(...args: string[]): Promise<{ code: number; output: string }> {
    const options = { env: { ...process.env, EXPLOROO_HOME: this.folder } };
    const program = join(PROGRAMS, "exploroo.js");
    return run(process.execPath, [program, ...args], options).then(
      ({ stdout }) => ({ code: 0, output: stdout }),
      ({ code, stdout, stderr }) => ({ code: Number(code), output: `${stdout}${stderr}` }),
    );
  }

  /** Everything Exploroo itself wrote, without what the test's own stand-ins noted. */
  files(below = ""): HomeFile[] {
    const own = join(this.folder, "test");
    return filesBelow(join(this.folder, below)).filter(({ path }) => !path.startsWith(own));
  }

  evidenceBytes(): number {
    return this.files("data/pending/evidence").reduce((sum, { bytes }) => sum + bytes.length, 0);
  }

  issues(): string {
    const file = join(this.folder, "issues", "exploroo-issues.md");
    return existsSync(file) ? readFileSync(file, "utf8") : "";
  }

  /** The processes that were started for this home: relays, the hub, agents and connectors. */
  async processes(): Promise<{ pid: number; line: string }[]> {
    const { stdout } = await run("ps", ["-axww", "-o", "pid=,command="]);
    return stdout.split("\n").flatMap((row) => {
      const [, pid, line = ""] = /^\s*(\d+) (.*)$/.exec(row) ?? [];
      const isOurs = line.includes(this.folder) && line.startsWith(process.execPath);
      return isOurs ? [{ pid: Number(pid), line }] : [];
    });
  }

  async hubPid(): Promise<number | undefined> {
    return (await this.processes()).find(({ line }) => line.includes("/hub.js"))?.pid;
  }

  /** What the process listens on in the network. Empty is right. */
  openPorts(pid: number): string {
    return spawnSync("lsof", ["-nP", "-a", "-p", String(pid), "-i"], { encoding: "utf8" }).stdout;
  }

  /** Ends what this home started, and nothing else. */
  async remove(): Promise<void> {
    for (const { pid } of await this.processes()) {
      try {
        process.kill(pid, "SIGKILL");
      } catch {
        // It ended by itself meanwhile.
      }
    }
    await rm(this.folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}
