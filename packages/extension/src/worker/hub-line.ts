/** The line to the hub: opens it while someone needs it, opens it again when it breaks, and checks all that arrives. */
import { FromHub, type FromSurface, type StateMessage } from "@exploroo/protocol";
import type { LinkStatus } from "../panel/link.js";

export type HubPort = Pick<chrome.runtime.Port, "postMessage" | "disconnect" | "onMessage" | "onDisconnect">;

export interface HubWork {
  open(): HubPort;
  /** Why the browser closed the last port. */
  problem(): string;
  hello(): FromSurface;
  hear(message: FromHub): void;
  status(status: LinkStatus): void;
  /** The first state on a new connection, before anything that waited is sent. */
  welcomed(state: StateMessage): void;
}

type Remark = Extract<FromSurface, { type: "remark" }>;

const WAITS_MS = [250, 500, 1000, 2000, 5000];
/** So a panel that is opened again at once does not start the hub twice. */
const LEAVE_AFTER_MS = 1000;
const MOST_WAITING = 300;
const MOST_UNCONFIRMED = 5;
/** A hub that ends this often without a word cannot start: its Node is gone, or its files are. */
const SILENT_ENDS = 3;
const NOT_INSTALLED = /not found|forbidden/i;

export class HubLine {
  readonly #work: HubWork;
  #port: HubPort | undefined;
  #isWelcome = false;
  #wasEverWelcome = false;
  #isWanted = false;
  #fails = 0;
  #retry: ReturnType<typeof setTimeout> | undefined;
  #leave: ReturnType<typeof setTimeout> | undefined;
  #status: LinkStatus = "connecting";
  #waiting: FromSurface[] = [];
  /** Remarks the hub has not confirmed. A new connection gets them whole. The hub skips what it already has. */
  readonly #unconfirmed = new Map<string, Remark[]>();

  constructor(work: HubWork) {
    this.#work = work;
  }

  get status(): LinkStatus {
    return this.#status;
  }

  want(isWanted: boolean): void {
    if (isWanted === this.#isWanted) return;
    this.#isWanted = isWanted;
    clearTimeout(this.#leave);
    if (!isWanted) this.#leave = setTimeout(() => this.#hangUp(), LEAVE_AFTER_MS);
    else if (!this.#port) this.#connect();
  }

  /** The person does not want to wait for the next try. */
  again(): void {
    if (!this.#port && this.#isWanted) this.#connect();
  }

  /** The hub answers a greeting with everything a new panel must know. */
  greet(): void {
    if (this.#isWelcome) this.#post(this.#work.hello());
  }

  send(message: FromSurface): void {
    if (message.type === "remark") this.#keep(message);
    // A decision belongs to the moment it was made in. Remarks are sent whole on the next connection.
    const canWait = message.type !== "decision" && message.type !== "remark";
    if (this.#isWelcome) this.#post(message);
    else if (canWait) this.#waiting = [...this.#waiting, message].slice(-MOST_WAITING);
  }

  /** The session has ended, so nothing of it may arrive at a later one. */
  forget(): void {
    this.#waiting = [];
    this.#unconfirmed.clear();
  }

  #keep(message: Remark): void {
    if (message.phase === "cancel") return void this.#unconfirmed.delete(message.id);
    const known = this.#unconfirmed.get(message.id);
    if (known) known.push(message);
    else if (message.phase === "begin") this.#unconfirmed.set(message.id, [message]);
    const [oldest] = this.#unconfirmed.keys();
    if (this.#unconfirmed.size > MOST_UNCONFIRMED && oldest) this.#unconfirmed.delete(oldest);
  }

  #connect(): void {
    clearTimeout(this.#retry);
    const port = this.#work.open();
    this.#port = port;
    port.onMessage.addListener((raw) => {
      if (this.#port === port) this.#take(raw);
    });
    port.onDisconnect.addListener(() => {
      // Read in every case, or the browser logs it as an unhandled problem.
      const problem = this.#work.problem();
      if (this.#port === port) this.#lost(problem);
    });
    this.#post(this.#work.hello());
  }

  #take(raw: unknown): void {
    const read = FromHub.safeParse(raw);
    if (!read.success) return;
    const message = read.data;
    if (message.type === "state" && !this.#isWelcome) this.#welcome(message);
    if (message.type === "reply" && message.from === "you" && message.final) this.#confirm(message);
    this.#work.hear(message);
  }

  #welcome(state: StateMessage): void {
    this.#isWelcome = true;
    this.#wasEverWelcome = true;
    this.#fails = 0;
    this.#work.welcomed(state);
    for (const message of this.#waiting.splice(0)) this.#post(message);
    for (const messages of this.#unconfirmed.values()) for (const message of messages) this.#post(message);
    this.#tell("connected");
  }

  /** The words came back, so the hub has the whole remark. An answer comes back under the remark it answers. */
  #confirm({ id, remarkId }: { id: string; remarkId?: string | undefined }): void {
    for (const [known, messages] of this.#unconfirmed) {
      const hasEnded = messages.some(({ phase }) => phase === "end");
      if (hasEnded && (remarkId === known || id.includes(known))) this.#unconfirmed.delete(known);
    }
  }

  #lost(problem: string): void {
    this.#port = undefined;
    this.#isWelcome = false;
    this.#fails += 1;
    const cannotStart = !this.#wasEverWelcome && this.#fails >= SILENT_ENDS;
    if (NOT_INSTALLED.test(problem) || cannotStart) this.#tell("hub-missing");
    else if (this.#wasEverWelcome) this.#tell("lost");
    if (!this.#isWanted) return;
    const wait = WAITS_MS[Math.min(this.#fails, WAITS_MS.length) - 1];
    this.#retry = setTimeout(() => this.#connect(), wait);
  }

  #hangUp(): void {
    clearTimeout(this.#retry);
    const port = this.#port;
    this.#port = undefined;
    this.#isWelcome = false;
    this.#wasEverWelcome = false;
    this.#fails = 0;
    this.#waiting = [];
    port?.disconnect();
    this.#tell("connecting");
  }

  #post(message: FromSurface): void {
    try {
      this.#port?.postMessage(message);
    } catch {
      // Closed a moment ago, and `onDisconnect` is on its way. What must arrive is kept above.
    }
  }

  #tell(status: LinkStatus): void {
    if (status === this.#status) return;
    this.#status = status;
    this.#work.status(status);
  }
}
