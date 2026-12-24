/** Keeps the spoken reply to what the person should hear: what came before the draft, not the "done" after it. */
import type { ToolHost } from "@exploroo/core";
import type { ToolName } from "@exploroo/protocol";

/** These end the AI's work on a remark. The panel shows them, so nobody needs to hear that they happened. */
const HANDS_IN: ReadonlySet<ToolName> = new Set<ToolName>([
  "submit_issue_draft",
  "ask_user",
  "propose_settings_change",
  "propose_plugin",
]);

export class Reply {
  #text = "";
  /** A draft or a question went in after the person had heard something. The rest is only an echo of it. */
  #complete = false;
  /** A tool ran since the last piece of text, so the next piece starts a new line. */
  #toolBetween = false;

  get text(): string {
    return this.#text;
  }

  /** What to pass on of a new piece of text. Empty when it only reports what the panel shows already. */
  take(piece: string): string {
    if (this.#complete) return "";
    const gap = this.#toolBetween && this.#text && !/\s$/.test(this.#text) ? "\n" : "";
    this.#toolBetween = false;
    this.#text += gap + piece;
    return gap + piece;
  }

  tool(name: ToolName, ok: boolean): void {
    this.#toolBetween = true;
    if (!ok) this.#complete = false;
    else if (HANDS_IN.has(name) && this.#text) this.#complete = true;
  }
}

/** The same tools, with the reply of the current remark told about each call. */
export function heardBy(tools: ToolHost, current: () => Reply | undefined): ToolHost {
  return {
    async call(name, input) {
      const answer = await tools.call(name, input);
      current()?.tool(name, answer.ok);
      return answer;
    },
  };
}
