/** What a provider sends while it answers, as plain data: one answer for each protocol. */

export interface Said {
  text?: string;
  uses?: { id: string; name: string; input: unknown }[];
  /** Ended by the length limit. */
  cut?: boolean;
}

type Event = { type: string } & Record<string, unknown>;

const asStream = (events: Event[]) =>
  events.map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`).join("");

/** The Messages API of Anthropic, with a thinking block that must come back unchanged. */
export function messagesStream({ text, uses = [], cut }: Said): string {
  const usage = { input_tokens: 10, output_tokens: 5 };
  const blocks = [
    {
      start: { type: "thinking", thinking: "", signature: "" },
      delta: { type: "signature_delta", signature: "signed" },
    },
    ...(text ? [{ start: { type: "text", text: "" }, delta: { type: "text_delta", text } }] : []),
    ...uses.map(({ id, name, input }) => ({
      start: { type: "tool_use", id, name, input: {} },
      delta: { type: "input_json_delta", partial_json: JSON.stringify(input) },
    })),
  ];
  const ended = uses.length > 0 ? "tool_use" : "end_turn";
  return asStream([
    {
      type: "message_start",
      message: {
        id: "m",
        type: "message",
        role: "assistant",
        model: "x",
        content: [],
        stop_reason: null,
        usage,
      },
    },
    ...blocks.flatMap(({ start, delta }, index) => [
      { type: "content_block_start", index, content_block: start },
      { type: "content_block_delta", index, delta },
      { type: "content_block_stop", index },
    ]),
    { type: "message_delta", delta: { stop_reason: cut ? "max_tokens" : ended }, usage },
    { type: "message_stop" },
  ]);
}

/** The Responses API of OpenAI, which xAI speaks as well. */
export function responsesStream({ text, uses = [], cut }: Said): string {
  const items = [
    { type: "reasoning", id: "rs", summary: [], encrypted_content: "sealed" },
    ...uses.map(({ id, name, input }) => ({
      type: "function_call",
      id: `fc_${id}`,
      call_id: id,
      name,
      arguments: JSON.stringify(input),
    })),
  ];
  const response = cut ? { incomplete_details: { reason: "max_output_tokens" } } : {};
  return asStream([
    ...(text ? [{ type: "response.output_text.delta", delta: text }] : []),
    ...items.map((item) => ({ type: "response.output_item.done", item })),
    { type: cut ? "response.incomplete" : "response.completed", response },
  ]);
}
