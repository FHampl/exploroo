/** An AI that does what a test tells it: draft, ask, talk, stay silent, hang or fail. */
import type { AiSettings } from "@exploroo/protocol";
import type {
  AiAdapter,
  AiEvent,
  AiHealth,
  AiPrompt,
  CallOutcome,
  ConnectorCall,
  ToolAnswer,
  ToolHost,
} from "../../ports.js";

export interface Turn {
  prompt: AiPrompt;
  tools: ToolHost;
  signal: AbortSignal;
}

/** What the AI does with one prompt. */
export type Script = (turn: Turn) => AsyncIterable<AiEvent>;

const text = (words: string): AiEvent => ({ type: "text", text: words });

/** Resolves when the turn is stopped. */
const stopped = (signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (signal.aborted) resolve();
    else signal.addEventListener("abort", () => resolve(), { once: true });
  });

/** A turn in which the AI only does something and says nothing. */
export function acting(work: (turn: Turn) => Promise<unknown>): Script {
  const done = { done: true as const, value: undefined };
  return (turn) => ({ [Symbol.asyncIterator]: () => ({ next: () => work(turn).then(() => done) }) });
}

export const SCRIPTS = {
  /** Hands in one draft and says so. */
  drafts: (input: Record<string, unknown> = {}, words = "Drafted it."): Script =>
    async function* draft({ prompt, tools }) {
      const title = `Issue for ${prompt.remarkId}`;
      const filled = { remarkId: prompt.remarkId, kind: "bug", title, happened: "It broke.", ...input };
      await tools.call("submit_issue_draft", filled);
      if (words) yield text(words);
    },
  asks: (question: string): Script =>
    acting(({ prompt, tools }) => tools.call("ask_user", { remarkId: prompt.remarkId, question })),
  says: (...pieces: string[]): Script =>
    async function* say() {
      for (const piece of pieces) yield text(piece);
    },
  silent: (): Script => async function* nothing() {},
  /** Never ends by itself. */
  hangs: (first = ""): Script =>
    async function* hang({ signal }) {
      if (first) yield text(first);
      await stopped(signal);
    },
  fails: (problem: string, fix?: string): Script =>
    async function* fail() {
      yield { type: "failed", problem, ...(fix ? { fix } : {}) };
    },
  crashes: (): Script =>
    // biome-ignore lint/correctness/useYield: it throws before it could say anything.
    async function* crash() {
      throw new Error("the agent process died");
    },
} as const;

export class FakeAi {
  /** What each started AI was told, by its label. */
  readonly started: { label: string; instructions: string }[] = [];
  readonly prompts: AiPrompt[] = [];
  readonly answers: ToolAnswer[] = [];
  readonly connectorCalls: ConnectorCall[] = [];
  stops = 0;
  health: AiHealth = { ready: true, says: "Ready.", asksBeforeTools: true };
  /** Used when `next` is empty. */
  script: Script = SCRIPTS.drafts();
  /** One script per prompt, first in first out. */
  next: Script[] = [];
  /** Set to let this AI hold a connector. */
  connector: ((call: ConnectorCall) => Promise<CallOutcome>) | undefined;
  startHangs = false;

  /** For `EnginePorts.openAi`. */
  readonly open = (settings: AiSettings): AiAdapter => {
    let tools: ToolHost | undefined;
    const adapter: AiAdapter = {
      start: (session) => {
        tools = this.#recording(session.tools);
        this.started.push({ label: settings.label, instructions: session.instructions });
        return this.startHangs ? new Promise(() => undefined) : Promise.resolve(this.health);
      },
      send: (prompt, signal) => {
        this.prompts.push(prompt);
        const script = this.next.shift() ?? this.script;
        if (!tools) throw new Error("The AI was asked before it was started.");
        return script({ prompt, tools, signal });
      },
      stop: async () => {
        this.stops += 1;
      },
    };
    const { connector } = this;
    if (!connector) return adapter;
    return {
      ...adapter,
      callConnector: (call) => {
        this.connectorCalls.push(call);
        return connector(call);
      },
    };
  };

  #recording(tools: ToolHost): ToolHost {
    return {
      call: async (name, input) => {
        const answer = await tools.call(name, input);
        this.answers.push(answer);
        return answer;
      },
    };
  }
}
