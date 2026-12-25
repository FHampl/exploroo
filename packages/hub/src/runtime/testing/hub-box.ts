/** A throwaway home for tests, with the built programs and a stand-in for the browser's end of the relay. */
import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { FromHub } from "@exploroo/protocol";
import {
  isRunning,
  listFolder,
  makePrivateFolder,
  type RunningProcess,
  readText,
  realPlace,
  remove,
  startProcess,
  writeWhole,
} from "../../platform/index.js";
import { findDoors } from "../../relay/door.js";
import { frameReader } from "../../relay/framing.js";

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const MOST_LOG = 1_000_000;

interface Ran {
  code: number | null;
  output: string;
}

async function run(args: string[], env: Record<string, string> = {}): Promise<Ran> {
  const child = await startProcess({ command: process.execPath, args, env, keepErrors: true });
  child.input.end();
  let output = "";
  const read = [child.output, child.errors].map(async (stream) => {
    for await (const part of stream ?? []) output += String(part);
  });
  const { code } = await child.ended;
  await Promise.all(read);
  return { code, output };
}

/** Beside the sources, so the built programs find the packages that stay outside. */
export async function buildPrograms(builtAt?: number): Promise<{ folder: string; remove(): Promise<void> }> {
  const folder = here(`../../../dist/test-${randomBytes(4).toString("hex")}`);
  const age = builtAt === undefined ? [] : ["--built-at", String(builtAt)];
  const { code, output } = await run([here("../../../build.mjs"), "--out", folder, ...age]);
  if (code !== 0) throw new Error(output);
  return { folder, remove: () => remove(folder) };
}

const json = (value: unknown) => {
  const body = Buffer.from(JSON.stringify(value));
  const head = Buffer.alloc(4);
  head.writeUInt32LE(body.length);
  return Buffer.concat([head, body]);
};

/** What the browser and the extension do with the relay. */
export class FakeBrowser {
  readonly heard: FromHub[] = [];
  readonly ended: Promise<number | null>;
  readonly #relay: RunningProcess;

  constructor(relay: RunningProcess) {
    this.#relay = relay;
    const read = frameReader();
    relay.output.on("data", (part: Buffer) => {
      for (const body of read(part)) this.heard.push(JSON.parse(body.toString("utf8")));
    });
    this.ended = relay.ended.then(({ code }) => code);
  }

  say(message: unknown): void {
    this.raw(json(message));
  }

  raw(bytes: Buffer): void {
    this.#relay.input.write(bytes);
  }

  /** The relay's process number. */
  get pid(): number {
    return this.#relay.pid;
  }

  /** The worker stopped, or the browser closed. */
  leave(): Promise<number | null> {
    this.#relay.input.end();
    return this.ended;
  }
}

export interface Box {
  home: string;
  /** From these programs, or from others such as an older Exploroo. */
  relay(from?: string): Promise<FakeBrowser>;
  command(...args: string[]): Promise<Ran>;
  settings(content: unknown): Promise<void>;
  /** The process number of the hub that serves this home. */
  hub(): Promise<number | undefined>;
  events(): Promise<Record<string, unknown>[]>;
  /** Every file below the home that is not a socket. */
  files(): Promise<{ path: string; text: string }[]>;
  remove(): Promise<void>;
}

async function filesIn(folder: string): Promise<{ path: string; text: string }[]> {
  const found = (await listFolder(folder)).map(async ({ name, folder: isFolder }) => {
    const path = join(folder, name);
    return isFolder ? filesIn(path) : [{ path, text: (await readText(path, MOST_LOG)) ?? "" }];
  });
  return (await Promise.all(found)).flat();
}

export async function openBox(programs: string): Promise<Box> {
  const home = join(await realPlace(tmpdir()), `ex-hub-${randomBytes(4).toString("hex")}`);
  await makePrivateFolder(home);
  const env = { EXPLOROO_HOME: home };
  const box: Box = {
    home,
    relay: async (from = programs) =>
      new FakeBrowser(await startProcess({ command: process.execPath, args: [join(from, "relay.js")], env })),
    command: (...args) => run([join(programs, "exploroo.js"), ...args], env),
    settings: (content) =>
      writeWhole(
        join(home, "settings.json"),
        typeof content === "string" ? content : JSON.stringify(content),
      ),
    hub: async () => (await findDoors(join(home, "data", "run")))[0]?.door?.pid,
    async events() {
      const text = (await readText(join(home, "data", "logs", "hub.log"), MOST_LOG)) ?? "";
      return text.split("\n").flatMap((line) => (line ? [JSON.parse(line)] : []));
    },
    files: () => filesIn(home),
    async remove() {
      const pid = await box.hub();
      // The note on the door outlives a hub that a test killed.
      if (pid && isRunning(pid)) process.kill(pid, "SIGKILL");
      await remove(home);
    },
  };
  return box;
}

/** What a surface sends in a session, with the least that the protocol asks for. */
export const SAMPLE = {
  hello: {
    type: "hello",
    version: 1,
    surface: {
      kind: "browser",
      name: "Test",
      abilities: { console: true, network: true, picture: false, outline: false, microphone: false },
    },
  },
  place: { origin: "http://shop.test", address: "http://shop.test/orders", title: "Orders" },
  view: { width: 1200, height: 800, scale: 1 },
};
