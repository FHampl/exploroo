/** Lets relays in, one with each token, and puts the token for the next one on the door. */
import type { LocalLine, LocalSocket } from "../platform/index.js";
import type { Claim } from "./claim.js";

export class Porter {
  readonly #socket: LocalSocket;
  readonly #early: LocalLine[] = [];
  #invitation: ReturnType<LocalSocket["invite"]>;
  #claim: Claim | undefined;
  #written: string;
  #onLine: ((line: LocalLine) => void) | undefined;
  #writing: Promise<void> = Promise.resolve();
  #isClosed = false;

  constructor(socket: LocalSocket) {
    this.#socket = socket;
    this.#invitation = this.#invite();
    this.#written = this.#invitation.token;
  }

  /** What the first relay needs. */
  get door(): { address: string; token: string } {
    return { address: this.#invitation.address, token: this.#invitation.token };
  }

  /** From here on the door is this hub's. */
  keep(claim: Claim): void {
    this.#claim = claim;
    this.#renew();
  }

  /** Relays that came while the hub was still starting are handed over now. */
  onLine(listener: (line: LocalLine) => void): void {
    this.#onLine = listener;
    for (const line of this.#early.splice(0)) listener(line);
  }

  /** Nobody comes in any more, and relays that knock know they have to wait. */
  async close(): Promise<void> {
    this.#isClosed = true;
    this.#invitation.cancel();
    await this.#writing;
    await this.#claim?.closing();
  }

  #invite(): ReturnType<LocalSocket["invite"]> {
    return this.#socket.invite((line) => {
      this.#invitation = this.#invite();
      this.#renew();
      if (this.#onLine) this.#onLine(line);
      else this.#early.push(line);
    });
  }

  #renew(): void {
    this.#writing = this.#writing.then(async () => {
      const { token } = this.#invitation;
      if (!this.#claim || this.#isClosed || token === this.#written) return;
      await this.#claim.open(token);
      this.#written = token;
    });
  }
}
