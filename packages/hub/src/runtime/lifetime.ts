/** Decides when the hub has nothing left to do: soon after the last connection, later while a session is on. */

export interface LifetimeOptions {
  isSessionOn(): boolean;
  /** An issue is on its way and its answer is not here yet. */
  isDelivering(): boolean;
  end(): void;
  grace?: Partial<Grace>;
}

export interface Grace {
  firstMs: number;
  idleMs: number;
  sessionMs: number;
  deliveryMs: number;
}

const GRACE: Grace = {
  /** The relay that started the hub is on its way. */
  firstMs: 15_000,
  idleMs: 4000,
  /** The browser may stop the extension's worker at any time, and a new one finds its session. */
  sessionMs: 30_000,
  /** The longest an answer is waited for. */
  deliveryMs: 150_000,
};
const LOOK_AGAIN_MS = 500;

export class Lifetime {
  readonly #options: LifetimeOptions;
  readonly #grace: Grace;
  #timer: NodeJS.Timeout | undefined;
  #isLeaving = false;

  constructor(options: LifetimeOptions) {
    this.#options = options;
    this.#grace = { ...GRACE, ...options.grace };
    this.#endIn(this.#grace.firstMs);
  }

  connections(open: number): void {
    if (this.#isLeaving) return;
    clearTimeout(this.#timer);
    if (open === 0) this.#endIn(this.#options.isSessionOn() ? this.#grace.sessionMs : this.#grace.idleMs);
  }

  /** A newer Exploroo waits to take over. Only an issue on its way is finished first. */
  leave(): void {
    if (this.#isLeaving) return;
    this.#isLeaving = true;
    clearTimeout(this.#timer);
    this.#endIn(0);
  }

  stop(): void {
    clearTimeout(this.#timer);
  }

  #endIn(ms: number): void {
    const latest = Date.now() + ms + this.#grace.deliveryMs;
    const look = () => {
      if (!this.#options.isDelivering() || Date.now() >= latest) return this.#options.end();
      this.#timer = setTimeout(look, LOOK_AGAIN_MS);
    };
    this.#timer = setTimeout(look, ms);
  }
}
