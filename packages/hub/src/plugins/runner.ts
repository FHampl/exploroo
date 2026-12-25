/** Keeps approved plug-ins running for a session: started on first use, restarted once, stopped when no longer wanted. */
import type { CallOutcome, PluginCall, Result } from "@exploroo/core";
import type { PluginSettings, Settings } from "@exploroo/protocol";
import type { PluginStore } from "./holding.js";
import { type Plugin, startPlugin } from "./plugin.js";

export interface RunnerParts {
  store: PluginStore;
  settings(): Pick<Settings, "plugins">;
  /** Outside a session a plug-in runs for its one call only. */
  isSessionOn(): boolean;
  startWithinMs?: number;
  answerWithinMs?: number;
}

export interface PluginRunner {
  /** The gate has let this call through. It is made once and never again, whatever comes back. */
  call(call: PluginCall, signal: AbortSignal): Promise<CallOutcome>;
  /** Stops what the session or the settings no longer want. Call it when either may have changed. */
  tidy(): void;
}

/** One process. After a call without an answer it gets no new calls, and stops when the others are back. */
interface Worker {
  plugin: Plugin;
  calls: number;
  retired: boolean;
}

/** One approved code with its grants, and how it has done in this session. */
interface Post {
  id: string;
  /** Changes with the code and the grants. */
  approved: string;
  starting: Promise<Result<Worker>> | undefined;
  failures: number;
  calls: number;
}

/** The first start and one restart. */
const MOST_FAILURES = 2;

const refused = (problem: string): CallOutcome => ({ status: "refused", problem });
const approvedAs = ({ fingerprint, receives, tools }: PluginSettings) =>
  JSON.stringify([fingerprint, receives, tools]);

/** Undefined when the signal comes first. */
function orAborted<T>(work: Promise<T>, signal: AbortSignal): Promise<T | undefined> {
  if (signal.aborted) return Promise.resolve(undefined);
  return new Promise((resolve, reject) => {
    const abort = () => resolve(undefined);
    signal.addEventListener("abort", abort, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}

const stop = ({ plugin }: Worker) => void plugin.stop().catch(() => {});

class Runner implements PluginRunner {
  readonly #parts: RunnerParts;
  readonly #posts = new Map<string, Post>();

  constructor(parts: RunnerParts) {
    this.#parts = parts;
  }

  async call(call: PluginCall, signal: AbortSignal): Promise<CallOutcome> {
    const post = this.#postFor(call);
    post.calls++;
    try {
      return await this.#callAt(post, call, signal);
    } finally {
      post.calls--;
      this.tidy();
    }
  }

  tidy(): void {
    const { plugins } = this.#parts.settings();
    for (const post of this.#posts.values()) {
      const now = Object.hasOwn(plugins, post.id) ? plugins[post.id] : undefined;
      const isApproved = now !== undefined && approvedAs(now) === post.approved;
      // A call on its way may be a delivery, so the end of a session waits for it. A withdrawn approval does not.
      if (!isApproved || (post.calls === 0 && !this.#parts.isSessionOn())) this.#close(post);
    }
  }

  #postFor({ pluginId: id, settings }: PluginCall): Post {
    const approved = approvedAs(settings);
    const known = this.#posts.get(id);
    if (known?.approved === approved) return known;
    if (known) this.#close(known);
    const post: Post = { id, approved, starting: undefined, failures: 0, calls: 0 };
    this.#posts.set(id, post);
    return post;
  }

  async #callAt(post: Post, call: PluginCall, signal: AbortSignal): Promise<CallOutcome> {
    const { label } = call.settings;
    const started = await orAborted(this.#running(post, call), signal);
    if (!started) return refused(`${label} took too long to start, so nothing was sent.`);
    if (!started.ok) return refused(started.problem);
    if (this.#posts.get(post.id) !== post) return refused(`${label} was stopped, so nothing was sent.`);
    return this.#ask(post, started.value, call, signal);
  }

  async #ask(post: Post, worker: Worker, call: PluginCall, signal: AbortSignal): Promise<CallOutcome> {
    worker.calls++;
    const outcome = await worker.plugin.call(call.tool, call.material, signal);
    worker.calls--;
    // It crashed or hangs. The next call gets a fresh one, and this call is not repeated.
    if (outcome.status === "unknown" && !signal.aborted && !worker.retired) {
      worker.retired = true;
      this.#failed(post);
    }
    if (worker.retired && worker.calls === 0) stop(worker);
    return outcome;
  }

  async #running(post: Post, call: PluginCall): Promise<Result<Worker>> {
    const was = post.starting;
    const known = await was;
    if (known?.ok && !known.value.retired && known.value.plugin.isRunning()) return known;
    // It ended between two calls. Another call that waited here may have noticed it first.
    if (known?.ok && post.starting === was) {
      known.value.retired = true;
      this.#failed(post);
    }
    if (post.starting) return post.starting;
    if (post.failures >= MOST_FAILURES) {
      const problem = `${call.settings.label} stopped working twice, so it stays off until the next session.`;
      return { ok: false, problem };
    }
    post.starting = this.#start(post, call);
    return post.starting;
  }

  async #start(post: Post, { pluginId: id, settings }: PluginCall): Promise<Result<Worker>> {
    const { store, startWithinMs, answerWithinMs } = this.#parts;
    const approved = await store.approvedFile(id, settings.fingerprint);
    const limits = {
      ...(startWithinMs === undefined ? {} : { startWithinMs }),
      ...(answerWithinMs === undefined ? {} : { answerWithinMs }),
    };
    const started = approved.ok ? await startPlugin({ id, settings, store, ...limits }) : approved;
    if (started.ok) return { ok: true, value: { plugin: started.value, calls: 0, retired: false } };
    post.starting = undefined;
    // Code that is missing or changed was never started, so it does not count.
    if (approved.ok) post.failures++;
    return started;
  }

  #failed(post: Post): void {
    post.starting = undefined;
    post.failures++;
  }

  #close(post: Post): void {
    if (this.#posts.get(post.id) === post) this.#posts.delete(post.id);
    void post.starting?.then((started) => {
      if (started.ok) stop(started.value);
    });
  }
}

export const createPluginRunner = (parts: RunnerParts): PluginRunner => new Runner(parts);
