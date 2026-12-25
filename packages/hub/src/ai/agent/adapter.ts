/** An agent on this machine as Exploroo's AI. One session drafts, a second one only ever makes approved calls. */
import { basename } from "node:path";
import type { ContentBlock } from "@agentclientprotocol/sdk";
import {
  type AiAdapter,
  type AiEvent,
  type AiHealth,
  type AiPrompt,
  type CallOutcome,
  type ConnectorCall,
  HUB_SERVER,
  inTurn,
  type ToolHost,
} from "@exploroo/core";
import { makePrivateFolder } from "../../platform/index.js";
import { type AgentTool, type AiDeps, type AiLimits, LIMITS } from "../deps.js";
import { heardBy, Reply } from "../reply.js";
import { textQueue } from "../text-queue.js";
import { type BridgeStart, inviteBridge } from "../tool-service.js";
import { findAgent } from "./any-agent.js";
import { deliver } from "./delivery.js";
import type { AgentSettings, Found, Purpose } from "./kind.js";
import { AgentLink } from "./link.js";
import { whyCutShort, whyFailed } from "./problems.js";

interface Session {
  instructions: string;
  tools: ToolHost;
}

/** A delivery session is never given Exploroo's own tools, so whatever has their name there is something else. */
export function connectorGate(gate: AiDeps["gate"]): AiDeps["gate"] {
  return {
    decide(request) {
      const poses = request.kind === "agent-tool" && request.server === HUB_SERVER;
      return poses ? { verdict: "deny", why: "This is not Exploroo's own tool." } : gate.decide(request);
    },
  };
}

export class AgentAdapter implements AiAdapter {
  readonly #settings: AgentSettings;
  readonly #deps: AiDeps;
  readonly #limits: AiLimits;
  /** One prompt at a time: an agent has one conversation. */
  readonly #drafting = inTurn();
  readonly #delivering = inTurn();
  /** Links that are open or opening, by what they are for. */
  readonly #links = new Map<string, Promise<AgentLink>>();
  #reply: Reply | undefined;
  #found: Promise<Found> | undefined;
  #session: Session | undefined;
  #stopped = false;

  constructor(settings: AgentSettings, deps: AiDeps) {
    this.#settings = settings;
    this.#deps = deps;
    this.#limits = { ...LIMITS, ...deps.limits };
  }

  async start({ instructions, tools }: Session): Promise<AiHealth> {
    const session = { instructions, tools: heardBy(tools, () => this.#reply) };
    this.#session = session;
    this.#stopped = false;
    const { label } = this.#settings;
    try {
      await this.#draftingLink(session);
      const { asksBeforeTools, advice } = await this.#find();
      for (const connector of this.#deps.connectors ?? []) {
        // Ahead of time only. A failure is told when a delivery needs it.
        void this.#connectorLink(connector).catch(() => {});
      }
      return { ready: true, says: `${label} is ready.`, asksBeforeTools, ...(advice ? { fix: advice } : {}) };
    } catch (error) {
      this.#found = undefined;
      const { problem, fix } = whyFailed(error, label, this.#command);
      return { ready: false, says: problem, asksBeforeTools: false, ...(fix ? { fix } : {}) };
    }
  }

  get #command(): string {
    return basename(this.#settings.command);
  }

  #find(): Promise<Found> {
    this.#found ??= (async () => {
      const { emptyFolder } = this.#deps;
      const folder = this.#settings.folder ?? emptyFolder;
      if (folder === emptyFolder) await makePrivateFolder(emptyFolder);
      return findAgent({ settings: this.#settings, deps: this.#deps, folder });
    })();
    return this.#found;
  }

  /** The open link for a purpose. One that has ended is opened again. */
  #link(key: string, purpose: Purpose, bridge?: () => BridgeStart): Promise<AgentLink> {
    const before = this.#links.get(key);
    const link = (async () => {
      const open = await before?.catch(() => undefined);
      if (open?.usable) return open;
      await open?.close();
      return this.#open(purpose, bridge?.());
    })();
    this.#links.set(key, link);
    return link;
  }

  async #open(purpose: Purpose, bridge: BridgeStart | undefined): Promise<AgentLink> {
    try {
      const plan = await (await this.#find()).plan(purpose);
      const link = await AgentLink.open({
        plan,
        label: this.#settings.label,
        folder: this.#settings.folder ?? this.#deps.emptyFolder,
        gate: purpose.for === "drafts" ? this.#deps.gate : connectorGate(this.#deps.gate),
        ...(bridge ? { bridge } : {}),
        ...this.#limits,
      });
      if (this.#stopped) await link.close();
      return link;
    } catch (error) {
      bridge?.cancel();
      throw error;
    }
  }

  #draftingLink({ instructions, tools }: Session): Promise<AgentLink> {
    return this.#link("drafts", { for: "drafts", instructions }, () => inviteBridge(tools, this.#deps));
  }

  #connectorLink({ server, tool, folder }: AgentTool): Promise<AgentLink> {
    const purpose: Purpose = { for: "connector", server, tool, ...(folder ? { folder } : {}) };
    return this.#link(JSON.stringify([server, tool, folder]), purpose);
  }

  async *send(prompt: AiPrompt, signal: AbortSignal): AsyncIterable<AiEvent> {
    const words = textQueue();
    const turn = this.#drafting(() => this.#turn(prompt, words.push, signal)).finally(words.end);
    // Told below. Without this, a failure while the text is still read would count as unhandled.
    turn.catch(() => {});
    for await (const text of words.read()) yield { type: "text", text };
    try {
      const problem = await turn;
      if (problem && !signal.aborted) yield { type: "failed", ...problem };
    } catch (error) {
      if (!signal.aborted) yield { type: "failed", ...whyFailed(error, this.#settings.label, this.#command) };
    }
  }

  async #turn({ card, picture }: AiPrompt, onText: (text: string) => void, signal: AbortSignal) {
    if (signal.aborted) return undefined;
    if (!this.#session || this.#stopped) throw new Error("The session is over.");
    const link = await this.#draftingLink(this.#session);
    const blocks: ContentBlock[] = [{ type: "text", text: card }];
    if (picture && link.takesPictures) {
      blocks.push({ type: "image", mimeType: picture.format, data: picture.data });
    }
    const reply = new Reply();
    this.#reply = reply;
    const hear = (piece: string) => {
      const text = reply.take(piece);
      if (text) onText(text);
    };
    const reason = await link.prompt(blocks, { onText: hear, signal });
    return whyCutShort(reason, this.#settings.label, link.calls.refusedOne);
  }

  callConnector(call: ConnectorCall, signal: AbortSignal): Promise<CallOutcome> {
    return this.#delivering(async () => {
      const { serverName: server, folder } = call.settings;
      if (!server) {
        return {
          status: "refused",
          problem: "The settings do not say what your agent calls this connector.",
        };
      }
      let link: AgentLink;
      try {
        link = await this.#connectorLink({ server, tool: call.tool, ...(folder ? { folder } : {}) });
      } catch (error) {
        const { problem, fix } = whyFailed(error, this.#settings.label, this.#command);
        return { status: "refused", problem: `${problem} Nothing was sent.${fix ? ` ${fix}` : ""}` };
      }
      const inTime = AbortSignal.any([signal, AbortSignal.timeout(this.#limits.deliverWithinMs)]);
      return deliver({ call, server, link, openHook: this.#deps.openHook, signal: inTime });
    });
  }

  async stop(): Promise<void> {
    this.#stopped = true;
    const open = [...this.#links.values()];
    this.#links.clear();
    await Promise.all(open.map(async (link) => (await link.catch(() => undefined))?.close()));
  }
}
