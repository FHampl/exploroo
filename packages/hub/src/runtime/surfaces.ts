/** The connections to surfaces. One at a time talks to the session, and the newest one that says hello gets it. */
import { type FromHub, Hello, type ReplyMessage } from "@exploroo/protocol";
import type { LocalLine } from "../platform/index.js";
import { MAKE_ROOM } from "../relay/door.js";

/** The part of the engine that a surface talks to. */
export interface Listener {
  receive(message: unknown): void;
}

export interface SurfaceOptions {
  listener: Listener;
  /** How many connections are open now. */
  onCount(open: number): void;
  /** After a hello, when the surface has been told everything. */
  onHello(): void;
  /** The relay of a newer Exploroo asks this hub to end. */
  onMakeRoom(): void;
}

const ELSEWHERE =
  "Exploroo is now in use in another browser. Your drafts are safe, and they come back here when that one closes.";

const OTHER_VERSION =
  "The Exploroo extension and the Exploroo on this computer do not fit together. Your drafts are safe. Update both, then open the panel again.";

const isOf = (type: string, message: unknown) =>
  typeof message === "object" && message !== null && "type" in message && message.type === type;

export class Surfaces {
  readonly #options: SurfaceOptions;
  /** Open connections in the order they came, with the hello each one said. */
  readonly #lines = new Map<LocalLine, unknown>();
  #current: LocalLine | undefined;

  constructor(options: SurfaceOptions) {
    this.#options = options;
  }

  add(line: LocalLine): void {
    this.#lines.set(line, undefined);
    this.#options.onCount(this.#lines.size);
    line.onMessage((message) => this.#take(line, message));
    void line.closed.then(() => this.#lost(line));
  }

  /** To the surface in use. Without one there is nobody to tell, and the next hello gets everything again. */
  send(message: FromHub): void {
    if (this.#current) this.#write(this.#current, message);
  }

  closeAll(): void {
    for (const line of this.#lines.keys()) line.close();
  }

  #take(line: LocalLine, message: unknown): void {
    if (isOf("hello", message)) this.#greet(line, message);
    else if (isOf(MAKE_ROOM.type, message)) this.#options.onMakeRoom();
    // A surface that is not in use, or has not said what it is, changes nothing.
    else if (line === this.#current) this.#options.listener.receive(message);
  }

  #greet(line: LocalLine, hello: unknown): void {
    if (!Hello.safeParse(hello).success) {
      this.#write(line, problem("other-version", OTHER_VERSION));
      return;
    }
    const before = this.#current;
    this.#lines.delete(line);
    this.#lines.set(line, hello);
    this.#current = line;
    if (before && before !== line) this.#write(before, problem("elsewhere", ELSEWHERE));
    this.#options.listener.receive(hello);
    this.#options.onHello();
  }

  #lost(line: LocalLine): void {
    this.#lines.delete(line);
    if (this.#current === line) {
      this.#current = undefined;
      const [next] = [...this.#lines].filter(([, hello]) => hello !== undefined).slice(-1);
      if (next) this.#greet(...next);
    }
    this.#options.onCount(this.#lines.size);
  }

  #write(line: LocalLine, message: FromHub): void {
    line.send(message).catch(() => line.close());
  }
}

const problem = (id: string, text: string): ReplyMessage => ({
  type: "reply",
  from: "exploroo",
  id,
  text,
  final: true,
  aloud: false,
  problem: true,
});
