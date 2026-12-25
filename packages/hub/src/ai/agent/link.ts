/** One ACP session with one agent process: starts it, sends prompts, reports text and tool calls, ends it. */
import { Readable, Writable } from "node:stream";
import * as acp from "@agentclientprotocol/sdk";
import type { PolicyGate } from "@exploroo/core";
import { Refusal, type RunningProcess, startProcess } from "../../platform/index.js";
import type { BridgeStart } from "../tool-service.js";
import type { Plan, Wish } from "./kind.js";
import { ToolCalls } from "./tool-calls.js";

const { agent: toAgent, client: toHub } = acp.methods;
/** The strictest first. Used when nothing is known about the agent. */
const STRICT_MODES = ["read-only", "readonly", "ask", "default"];
const CANCEL_MS = 4000;

export interface LinkRequest {
  plan: Plan;
  label: string;
  folder: string;
  gate: Pick<PolicyGate, "decide">;
  bridge?: BridgeStart;
  startWithinMs: number;
  silentForMs: number;
}

export interface Turn {
  onText?: (text: string) => void;
  signal: AbortSignal;
}

export class AgentLink {
  readonly calls: ToolCalls;
  readonly connectorHelp: string | undefined;
  readonly #child: RunningProcess;
  readonly #connection: acp.ClientConnection;
  readonly #silentForMs: number;
  readonly #label: string;
  /** Standing instructions that still wait for the first prompt. */
  #preface: string | undefined;
  #sessionId = "";
  #heard: (() => void) | undefined;
  #onText: ((text: string) => void) | undefined;
  readonly #bridge: BridgeStart | undefined;
  takesPictures = false;
  #ended = false;

  private constructor(child: RunningProcess, { plan, gate, silentForMs, label, bridge }: LinkRequest) {
    this.#child = child;
    this.#silentForMs = silentForMs;
    this.#label = label;
    this.#preface = plan.preface;
    this.#bridge = bridge;
    this.connectorHelp = plan.connectorHelp;
    this.calls = new ToolCalls(gate, plan.identify);
    this.#connection = acp
      .client({ name: "exploroo" })
      .onNotification(toHub.session.update, ({ params }) => this.#take(params.update))
      .onRequest(toHub.session.requestPermission, ({ params }) => {
        this.#heard?.();
        return this.calls.answer(params);
      })
      .connect(
        acp.ndJsonStream(
          Writable.toWeb(child.input),
          Readable.toWeb(child.output) as unknown as ReadableStream<Uint8Array>,
        ),
      );
    void child.ended.then(() => {
      this.#ended = true;
      this.#bridge?.cancel();
      this.#connection.close();
    });
  }

  /** The agent runs, and it can still reach its tools. */
  get usable(): boolean {
    return !this.#ended && this.#bridge?.works() !== false;
  }

  static async open(request: LinkRequest): Promise<AgentLink> {
    const { command, args, env } = request.plan;
    const child = await startProcess({ command, args, env, folder: request.folder });
    const link = new AgentLink(child, request);
    try {
      await inTime(
        link.#greet(request),
        request.startWithinMs,
        () =>
          new Refusal(
            `${request.label} did not start in time.`,
            "Try again. If it stays slow, start it once in a terminal.",
          ),
      );
      return link;
    } catch (error) {
      await link.close();
      throw error;
    }
  }

  async #greet({ plan, folder, bridge }: LinkRequest): Promise<void> {
    const { agent } = this.#connection;
    const hello = await agent.request(toAgent.initialize, {
      protocolVersion: acp.PROTOCOL_VERSION,
      clientInfo: { name: "exploroo", version: "0.1.0" },
      clientCapabilities: {},
    });
    this.takesPictures = hello.agentCapabilities?.promptCapabilities?.image === true;
    const session = await agent.request(toAgent.session.new, {
      cwd: folder,
      mcpServers: bridge ? [asServer(bridge)] : [],
      ...(plan.meta ? { _meta: plan.meta } : {}),
    });
    const { sessionId, modes } = session;
    this.#sessionId = sessionId;
    const offered = modes?.availableModes.map(({ id }) => id) ?? [];
    const modeId = plan.mode ?? STRICT_MODES.find((mode) => offered.includes(mode));
    if (modeId) await agent.request(toAgent.session.setMode, { sessionId, modeId });
    for (const wish of plan.options) await this.#set(wish, session.configOptions ?? []);
  }

  async #set({ id: configId, values, must }: Wish, offered: acp.SessionConfigOption[]): Promise<void> {
    const option = offered.find(({ id }) => id === configId);
    const choices = option?.type === "select" ? option.options.flatMap(valuesOf) : [];
    const value = values.find((one) => choices.includes(one)) ?? (must ? values[0] : undefined);
    if (value === undefined) return;
    const params = { sessionId: this.#sessionId, configId, value };
    await this.#connection.agent.request(toAgent.session.setConfigOption, params).catch(() => {
      throw new Refusal(
        `${this.#label} does not accept "${value}" as its ${configId.replaceAll("_", " ")}.`,
        choices.length > 0
          ? `Choose one of these in the settings: ${choices.join(", ")}.`
          : "Remove it from the settings.",
      );
    });
  }

  #take(update: acp.SessionUpdate): void {
    this.#heard?.();
    this.calls.note(update);
    if (update.sessionUpdate === "agent_message_chunk" && update.content.type === "text") {
      this.#onText?.(update.content.text);
    }
  }

  /** Resolves when the agent has ended its turn, whatever the reason. A silent agent is ended. */
  async prompt(blocks: acp.ContentBlock[], { onText, signal }: Turn): Promise<acp.StopReason> {
    const sessionId = this.#sessionId;
    const preface = this.#preface;
    this.#preface = undefined;
    const prompt = preface ? [{ type: "text" as const, text: preface }, ...blocks] : blocks;
    this.calls.newTurn();
    this.#onText = onText;
    let timer: NodeJS.Timeout | undefined;
    const giveUp = (ms: number) => {
      clearTimeout(timer);
      timer = setTimeout(
        () => void this.close(new Refusal(`${this.#label} did not answer in time.`, "Try again.")),
        ms,
      );
    };
    this.#heard = () => {
      if (!signal.aborted) giveUp(this.#silentForMs);
    };
    const cancel = () => {
      this.#onText = undefined;
      giveUp(CANCEL_MS);
      void this.#connection.agent.notify(toAgent.session.cancel, { sessionId }).catch(() => {});
    };
    this.#heard();
    signal.addEventListener("abort", cancel, { once: true });
    try {
      const { agent } = this.#connection;
      const { stopReason } = await agent.request(toAgent.session.prompt, { sessionId, prompt });
      return stopReason;
    } catch (error) {
      // Not an answer but a broken line: this agent is gone, even if its process has not ended yet.
      if (!(error instanceof acp.RequestError)) await this.close();
      throw error;
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      this.#heard = undefined;
      this.#onText = undefined;
    }
  }

  async close(why?: Error): Promise<void> {
    this.#ended = true;
    this.#bridge?.cancel();
    this.#connection.close(why);
    await this.#child.stop();
  }
}

/** Choices come alone or in groups. */
function valuesOf(choice: acp.SessionConfigSelectOption | acp.SessionConfigSelectGroup): string[] {
  return "value" in choice ? [choice.value] : choice.options.map(({ value }) => value);
}

function asServer({ command, args, env }: BridgeStart): acp.McpServer {
  return {
    name: "exploroo",
    command,
    args,
    env: Object.entries(env).map(([name, value]) => ({ name, value })),
  };
}

async function inTime<T>(work: Promise<T>, ms: number, late: () => Error): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const tooLate = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(late()), ms);
  });
  try {
    return await Promise.race([work, tooLate]);
  } finally {
    clearTimeout(timer);
  }
}
