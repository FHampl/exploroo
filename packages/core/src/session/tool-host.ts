/** The nine tools as the AI calls them. Input is checked here, and every refusal says what to do instead. */
import { TOOLS, type ToolInput, type ToolName } from "@exploroo/protocol";
import type { z } from "zod";
import { visibleOnlyIn } from "../context/text.js";
import { isRecord } from "../policy/same-json.js";
import type { ToolAnswer, ToolHost } from "../ports.js";
import { valueAt } from "../settings/edit.js";
import type { Asks } from "./asks.js";
import type { Drafts } from "./drafts.js";
import type { PluginProposals } from "./plugin-proposals.js";
import type { ReadingTools } from "./reading-tools.js";
import type { Changes } from "./settings-changes.js";
import type { Shared } from "./shared.js";
import type { Voice } from "./speak.js";
import type { Thread } from "./threads.js";
import type { LiveTurn } from "./turns.js";
import { TELLS } from "./words.js";

export interface ToolParts {
  reading: ReadingTools;
  drafts: Drafts;
  asks: Asks;
  changes: Changes;
  plugins: PluginProposals;
  voice: Voice;
  /** The turn the AI is in. Outside one, nothing it hands in is taken. */
  turn(): LiveTurn | undefined;
  thread(remarkId: string): Thread | undefined;
}

type Handlers = { [N in ToolName]: (input: ToolInput<N>, raw: unknown) => ToolAnswer | Promise<ToolAnswer> };

const HANDS_IN: readonly ToolName[] = [
  "submit_issue_draft",
  "ask_user",
  "propose_settings_change",
  "propose_plugin",
];
/** A refusal of these leaves the remark without a draft, so the AI is asked once more when it ends there. */
const MUST_BE_TAKEN: readonly ToolName[] = ["submit_issue_draft", "ask_user"];
const refuse = (text: string): ToolAnswer => ({ ok: false, text });

/** Names what is missing or wrong, never the value, so the AI can hand it in again (ISS-2.b). */
function explain(error: z.ZodError, raw: unknown): string {
  const lines = error.issues.slice(0, 4).map((issue) => {
    const path = issue.path.map(String);
    const name = path.join(".") || "the input";
    if (issue.code === "unrecognized_keys") return `there is no field called ${issue.keys.join(", ")}`;
    if (valueAt(raw, path) === undefined) return `${name} is missing`;
    return `${name}: ${issue.message.charAt(0).toLowerCase()}${issue.message.slice(1)}`;
  });
  return `Refused, nothing was taken: ${lines.join(". ")}. Correct it and call the tool again.`;
}

/** What the AI writes is shown to a person somewhere. Text that draws nothing is taken out of all of it, but code is judged as it is. */
function seen(input: unknown): unknown {
  if (!isRecord(input) || typeof input.code !== "string") return visibleOnlyIn(input);
  const { code, ...rest } = input;
  return { ...visibleOnlyIn(rest), code };
}

export class SessionTools implements ToolHost {
  readonly #shared: Shared;
  readonly #parts: ToolParts;
  readonly #handlers: Handlers;

  constructor(shared: Shared, parts: ToolParts) {
    this.#shared = shared;
    this.#parts = parts;
    const { reading, drafts, changes, plugins } = parts;
    this.#handlers = {
      get_journey: (input) => reading.journey(input),
      get_errors: (input) => reading.errors(input),
      get_element: (input) => reading.element(input),
      get_page_outline: (input) => reading.outline(input),
      get_screenshot: (input) => reading.screenshot(input),
      submit_issue_draft: (input, raw) => drafts.submit(input, raw),
      ask_user: (input) => this.#ask(input),
      propose_settings_change: (input) => changes.propose(input, this.#parts.turn()?.remarkId ?? ""),
      propose_plugin: (input) => plugins.propose(input),
    };
  }

  async call(name: ToolName, input: unknown): Promise<ToolAnswer> {
    const turn = this.#parts.turn();
    if (turn) turn.touchedAt = this.#shared.ports.clock.now();
    if (!Object.hasOwn(TOOLS, name)) return refuse(TELLS.noTool);
    const handsIn = HANDS_IN.includes(name);
    if (handsIn && !turn) return refuse(TELLS.noTurn);
    const answer = await this.#run(name, input ?? {});
    // A turn that ended meanwhile is not told. What it says later counts for nothing.
    if (handsIn && turn && this.#parts.turn() === turn) this.#note(turn, name, answer);
    return answer;
  }

  async #run(name: ToolName, raw: unknown): Promise<ToolAnswer> {
    const parsed = TOOLS[name].input.safeParse(raw);
    if (!parsed.success) return refuse(explain(parsed.error, raw));
    const handle = this.#handlers[name] as (input: unknown, raw: unknown) => ToolAnswer | Promise<ToolAnswer>;
    try {
      return await handle(seen(parsed.data), raw);
    } catch (error) {
      this.#shared.log.problem("tool.failed", error);
      return refuse(TELLS.failed);
    }
  }

  #note(turn: LiveTurn, name: ToolName, answer: ToolAnswer): void {
    if (answer.ok) {
      turn.handed += 1;
      turn.refused = undefined;
    } else if (MUST_BE_TAKEN.includes(name)) {
      turn.refused = answer.text;
    }
  }

  /** `ask_user`: one question at a time, shown on a card, and said aloud after a spoken remark (ISS-4.a). */
  #ask({ remarkId, question }: ToolInput<"ask_user">): ToolAnswer {
    const { asks, voice } = this.#parts;
    const thread = this.#parts.thread(remarkId);
    if (!thread) return refuse(TELLS.noRemark);
    if (asks.question) return refuse(TELLS.oneQuestion);
    const id = this.#shared.ports.clock.id("ask");
    const message = {
      type: "ask",
      id,
      kind: "question",
      title: question,
      why: "",
      open: true,
      remarkId,
    } as const;
    asks.open({ kind: "question", message, remarkId, question });
    voice.add(question);
    return { ok: true, text: TELLS.asked };
  }
}
