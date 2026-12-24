/** A model over an API as Exploroo's AI. It has the nine tools and nothing else. */
import { setTimeout as pause } from "node:timers/promises";
import type { AiAdapter, AiEvent, AiHealth, AiPrompt, ToolHost } from "@exploroo/core";
import type { AiSettings } from "@exploroo/protocol";
import { createOutbound } from "../../platform/index.js";
import { inTurn } from "../../storage/in-turn.js";
import { type AiDeps, type AiLimits, LIMITS, type Problem, type Provider } from "../deps.js";
import { heardBy, Reply } from "../reply.js";
import { textQueue } from "../text-queue.js";
import { callTool } from "../tool-service.js";
import { claude } from "./anthropic.js";
import { History, type PastRemark } from "./history.js";
import { isBusy, waitFor, whyCutShort, whyFailed } from "./problems.js";
import { overResponses } from "./responses.js";
import type { Model, ModelTalk, ModelTurn, ToolUse } from "./talk.js";

type ModelSettings = Extract<AiSettings, { via: "api" }>;

const ADDRESSES: Record<Provider, string> = {
  anthropic: "https://api.anthropic.com",
  openai: "https://api.openai.com/v1",
  xai: "https://api.x.ai/v1",
};
/** Drafting takes two. Looking closer takes a few more. More than this is a model going in circles. */
const MOST_TURNS = 8;
const RETRY_AFTER_MS = [1000, 3000];
const LONGEST_WAIT_MS = 15_000;

interface Session {
  model: Model;
  tools: ToolHost;
  history: History;
}

/** Where a turn puts its text and what it notes for later. */
interface Course {
  onText(text: string): void;
  reply: Reply;
  past: PastRemark;
  signal: AbortSignal;
}

export class ModelAdapter implements AiAdapter {
  readonly #settings: ModelSettings;
  readonly #deps: AiDeps;
  readonly #limits: AiLimits;
  readonly #inTurn = inTurn();
  #session: Session | undefined;
  #ending = new AbortController();

  constructor(settings: ModelSettings, deps: AiDeps) {
    this.#settings = settings;
    this.#deps = deps;
    this.#limits = { ...LIMITS, ...deps.limits };
  }

  async start({ instructions, tools }: { instructions: string; tools: ToolHost }): Promise<AiHealth> {
    const { label, provider, model: name } = this.#settings;
    const not = ({ problem, fix }: Problem): AiHealth => ({
      ready: false,
      says: problem,
      asksBeforeTools: true,
      ...(fix ? { fix } : {}),
    });
    try {
      const key = await this.#deps.keychain.get(provider);
      if (!key)
        return not({ problem: `There is no key for ${label} yet.`, fix: "Add your key in the settings." });
      const model = this.#open(key, instructions);
      await model.check(AbortSignal.timeout(this.#limits.startWithinMs));
      this.#ending = new AbortController();
      this.#session = { model, tools, history: new History() };
      return { ready: true, says: `${label} is ready.`, asksBeforeTools: true };
    } catch (error) {
      return not(whyFailed(error, label, name));
    }
  }

  #open(key: string, instructions: string): Model {
    const { provider, model } = this.#settings;
    const address = this.#deps.addresses?.[provider] ?? ADDRESSES[provider];
    const { origin, host } = new URL(address);
    const allowed = () =>
      this.#deps.gate.decide({ kind: "outbound", origin }).verdict === "allow" ? [host] : [];
    const { silentForMs } = this.#limits;
    const fetch = createOutbound(allowed, { answerWithinMs: silentForMs, silentForMs });
    const request = { key, model, instructions, fetch, address };
    return provider === "anthropic" ? claude(request) : overResponses(request, provider);
  }

  async *send(prompt: AiPrompt, signal: AbortSignal): AsyncIterable<AiEvent> {
    const words = textQueue();
    const either = AbortSignal.any([signal, this.#ending.signal]);
    const work = this.#inTurn(() => this.#remark(prompt, words.push, either)).finally(words.end);
    // Told below. Without this, a failure while the text is still read would count as unhandled.
    work.catch(() => {});
    for await (const text of words.read()) yield { type: "text", text };
    const { label, model } = this.#settings;
    const problem = await work.catch((error) => whyFailed(error, label, model));
    if (problem && !either.aborted) yield { type: "failed", ...problem };
  }

  async #remark({ card, picture }: AiPrompt, onText: (text: string) => void, signal: AbortSignal) {
    if (signal.aborted) return undefined;
    if (!this.#session)
      return { problem: `${this.#settings.label} is not ready.`, fix: "Start the session again." };
    const { model, history, tools } = this.#session;
    const reply = new Reply();
    const past: PastRemark = { card, said: "", drafts: [], asked: [] };
    const talk = model.talk(history.before(card), picture);
    try {
      const ended = await this.#loop(
        talk,
        heardBy(tools, () => reply),
        { onText, reply, past, signal },
      );
      return whyCutShort(ended, this.#settings.label);
    } finally {
      past.said = reply.text;
      if (past.said || past.drafts.length > 0) history.add(past);
    }
  }

  async #loop(talk: ModelTalk, tools: ToolHost, course: Course): Promise<ModelTurn["ended"]> {
    for (let turns = 0; turns < MOST_TURNS; turns++) {
      const { uses, ended } = await patiently(talk, course);
      if (ended !== "uses") return ended;
      const answers = await Promise.all(
        uses.map(async (use) => ({ use, answer: await callTool(tools, use.name, use.input) })),
      );
      course.signal.throwIfAborted();
      for (const { use, answer } of answers) if (answer.ok) remember(use, course.past);
      talk.answer(answers);
    }
    return "cut";
  }

  async stop(): Promise<void> {
    this.#ending.abort();
    this.#session = undefined;
  }
}

function remember({ name, input }: ToolUse, past: PastRemark): void {
  if (typeof input !== "object" || input === null) return;
  if (name === "submit_issue_draft" && "title" in input) past.drafts.push(String(input.title));
  if (name === "ask_user" && "question" in input) past.asked.push(String(input.question));
}

/** Gives the text of one turn as it comes. `heard` is called with the first piece. */
async function listen(
  turn: AsyncGenerator<string, ModelTurn>,
  { onText, reply }: Course,
  heard: () => void,
): Promise<ModelTurn> {
  for (let next = await turn.next(); ; next = await turn.next()) {
    if (next.done) return next.value;
    heard();
    const text = reply.take(next.value);
    if (text) onText(text);
  }
}

/** One turn. Sent again only when the provider was busy and the person has heard nothing of this answer yet. */
async function patiently(talk: ModelTalk, course: Course): Promise<ModelTurn> {
  for (let tries = 0; ; tries++) {
    let silent = true;
    try {
      return await listen(talk.turn(course.signal), course, () => {
        silent = false;
      });
    } catch (error) {
      const planned = RETRY_AFTER_MS[tries];
      const wait = Math.max(planned ?? 0, waitFor(error) ?? 0);
      const worthwhile = silent && planned !== undefined && isBusy(error) && wait <= LONGEST_WAIT_MS;
      if (!worthwhile) throw error;
      await pause(wait, undefined, { signal: course.signal });
    }
  }
}
