/** A surface without a browser: it starts the real relay, as a browser does, and speaks to the real hub through it. */
import { type ChildProcess, spawn } from "node:child_process";
import { join } from "node:path";
import { framed, frameReader } from "../../packages/hub/src/relay/framing.js";
import type { HubLine } from "../../packages/testkit/src/index.js";
import { PROGRAMS } from "./build.js";

export class Surface implements HubLine {
  readonly heard: unknown[] = [];
  readonly #relay: ChildProcess;

  /** `inside` is a command that the relay, and so the hub it starts, runs in. */
  constructor(home: string, inside: string[] = []) {
    const start = [...inside, process.execPath, join(PROGRAMS, "relay.js"), "--home", home];
    const [command = "", ...args] = start;
    this.#relay = spawn(command, args, { stdio: ["pipe", "pipe", "ignore"] });
    const read = frameReader();
    this.#relay.stdout?.on("data", (part: Buffer) => {
      for (const body of read(part)) this.heard.push(JSON.parse(body.toString("utf8")));
    });
  }

  send(message: Parameters<HubLine["send"]>[0]): void {
    this.#relay.stdin?.write(framed(message));
  }

  leave(): void {
    this.#relay.stdin?.end();
  }
}
