/** Follows an agent's tool calls: joins each request with what came before, and lets the policy gate answer it. */

import type {
  RequestPermissionRequest,
  RequestPermissionResponse,
  SessionUpdate,
  ToolCallUpdate,
} from "@agentclientprotocol/sdk";
import type { PolicyGate } from "@exploroo/core";

export interface AskedCall {
  server: string;
  tool: string;
  fields: unknown;
}

/** Everything the agent said about one call so far. */
export type KnownCall = Partial<Omit<ToolCallUpdate, "toolCallId">>;

/** Reads server, tool and fields. `undefined` when they cannot be seen, which is a refusal. */
export type Identify = (request: KnownCall, earlier: KnownCall | undefined) => AskedCall | undefined;

/** A call that ran or may have run. */
export interface Followed {
  call: AskedCall | undefined;
  verdict: "allowed" | "refused" | "not asked";
  ended?: "completed" | "failed";
  output: unknown;
}

function merged(known: KnownCall, update: KnownCall): KnownCall {
  const said = Object.entries(update).filter(([, value]) => value !== undefined && value !== null);
  return { ...known, ...Object.fromEntries(said) };
}

export class ToolCalls {
  readonly #gate: Pick<PolicyGate, "decide">;
  readonly #identify: Identify;
  readonly #known = new Map<string, KnownCall>();
  readonly #verdicts = new Map<string, "allowed" | "refused">();
  /** Called after each change. */
  onChange: (() => void) | undefined;

  constructor(gate: Pick<PolicyGate, "decide">, identify: Identify) {
    this.#gate = gate;
    this.#identify = identify;
  }

  /** Forgets the calls of the turn before. */
  newTurn(): void {
    this.#known.clear();
    this.#verdicts.clear();
  }

  get refusedOne(): boolean {
    return [...this.#verdicts.values()].includes("refused");
  }

  note(update: SessionUpdate): void {
    if (update.sessionUpdate !== "tool_call" && update.sessionUpdate !== "tool_call_update") return;
    const { toolCallId, sessionUpdate: _, ...said } = update;
    this.#known.set(toolCallId, merged(this.#known.get(toolCallId) ?? {}, said));
    this.onChange?.();
  }

  /** Only a once-only option is ever picked. "Always" would write a rule that skips the gate next time. */
  answer({ toolCall, options }: RequestPermissionRequest): RequestPermissionResponse {
    const { toolCallId, ...request } = toolCall;
    const call = this.#identify(request, this.#known.get(toolCallId));
    const visible = call?.server && call.tool && typeof call.fields === "object" && call.fields !== null;
    // One id is answered once. A second request under it could stand for something else.
    const fresh = !this.#verdicts.has(toolCallId);
    const once = options.find(({ kind }) => kind === "allow_once");
    const allowed =
      visible && fresh && once && this.#gate.decide({ kind: "agent-tool", ...call }).verdict === "allow";
    if (fresh) this.#verdicts.set(toolCallId, allowed ? "allowed" : "refused");
    this.#known.set(toolCallId, merged(this.#known.get(toolCallId) ?? {}, request));
    this.onChange?.();
    if (allowed) return { outcome: { outcome: "selected", optionId: once.optionId } };
    const no = options.find(({ kind }) => kind === "reject_once");
    return { outcome: no ? { outcome: "selected", optionId: no.optionId } : { outcome: "cancelled" } };
  }

  all(): Followed[] {
    return [...this.#known].map(([id, known]) => ({
      call: this.#identify(known, undefined),
      verdict: this.#verdicts.get(id) ?? "not asked",
      ...(known.status === "completed" || known.status === "failed" ? { ended: known.status } : {}),
      output: known.rawOutput ?? known.content,
    }));
  }
}
