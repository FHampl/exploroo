/** Stands in for the hub while an AI is tried by hand: answers the tools and notes what came in, and when. */
import { answerRead, JourneyLog, type ToolHost } from "@exploroo/core";
import { TOOLS } from "@exploroo/protocol";
import { abilities, SAMPLE_CARDS } from "./cards.js";

export interface Came {
  at: number;
  name: string;
  input: unknown;
  ok: boolean;
}

const OUTLINE = ["main", "  heading Summary", "  table Order lines", "  button Save"];

export function tryDesk(): { tools: ToolHost; came: Came[] } {
  const came: Came[] = [];
  const answer = (name: keyof typeof TOOLS, input: unknown) => {
    switch (name) {
      case "submit_issue_draft":
        return { ok: true, text: "The draft is waiting for the person's approval." };
      case "ask_user":
        return { ok: true, text: "The question is shown. The answer comes as the next remark." };
      case "propose_settings_change":
        return { ok: true, text: "Changed." };
      case "propose_plugin":
      case "get_screenshot":
        return { ok: false, text: "Not available here." };
      default: {
        const id = (input as { remarkId?: string }).remarkId;
        const remark = SAMPLE_CARDS.find(({ input: card }) => card.remark.id === id)?.input.remark;
        const context = { log: new JourneyLog(), abilities, now: Date.now(), outline: OUTLINE };
        return answerRead(name, input as never, { ...context, ...(remark ? { remark } : {}) });
      }
    }
  };
  const tools: ToolHost = {
    async call(name, raw) {
      const input = TOOLS[name].input.safeParse(raw);
      came.push({ at: Date.now(), name, input: input.success ? input.data : raw, ok: input.success });
      return input.success
        ? answer(name, input.data)
        : {
            ok: false,
            text: `Not accepted: ${input.error.issues.map((one) => `${one.path.join(".")} ${one.message}`).join("; ")}`,
          };
    },
  };
  return { tools, came };
}
