/** The speech process as the hub sees it: started with a pack, spoken to in messages, and gone when it ends. */
import { fileURLToPath } from "node:url";
import { Refusal, type RunningProcess, startProcess } from "../platform/index.js";
import { lineReader } from "../platform/lines.js";
import { FromEar, MOST_BYTES, type ToEar } from "./messages.js";
import type { Installed } from "./packs.js";

/** Reading 700 MB from a slow disk takes a while. After this the engine will not come. */
const READY_WITHIN_MS = 60_000;

export interface EarParts {
  installed: Installed;
  /** The built program, unless a test gives another. */
  program?: readonly string[] | undefined;
  onMessage(message: FromEar): void;
  /** Once, and only when nobody asked for the end. */
  onLost(): void;
}

const builtProgram = () => [fileURLToPath(new URL("./speech.js", import.meta.url))];

export class Ear {
  readonly #parts: EarParts;
  readonly #child: Promise<RunningProcess>;
  #isWanted = true;
  #isReady = false;
  #late: NodeJS.Timeout | undefined;

  constructor(parts: EarParts) {
    this.#parts = parts;
    this.#child = this.#start();
    this.#child.catch(() => this.#lost());
  }

  get isReady(): boolean {
    return this.#isReady;
  }

  /** Waits in memory while the process starts. */
  tell(message: ToEar): void {
    this.#child.then(
      ({ input }) => input.write(`${JSON.stringify(message)}\n`),
      () => {},
    );
  }

  /** The end is wanted: nobody is told. */
  async stop(): Promise<void> {
    this.#isWanted = false;
    clearTimeout(this.#late);
    const child = await this.#child.catch(() => undefined);
    await child?.stop();
  }

  /** It hangs. What follows is the same as after a crash. */
  async giveUp(): Promise<void> {
    const child = await this.#child.catch(() => undefined);
    await child?.stop(0);
  }

  async #start(): Promise<RunningProcess> {
    const { installed, program = builtProgram() } = this.#parts;
    const args = [...program, installed.pack.model, installed.folder];
    const child = await startProcess({ command: process.execPath, args });
    const read = lineReader(
      () => MOST_BYTES,
      (value) => this.#hear(FromEar.parse(value)),
    );
    child.output.on("data", (part: Buffer) => {
      try {
        read(part);
      } catch {
        void this.giveUp();
      }
    });
    void child.ended.then(() => this.#lost());
    if (this.#isWanted) this.#late = setTimeout(() => void this.giveUp(), READY_WITHIN_MS);
    return child;
  }

  #hear(message: FromEar): void {
    if (message.type === "ready") {
      this.#isReady = true;
      clearTimeout(this.#late);
    }
    if (this.#isWanted) this.#parts.onMessage(message);
  }

  #lost(): void {
    clearTimeout(this.#late);
    if (!this.#isWanted) return;
    this.#isWanted = false;
    this.#parts.onLost();
  }
}

export const noPack = () =>
  new Refusal(
    "There is no voice pack on this device.",
    "Install it in the panel or with exploroo voice install.",
  );
