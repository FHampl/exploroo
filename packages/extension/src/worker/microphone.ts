/** Opens and closes the microphone in the hidden document, and passes its sound on while a remark is open. */
import { type FromMic, MIC_PAGE, type ToMic } from "../offscreen/mic-line.js";
import { within } from "./pages.js";

export type Opened = "opened" | "ask" | "refused";

export interface MicWork {
  audio(key: string, sequence: number, samples: string): void;
  heard(key: string): void;
  level(key: string, level: number): void;
  /** The person talks over Exploroo. */
  interrupted(): void;
  /** A sentence of the natural voice has been heard to its end. */
  played(key: string): void;
}

const OPEN_MS = 6000;
const CLOSE_MS = 700;
const CONNECT_MS = 3000;

export class Microphone {
  readonly #work: MicWork;
  #port: chrome.runtime.Port | undefined;
  #making: Promise<void> | undefined;
  #onPort = () => {};
  readonly #opening = new Map<string, (opened: Opened) => void>();
  readonly #closing = new Map<string, () => void>();

  constructor(work: MicWork) {
    this.#work = work;
  }

  /** The hidden document has connected, for the first time or after the worker was stopped. */
  attach(port: chrome.runtime.Port): void {
    this.#port = port;
    port.onMessage.addListener((message: FromMic) => this.#hear(message));
    port.onDisconnect.addListener(() => {
      if (this.#port === port) this.#port = undefined;
    });
    this.#onPort();
  }

  /** Makes the hidden document ready, still without a microphone, so that talking starts at once later. */
  async warm(): Promise<void> {
    if (this.#port) return;
    this.#making ??= this.#make().finally(() => {
      this.#making = undefined;
    });
    await this.#making;
  }

  /** Closes the hidden document. Nothing of it stays while no session is on. */
  async leave(): Promise<void> {
    await this.#making;
    this.#port = undefined;
    if (await chrome.offscreen.hasDocument()) await chrome.offscreen.closeDocument();
  }

  async open(key: string, startedAt: number): Promise<Opened> {
    await this.warm().catch(() => undefined);
    const opened = new Promise<Opened>((resolve) => this.#opening.set(key, resolve));
    this.#tell({ type: "open", key, startedAt });
    const result = await within(OPEN_MS, opened);
    this.#opening.delete(key);
    if (result === undefined) this.#tell({ type: "close", key });
    return result ?? "refused";
  }

  /** While Exploroo speaks the microphone stays open, and passes on only a person who talks over it. */
  speaking(on: boolean): void {
    this.#tell({ type: "speaking", on });
  }

  /** Plays a piece of a sentence after everything before it. */
  play(key: string, samples: string, isLast: boolean): void {
    this.#tell({ type: "play", key, samples, isLast });
  }

  silence(): void {
    this.#tell({ type: "silence" });
  }

  /** Ends when the last sound of the remark has been passed on. */
  async close(key: string): Promise<void> {
    const closed = new Promise<void>((resolve) => this.#closing.set(key, resolve));
    this.#tell({ type: "close", key });
    await within(CLOSE_MS, closed);
    this.#closing.delete(key);
  }

  isRecording(): Promise<boolean> {
    return chrome.offscreen.hasDocument();
  }

  async #make(): Promise<void> {
    const connected = new Promise<void>((resolve) => {
      this.#onPort = resolve;
    });
    if (!(await chrome.offscreen.hasDocument()))
      await chrome.offscreen.createDocument({
        url: MIC_PAGE,
        reasons: [chrome.offscreen.Reason.USER_MEDIA, chrome.offscreen.Reason.AUDIO_PLAYBACK],
        justification: "Records your remarks while listening is on, and plays the spoken replies.",
      });
    await within(CONNECT_MS, connected);
  }

  #tell(message: ToMic): void {
    this.#port?.postMessage(message);
  }

  #hear(message: FromMic): void {
    const { key } = message;
    if (message.type === "opened") this.#opening.get(key)?.("opened");
    if (message.type === "not-opened") this.#opening.get(key)?.(message.why);
    if (message.type === "heard") this.#work.heard(key);
    if (message.type === "level") this.#work.level(key, message.level);
    if (message.type === "interrupted") this.#work.interrupted();
    if (message.type === "played") this.#work.played(key);
    if (message.type === "closed") this.#closing.get(key)?.();
    if (message.type !== "audio") return;
    this.#work.audio(key, message.sequence, message.samples);
    this.#tell({ type: "got", key, sequence: message.sequence });
  }
}
