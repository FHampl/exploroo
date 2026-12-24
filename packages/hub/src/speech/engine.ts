/** Listens at any moment: starts the speech process when someone talks, and ends it when nobody has for a while. */
import { randomUUID } from "node:crypto";
import type { Heard, SpeechEngine, SpeechStream } from "@exploroo/core";
import type { Log } from "../platform/index.js";
import { Ear, noPack } from "./ear.js";
import type { FromEar, ToEar } from "./messages.js";
import type { PackStore } from "./packs.js";
import { Spoken } from "./spoken.js";

/** The model holds up to 2 GB, and loading it again takes about a second. */
const IDLE_MS = 600_000;

export interface EngineParts {
  packs: Pick<PackStore, "installed" | "isMissing">;
  note: Log["note"];
  program?: readonly string[] | undefined;
  idleMs?: number | undefined;
}

export class LocalSpeech implements SpeechEngine {
  readonly #parts: EngineParts;
  readonly #open = new Map<string, Spoken>();
  #ear: Ear | undefined;
  /** What is said before the pack has been found. */
  #waiting: ToEar[] | undefined;
  #idle: NodeJS.Timeout | undefined;

  constructor(parts: EngineParts) {
    this.#parts = parts;
  }

  listen(onWords: (heard: Heard) => void): SpeechStream {
    if (this.#parts.packs.isMissing) {
      // It may have been installed from the command line since. The next remark knows.
      this.#parts.packs.installed().catch(() => {});
      throw noPack();
    }
    clearTimeout(this.#idle);
    void this.#start();
    const id = randomUUID();
    const spoken = new Spoken({
      id,
      onWords,
      tell: (message) => this.#tell(message),
      onClosed: (isStuck) => this.#closed(id, isStuck),
    });
    this.#open.set(id, spoken);
    return spoken;
  }

  /** Loads the model ahead, so the first remark of a session does not wait for it. */
  async prepare(): Promise<void> {
    await this.#start();
    this.#restLater();
  }

  /** Ends the process now and frees its memory. The next remark starts a new one. */
  async rest(): Promise<void> {
    clearTimeout(this.#idle);
    const ear = this.#ear;
    this.#ear = undefined;
    this.#waiting = undefined;
    for (const spoken of this.#open.values()) spoken.giveUp();
    clearTimeout(this.#idle);
    await ear?.stop();
  }

  #tell(message: ToEar): void {
    if (this.#waiting) this.#waiting.push(message);
    else this.#ear?.tell(message);
  }

  async #start(): Promise<void> {
    if (this.#ear || this.#waiting) return;
    const waiting: ToEar[] = [];
    this.#waiting = waiting;
    const installed = await this.#parts.packs.installed().catch(() => undefined);
    // The rest was called for in between.
    if (this.#waiting !== waiting) return;
    this.#waiting = undefined;
    if (!installed) {
      for (const spoken of this.#open.values()) spoken.fail(noPack());
      return;
    }
    this.#ear = this.#newEar(installed);
    for (const message of waiting) this.#ear.tell(message);
  }

  #newEar(installed: NonNullable<Awaited<ReturnType<PackStore["installed"]>>>): Ear {
    const { program, note } = this.#parts;
    const ear: Ear = new Ear({
      installed,
      program,
      onMessage: (message) => this.#take(message),
      onLost: () => {
        note("speech.lost", { ready: ear.isReady, open: this.#open.size });
        if (this.#ear !== ear) return;
        this.#ear = undefined;
        this.#again();
      },
    });
    return ear;
  }

  /** After a crash: only remarks that are still open need an engine at once. */
  #again(): void {
    if (this.#open.size === 0) return;
    void this.#start();
    for (const spoken of this.#open.values()) spoken.sayAgain();
  }

  #take(message: FromEar): void {
    if (message.type !== "heard") return;
    const { id, text, words, final } = message;
    this.#open.get(id)?.heard({ text, words, final });
  }

  #closed(id: string, isStuck: boolean): void {
    this.#open.delete(id);
    if (isStuck && this.#ear?.isReady) void this.#ear.giveUp();
    this.#restLater();
  }

  #restLater(): void {
    clearTimeout(this.#idle);
    if (this.#open.size > 0) return;
    this.#idle = setTimeout(() => void this.rest(), this.#parts.idleMs ?? IDLE_MS);
    // An idle engine does not keep the hub alive.
    this.#idle.unref();
  }
}
