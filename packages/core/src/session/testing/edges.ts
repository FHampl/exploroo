/** The remaining outer edges as fakes: speech, the voice, couriers, plug-ins, health and the log. */
import type { ConnectorSource, FoundConnector } from "@exploroo/protocol";
import type { ToolShape } from "../../delivery/change-tool.js";
import type {
  CallOutcome,
  ConnectorCall,
  Heard,
  PluginCall,
  Result,
  Speaker,
  SpeechEngine,
  SpeechStream,
} from "../../ports.js";
import type {
  AgentConnectors,
  Couriers,
  FileDelivery,
  Habits,
  Health,
  HealthProbes,
  IssueTool,
  PluginHolder,
  ReportDelivery,
  SessionLog,
  VoicePacks,
} from "../ports.js";

const heard = (text: string, final: boolean): Heard => ({ text, words: [], final });

/** Hears what a test says it hears. The samples are only counted, since no fake can understand sound. */
export class FakeSpeech implements SpeechEngine {
  samples = 0;
  streams = 0;
  canceled = 0;
  isBroken = false;
  /** How often a session asked for the model to be loaded ahead. */
  prepared = 0;
  /** With `held`, the last words of a remark come only when a test calls `release`, or never. */
  ending: "at once" | "held" = "at once";
  readonly #held: { resolve(text?: string): void; reject(error: Error): void }[] = [];
  #understand: ((text: string) => void) | undefined;

  async prepare(): Promise<void> {
    this.prepared += 1;
  }

  listen(onWords: (heard: Heard) => void): SpeechStream {
    if (this.isBroken) throw new Error("no voice pack");
    this.streams += 1;
    let said = "";
    this.#understand = (text) => {
      said = text;
      onWords(heard(text, false));
    };
    const later = () =>
      new Promise<Heard>((resolve, reject) => {
        this.#held.push({ resolve: (text = said) => resolve(heard(text, true)), reject });
      });
    return {
      hear: (samples) => {
        this.samples += samples.length;
      },
      finish: () => (this.ending === "held" ? later() : Promise.resolve(heard(said, true))),
      cancel: () => {
        this.canceled += 1;
      },
    };
  }

  /** The person has said this much by now. */
  understand(text: string): void {
    this.#understand?.(text);
  }

  /** The last words of the oldest remark that waits for them arrive. */
  release(text?: string): void {
    this.#held.shift()?.resolve(text);
  }

  /** The speech process dies under the oldest remark that waits for its last words. */
  crash(): void {
    this.#held.shift()?.reject(new Error("the speech process ended"));
  }
}

export class FakeSpeaker implements Speaker {
  readonly said: string[] = [];
  hushes = 0;

  async say(text: string): Promise<void> {
    this.said.push(text);
  }

  hush(): void {
    this.hushes += 1;
  }
}

const DONE: CallOutcome = { status: "done", link: "https://tracker.test/issue/1", says: "Created." };

export class FakeCouriers implements Couriers {
  readonly calls: ConnectorCall[] = [];
  readonly files: FileDelivery[] = [];
  readonly reports: ReportDelivery[] = [];
  /** One outcome per delivery, first in first out. Without one a delivery succeeds. */
  outcomes: (CallOutcome | "hang")[] = [];
  schema: Result<unknown> = { ok: true, value: { type: "object", properties: {} } };
  /** The tool beside it that changes an issue. */
  changer: Result<ToolShape | undefined> = { ok: true, value: undefined };
  /** Every call of a plug-in's tool, and how the plug-in answers. Without `plugin` each one says "ok". */
  readonly pluginCalls: PluginCall[] = [];
  readonly pluginStops: AbortSignal[] = [];
  plugin: ((call: PluginCall) => CallOutcome | "hang") | undefined;

  #outcome(): Promise<CallOutcome> {
    const outcome = this.outcomes.shift() ?? DONE;
    return outcome === "hang" ? new Promise(() => undefined) : Promise.resolve(outcome);
  }

  callConnector(call: ConnectorCall): Promise<CallOutcome> {
    this.calls.push(call);
    return this.#outcome();
  }

  writeFile(delivery: FileDelivery): Promise<CallOutcome> {
    this.files.push(delivery);
    return this.#outcome();
  }

  writeReport(delivery: ReportDelivery): Promise<CallOutcome> {
    this.reports.push(delivery);
    return this.#outcome();
  }

  callPlugin(call: PluginCall, signal: AbortSignal): Promise<CallOutcome> {
    // A copy, as the plug-in's process would get it.
    this.pluginCalls.push(JSON.parse(JSON.stringify(call)) as PluginCall);
    this.pluginStops.push(signal);
    const outcome = this.plugin?.(call) ?? { status: "done", says: "ok" };
    return outcome === "hang" ? new Promise(() => undefined) : Promise.resolve(outcome);
  }

  async toolSchema(): Promise<Result<unknown>> {
    return this.schema;
  }

  async changeTool(): Promise<Result<ToolShape | undefined>> {
    return this.changer;
  }

  /** Everything that left, whatever the way. */
  get sent(): number {
    return this.calls.length + this.files.length + this.reports.length;
  }
}

export class FakePlugins implements PluginHolder {
  readonly held = new Map<string, string>();
  readonly installed: string[] = [];
  readonly discarded: string[] = [];

  async hold(id: string, code: string): Promise<Result<string>> {
    this.held.set(id, code);
    return { ok: true, value: `code:${code.length}` };
  }

  async install(id: string): Promise<Result<undefined>> {
    this.installed.push(id);
    return { ok: true, value: undefined };
  }

  async discard(id: string): Promise<void> {
    this.discarded.push(id);
    this.held.delete(id);
  }
}

const READY: Health = { ready: true, says: "Ready." };

export class FakeHealth implements HealthProbes, VoicePacks {
  aiHealth = READY;
  destinationHealth = READY;
  voiceHealth = READY;
  installs = 0;
  /** Set by `install`. A test calls it to end the download. */
  finishInstall: ((result: Result<undefined>) => void) | undefined;
  progress: ((done: number) => void) | undefined;

  readonly ai = async () => this.aiHealth;
  readonly destination = async () => this.destinationHealth;
  readonly health = async () => this.voiceHealth;

  install(_language: string, onProgress: (done: number) => void): Promise<Result<undefined>> {
    this.installs += 1;
    this.progress = onProgress;
    return new Promise((resolve) => {
      this.finishInstall = resolve;
    });
  }
}

/** The connectors of an agent, by hand. A test sets what each look gives. */
export class FakeConnectors implements AgentConnectors {
  found: Result<FoundConnector[]> = { ok: true, value: [] };
  readonly looked: ConnectorSource[] = [];
  readonly signals: AbortSignal[] = [];
  look: (from: ConnectorSource) => Promise<Result<IssueTool>> = async () => ({ ok: false, problem: "No." });

  learn: () => Promise<Result<Habits>> = async () => ({ ok: false, problem: "No." });

  readonly list = async () => this.found;

  issueTool(from: ConnectorSource, signal: AbortSignal): Promise<Result<IssueTool>> {
    this.looked.push(from);
    this.signals.push(signal);
    return this.look(from);
  }

  changer: () => Promise<Result<ToolShape | undefined>> = async () => ({ ok: true, value: undefined });

  changeTool(from: ConnectorSource, _tool: string, signal: AbortSignal) {
    this.looked.push(from);
    this.signals.push(signal);
    return this.changer();
  }

  habits(_from: ConnectorSource, _tool: IssueTool, signal: AbortSignal): Promise<Result<Habits>> {
    this.signals.push(signal);
    return this.learn();
  }
}

export class FakeLog implements SessionLog {
  readonly events: string[] = [];
  readonly problems: { event: string; error: unknown }[] = [];

  note(event: string): void {
    this.events.push(event);
  }

  problem(event: string, error: unknown): void {
    this.problems.push({ event, error });
  }
}
