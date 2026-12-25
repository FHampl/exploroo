/** Makes the sound of a sentence in a process of its own, which starts with a session and rests when nobody asks. */
import type { FromHub } from "@exploroo/protocol";
import type { Log } from "../platform/index.js";
import { Ear } from "./ear.js";
import type { FromEar } from "./messages.js";
import type { VoiceNumbers } from "./natural.js";
import type { Installed } from "./packs.js";

/** The model holds about 900 MB, and loading it again takes about a second. */
const IDLE_MS = 600_000;

export type SoundPiece = Pick<Extract<FromHub, { type: "sound" }>, "samples" | "end">;

export interface MouthParts {
  installed(): Promise<Installed | undefined>;
  note: Log["note"];
  program?: readonly string[] | undefined;
  idleMs?: number | undefined;
}

export class Mouth {
  readonly #parts: MouthParts;
  readonly #open = new Map<string, (piece: SoundPiece) => void>();
  #process: Promise<Ear | undefined> | undefined;
  #idle: NodeJS.Timeout | undefined;

  constructor(parts: MouthParts) {
    this.#parts = parts;
  }

  /** The pieces come in order, and the last one says how it ended. After a hush nothing comes. */
  say(id: string, text: string, { speaker, gain }: VoiceNumbers, onPiece: (piece: SoundPiece) => void): void {
    this.#open.set(id, onPiece);
    void this.#start().then((ear) => {
      if (ear) ear.tell({ type: "speak", id, text, speaker, gain });
      else this.#take({ type: "sound", id, samples: "", end: "failed" });
    });
  }

  hush(): void {
    const ids = [...this.#open.keys()];
    this.#open.clear();
    if (ids.length === 0) return;
    void this.#process?.then((ear) => {
      for (const id of ids) ear?.tell({ type: "cancel", id });
    });
    this.#restLater();
  }

  /** Loads the model ahead, so that the first reply does not wait for it. */
  async prepare(): Promise<void> {
    await this.#start();
    this.#restLater();
  }

  /** Ends the process now and frees its memory. */
  async rest(): Promise<void> {
    clearTimeout(this.#idle);
    const ear = await this.#process;
    this.#lost();
    await ear?.stop();
  }

  #start(): Promise<Ear | undefined> {
    clearTimeout(this.#idle);
    this.#process ??= this.#launch();
    return this.#process;
  }

  async #launch(): Promise<Ear | undefined> {
    const { program, note } = this.#parts;
    const installed = await this.#parts.installed().catch(() => undefined);
    if (!installed) {
      this.#process = undefined;
      return undefined;
    }
    return new Ear({
      installed,
      program,
      onMessage: (message) => this.#take(message),
      onLost: () => {
        note("speech.lost", { speaking: true, open: this.#open.size });
        this.#lost();
      },
    });
  }

  /** The browser says what is still open. The next sentence starts a new process. */
  #lost(): void {
    this.#process = undefined;
    const open = [...this.#open.values()];
    this.#open.clear();
    for (const tell of open) tell({ samples: "", end: "failed" });
  }

  #take(message: FromEar): void {
    if (message.type !== "sound") return;
    const { id, samples, end } = message;
    const tell = this.#open.get(id);
    if (end) this.#open.delete(id);
    tell?.({ samples, ...(end && { end }) });
    this.#restLater();
  }

  #restLater(): void {
    clearTimeout(this.#idle);
    if (this.#open.size > 0) return;
    this.#idle = setTimeout(() => void this.rest(), this.#parts.idleMs ?? IDLE_MS);
    // An idle process does not keep the hub alive.
    this.#idle.unref();
  }
}
