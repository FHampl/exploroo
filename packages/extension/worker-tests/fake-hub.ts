/** A hub played by the test. It answers like the real one, remembers all it hears, and can be killed. */
import { chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer, type Server, type Socket } from "node:net";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  EXTENSION_IDS,
  type FromHub,
  type FromSurface,
  NATIVE_HOST,
  State,
  type StateName,
} from "@exploroo/protocol";

const health = { ready: true, says: "Ready." };
const choice = { id: "file", label: "A file", options: [], health };

/** The message kinds and phases it has heard, short enough to compare. */
export const kindOf = (message: FromSurface): string => {
  if (message.type === "remark") return `remark ${message.phase}`;
  if (message.type === "session" || message.type === "decision") return `${message.type} ${message.action}`;
  return message.type === "evidence" ? `evidence ${message.kind}` : message.type;
};

export class FakeHub {
  readonly heard: FromSurface[] = [];
  connections = 0;
  state: StateName = "off";
  sites: string[] = [];
  onLeave = () => {};
  #socket: Socket | undefined;
  #server: Server | undefined;
  #folder = "";
  #needs = 0;

  /** Registers itself the way `exploroo setup` does, but inside the throwaway profile. */
  async install(profile: string): Promise<void> {
    this.#folder = await mkdtemp("/tmp/exploroo-hub-");
    const socket = join(this.#folder, "s");
    this.#server = createServer((line) => this.#attach(line));
    await new Promise<void>((resolve) => this.#server?.listen(socket, resolve));
    const launcher = join(this.#folder, "hub");
    const relay = fileURLToPath(new URL("./relay.mjs", import.meta.url));
    await writeFile(
      launcher,
      `#!/bin/sh\nexport HUB_SOCKET='${socket}'\nexec '${process.execPath}' '${relay}' "$@"\n`,
    );
    await chmod(launcher, 0o755);
    const hosts = join(profile, "NativeMessagingHosts");
    await mkdir(hosts, { recursive: true });
    const manifest = {
      name: NATIVE_HOST,
      description: "Exploroo test hub",
      path: launcher,
      type: "stdio",
      allowed_origins: EXTENSION_IDS.map((id) => `chrome-extension://${id}/`),
    };
    await writeFile(join(hosts, `${NATIVE_HOST}.json`), JSON.stringify(manifest));
  }

  async close(): Promise<void> {
    this.#socket?.destroy();
    this.#server?.close();
    await rm(this.#folder, { recursive: true, force: true });
  }

  /** The process ends. `forgets` when the next one is a new hub that knows of no session. */
  kill({ forgets }: { forgets: boolean }): void {
    if (forgets) this.state = "off";
    this.#socket?.destroy();
  }

  kinds(): string[] {
    return this.heard.map(kindOf);
  }

  say(message: FromHub): void {
    this.sayRaw(JSON.stringify(message));
  }

  sayRaw(text: string): void {
    const body = Buffer.from(text);
    const head = Buffer.alloc(4);
    head.writeUInt32LE(body.length);
    this.#socket?.write(Buffer.concat([head, body]));
  }

  tell(state: StateName = this.state): void {
    this.state = state;
    this.say(this.stateMessage());
  }

  stateMessage(): FromHub {
    return State.parse({
      type: "state",
      version: 1,
      state: this.state,
      steps: 0,
      drafting: 0,
      waiting: 0,
      overview: {
        sites: this.sites,
        ai: choice,
        destination: { ...choice, approval: "enforced" },
        voice: { language: "en", health },
        words: { bug: "bug", improvement: "improvement", question: "question" },
        priority: { bug: "normal", improvement: "normal", question: "low" },
        labels: { bug: [], improvement: [], question: [] },
        disk: { usedBytes: 0, capBytes: 200_000_000 },
        settingsFile: "settings.json",
      },
    });
  }

  /** Asks for evidence and waits for the answer to exactly this question. */
  async need(asked: { kind: "picture"; remarkId?: string; markNumber?: number } | { kind: "outline" }) {
    const id = `need-${++this.#needs}`;
    const need = asked.kind === "picture" ? { ...asked, longSide: 1000 } : asked;
    this.say({ type: "need", id, ...need } as FromHub);
    return this.wait((message) => message.type === "evidence" && message.needId === id && message);
  }

  /** The first message, already heard or still to come, that `find` takes. */
  async wait<T>(find: (message: FromSurface) => T | false | undefined, ms = 9000): Promise<T> {
    for (const until = Date.now() + ms; Date.now() < until; ) {
      for (const message of this.heard) {
        const found = find(message);
        if (found) return found;
      }
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error(`The hub waited in vain. It heard: ${this.kinds().join(", ")}`);
  }

  #attach(line: Socket): void {
    this.#socket = line;
    this.connections += 1;
    let bytes: Buffer = Buffer.alloc(0);
    line.on("error", () => undefined);
    line.on("close", () => this.onLeave());
    line.on("data", (part: Buffer) => {
      bytes = Buffer.concat([bytes, part]);
      while (bytes.length >= 4 && bytes.length >= 4 + bytes.readUInt32LE(0)) {
        const end = 4 + bytes.readUInt32LE(0);
        this.#hear(JSON.parse(bytes.subarray(4, end).toString()));
        bytes = bytes.subarray(end);
      }
    });
  }

  #hear(message: FromSurface): void {
    this.heard.push(message);
    if (message.type === "hello") this.tell();
    if (message.type === "decision") this.#decide(message);
    if (message.type === "session") this.#session(message);
    if (message.type === "remark") this.#remark(message);
  }

  /** Adds a site the way the settings file does: only at the end of the list. */
  #decide(message: Extract<FromSurface, { type: "decision" }>): void {
    if (message.action !== "change") return;
    for (const { path, value } of message.changes) {
      const origin = (value as { origin?: unknown } | null)?.origin;
      if (path.join() === `sites,${this.sites.length}` && typeof origin === "string") this.sites.push(origin);
    }
    this.tell();
  }

  /** Like the real one, it starts nothing on a site that is not in the settings. */
  #session(message: Extract<FromSurface, { type: "session" }>): void {
    const isOn = message.action === "start" && this.sites.includes(message.place.origin);
    this.tell(isOn ? "on" : "off");
  }

  #remark(message: Extract<FromSurface, { type: "remark" }>): void {
    if (message.phase === "begin" && message.mode === "voice") this.tell("listening");
    if (message.phase === "cancel") this.tell("on");
    if (message.phase !== "end") return;
    const text = message.text ?? "Heard.";
    const said = {
      type: "reply",
      from: "you",
      id: `said-${message.id}`,
      remarkId: message.id,
      text,
    } as const;
    this.say({ ...said, final: true, aloud: false, problem: false });
    this.tell("thinking");
  }
}
