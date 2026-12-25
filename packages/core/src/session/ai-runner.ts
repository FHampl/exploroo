/** Starts and stops the AI in use. It starts with the session, and a switch in the settings starts the other one. */
import type { Abilities, AiSettings } from "@exploroo/protocol";
import { instructions } from "../context/instructions.js";
import { entry } from "../policy/same-json.js";
import type { AiAdapter, AiHealth, Result, ToolHost } from "../ports.js";
import { inTurn } from "./guard.js";
import type { Shared } from "./shared.js";
import { SAYS } from "./words.js";

/** A little longer than an adapter waits itself, so its own, more exact words win. */
const START_WITHIN_MS = 60_000;
const STOP_WITHIN_MS = 10_000;
/** An AI that just failed to start is not started again for every remark that waits behind it. */
const START_AGAIN_AFTER_MS = 5000;

interface Running {
  adapter: AiAdapter;
  /** The settings it was started with. Other settings mean another AI. */
  key: string;
  /** What it was told at its start. Habits and words may have changed since. */
  instructions: string;
}

export interface AiParts {
  tools(): ToolHost;
  abilities(): Abilities;
}

const notReady = (says: string, fix: string): AiHealth => ({
  ready: false,
  says,
  fix,
  asksBeforeTools: false,
});

export class AiRunner {
  readonly #shared: Shared;
  readonly #parts: AiParts;
  readonly #inTurn = inTurn();
  readonly #lent = new WeakMap<AiAdapter, Promise<void>>();
  #running: Running | undefined;
  #health: AiHealth | undefined;
  #failed: { key: string; at: number } | undefined;

  constructor(shared: Shared, parts: AiParts) {
    this.#shared = shared;
    this.#parts = parts;
  }

  /** What the AI said about itself when it was last started. Nothing before that. */
  get health(): AiHealth | undefined {
    return this.#health;
  }

  /** Is the AI that runs no longer the one in the settings? */
  get isStale(): boolean {
    return this.#running !== undefined && this.#running.key !== this.#wanted()?.key;
  }

  /**
   * The AI in use, started when it is not running. Says in the person's words why it cannot be had.
   * `between` is for the moment before a remark: an AI whose instructions are no longer true is started anew.
   */
  ensure(between = false): Promise<Result<AiAdapter>> {
    return this.#inTurn(() => this.#ensure(between));
  }

  stop(): Promise<void> {
    return this.#inTurn(() => this.#stop());
  }

  #wanted(): { settings: AiSettings; key: string } | undefined {
    const { ai, ais } = this.#shared.settings();
    const settings = entry(ais, ai);
    return settings && { settings, key: JSON.stringify([ai, settings]) };
  }

  async #ensure(between: boolean): Promise<Result<AiAdapter>> {
    const wanted = this.#wanted();
    if (!wanted) return { ok: false, problem: SAYS.ai.none, fix: SAYS.ai.chooseOne };
    const isOutdated = between && this.#running?.instructions !== this.#instructions();
    if (this.#running && (this.#running.key !== wanted.key || isOutdated)) await this.#replace(this.#running);
    if (!this.#running && !this.#hasJustFailed(wanted.key)) await this.#start(wanted.settings, wanted.key);
    if (this.#running) return { ok: true, value: this.#running.adapter };
    const { says, fix } = this.#health ?? notReady(SAYS.ai.notOpened(wanted.settings.label), SAYS.ai.doctor);
    return { ok: false, problem: says, ...(fix ? { fix } : {}) };
  }

  #hasJustFailed(key: string): boolean {
    const failed = this.#failed;
    return failed?.key === key && this.#shared.ports.clock.now() - failed.at < START_AGAIN_AFTER_MS;
  }

  async #start(settings: AiSettings, key: string): Promise<void> {
    const { guard, log, ports } = this.#shared;
    const adapter = guard.attempt("ai.open", () => ports.openAi(settings));
    const instructions = this.#instructions();
    const unopened = notReady(SAYS.ai.notOpened(settings.label), SAYS.ai.doctor);
    const late = notReady(SAYS.ai.notStarted(settings.label), SAYS.ai.doctor);
    const session = { instructions, tools: this.#parts.tools() };
    const start = () => adapter?.start(session) ?? Promise.resolve(unopened);
    const health = await guard.within("ai.start", START_WITHIN_MS, start, late);
    this.#health = health;
    if (adapter && health.ready) {
      this.#running = { adapter, key, instructions };
    } else {
      this.#failed = { key, at: ports.clock.now() };
      if (adapter) void guard.within("ai.stop", STOP_WITHIN_MS, () => adapter.stop(), undefined);
    }
    log.note("ai.started", { ready: health.ready });
    this.#shared.touch();
  }

  /** Work that must not end when another AI takes over, such as an approved call that is on its way. */
  async lent<T>(adapter: AiAdapter, work: () => Promise<T>): Promise<T> {
    const done = work();
    const others = this.#lent.get(adapter) ?? Promise.resolve();
    this.#lent.set(
      adapter,
      Promise.allSettled([others, done]).then(() => undefined),
    );
    return done;
  }

  async #replace({ adapter }: Running): Promise<void> {
    const work = this.#lent.get(adapter);
    if (!work) return this.#stop();
    this.#running = undefined;
    const { guard } = this.#shared;
    void work.then(() => guard.within("ai.stop", STOP_WITHIN_MS, () => adapter.stop(), undefined));
  }

  async #stop(): Promise<void> {
    const running = this.#running;
    if (!running) return;
    this.#running = undefined;
    this.#health = undefined;
    await this.#shared.guard.within("ai.stop", STOP_WITHIN_MS, () => running.adapter.stop(), undefined);
    this.#shared.touch();
  }

  /** Fixed for the life of one AI, so its provider can cache them. */
  #instructions(): string {
    const settings = this.#shared.settings();
    const destination = entry(settings.destinations, settings.destination);
    return instructions({
      appName: "Exploroo",
      words: settings.issue.words,
      habits: settings.issue.habits,
      replyLength: settings.reply.length,
      abilities: this.#parts.abilities(),
      destinationLabel: destination?.label ?? settings.destination,
    });
  }
}
