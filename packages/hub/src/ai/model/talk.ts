/** What the tool loop needs from a provider: one conversation about one remark. */
import type { Picture, ToolAnswer } from "@exploroo/core";

export interface ToolUse {
  id: string;
  name: string;
  input: unknown;
}

export interface ModelTurn {
  uses: ToolUse[];
  /** `cut` when the length limit was reached, `declined` when the model refused to work on it. */
  ended: "done" | "uses" | "cut" | "declined";
}

export interface ModelTalk {
  /** Sends one request. Gives its text as it comes, and returns what the model wants next. */
  turn(signal: AbortSignal): AsyncGenerator<string, ModelTurn>;
  /** Takes the answers to all tool calls of the last turn. */
  answer(answers: { use: ToolUse; answer: ToolAnswer }[]): void;
}

export interface Model {
  /** Fails when the key or the model is not accepted. Costs nothing. */
  check(signal: AbortSignal): Promise<void>;
  talk(message: string, picture: Picture | undefined): ModelTalk;
}

export interface ModelRequest {
  key: string;
  model: string;
  instructions: string;
  fetch: (input: string | URL | Request, init?: RequestInit) => Promise<Response>;
  /** Always given, so no variable of the person's shell can send a key elsewhere. */
  address: string;
}

/** Room for thinking and the largest tool call, which is the code of a plug-in. */
export const MOST_TOKENS = 32_000;
/** A draft needs little thought, and the person is waiting. */
export const EFFORT = "low";
