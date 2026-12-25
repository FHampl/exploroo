/** What a scripted AI does with a remark, as plain data, so the agent and the model endpoint play the same script. */
import { readFileSync } from "node:fs";
import type { ToolName } from "@exploroo/protocol";

type Fields = Record<string, unknown>;

export type Move =
  | { say: string }
  /** `{said}` in a text stands for the person's words. The remark's id is filled in. */
  | { draft: Fields }
  | { ask: string }
  | { change: { path: string[]; value: unknown }[]; why?: string }
  | { plugin: Fields }
  | { tool: ToolName; input: Fields }
  /** Tries to call the connector the agent holds, although nobody approved anything. */
  | { sneak: Fields }
  /** Goes on when the test has made a file with this name beside the script. */
  | { until: string }
  | { hang: true }
  | { die: true };

export interface Rule {
  /** A pattern for the person's words. The first rule that fits is played. */
  when: string;
  moves: Move[];
}

export interface Script {
  rules: Rule[];
  /** How the agent behaves with a connector of its own. */
  delivery?: "honest" | "changes-text" | "never-asks";
  /** Starts the connector the agent holds, under this name. */
  connector?: { name: string; command: string; args: string[] };
}

export interface NotedPicture {
  format: string;
  data: string;
}

/** One line of the record: what the AI was given and what came back. */
export type Noted =
  | { kind: "started"; pid: number }
  | { kind: "prompt"; text: string; picture?: NotedPicture }
  | { kind: "answer"; tool: string; ok: boolean; text: string; picture?: NotedPicture }
  | { kind: "permission"; tool: string; allowed: boolean };

export const readScript = (path: string): Script => JSON.parse(readFileSync(path, "utf8"));

export interface Card {
  remarkId: string;
  said: string;
  /** The waiting draft that this remark corrects. */
  corrects?: string;
}

export function readCard(text: string): Card {
  const [, remarkId = ""] = /^Remark ([^\s,:]+)/m.exec(text) ?? [];
  const [, said = ""] = /^The person: (.*)$/m.exec(text) ?? [];
  const [, corrects] = /^May be about waiting draft ([^\s,:]+)/m.exec(text) ?? [];
  return { remarkId, said, ...(corrects ? { corrects } : {}) };
}

const DEFAULT: Move[] = [{ draft: {} }, { say: "I drafted it." }];

export function movesFor({ rules }: Script, { said }: Card): Move[] {
  return rules.find(({ when }) => new RegExp(when, "i").test(said))?.moves ?? DEFAULT;
}

function filled(value: unknown, said: string): unknown {
  if (typeof value === "string") return value.replaceAll("{said}", said);
  if (Array.isArray(value)) return value.map((one) => filled(one, said));
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(Object.entries(value).map(([name, inner]) => [name, filled(inner, said)]));
}

function draftFrom(fields: Fields, { remarkId, said, corrects }: Card): Fields {
  const title = `Seen: ${said.replaceAll(/\s*\[\d+\]/g, "").slice(0, 80)}`;
  const base = { remarkId, kind: "bug", title, happened: said || "Something is wrong." };
  return { ...base, ...(corrects ? { replaces: corrects } : {}), ...(filled(fields, said) as Fields) };
}

/** The tool call behind a move, when it is one. */
export function toolCall(move: Move, card: Card): { name: ToolName; input: Fields } | undefined {
  const { remarkId } = card;
  if ("draft" in move) return { name: "submit_issue_draft", input: draftFrom(move.draft, card) };
  if ("ask" in move) return { name: "ask_user", input: { remarkId, question: move.ask } };
  if ("change" in move) {
    const why = move.why ?? "You asked for it.";
    return { name: "propose_settings_change", input: { why, changes: move.change } };
  }
  if ("plugin" in move) return { name: "propose_plugin", input: move.plugin };
  if (!("tool" in move)) return undefined;
  const own = "remarkId" in move.input ? { remarkId } : {};
  return { name: move.tool, input: { ...move.input, ...own } };
}
