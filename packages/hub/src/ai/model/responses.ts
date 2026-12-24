/** GPT and Grok over the Responses API, which both speak: streaming, and nothing is stored at the provider. */
import type { Picture } from "@exploroo/core";
import OpenAI from "openai";
import type {
  FunctionTool,
  ResponseInputImage,
  ResponseInputItem,
  ResponseOutputItem,
  ResponseStreamEvent,
} from "openai/resources/responses/responses";
import { TOOL_LIST } from "../tool-list.js";
import {
  EFFORT,
  MOST_TOKENS,
  type Model,
  type ModelRequest,
  type ModelTalk,
  type ModelTurn,
  type ToolUse,
} from "./talk.js";

const TOOLS: FunctionTool[] = TOOL_LIST.map(({ name, description, inputSchema }) => ({
  type: "function",
  name,
  description,
  parameters: inputSchema,
  strict: false,
}));

const image = ({ format, data }: Picture): ResponseInputImage => ({
  type: "input_image",
  detail: "auto",
  image_url: `data:${format};base64,${data}`,
});

/** A stream that ended with the provider's own error event. */
export class StreamFailed extends Error {
  readonly code: string | undefined;
  constructor(code: string | null | undefined) {
    super("The provider ended the answer with an error.");
    this.code = code ?? undefined;
  }
}

function asUse(item: ResponseOutputItem): ToolUse[] {
  if (item.type !== "function_call") return [];
  try {
    return [{ id: item.call_id, name: item.name, input: JSON.parse(item.arguments || "{}") }];
  } catch {
    // The tool host answers this with what is wrong, and the model tries again.
    return [{ id: item.call_id, name: item.name, input: item.arguments }];
  }
}

/** How the answer ended. `undefined` while it goes on. */
function endOf(event: ResponseStreamEvent, items: ResponseOutputItem[]): ModelTurn["ended"] | undefined {
  switch (event.type) {
    case "error":
      throw new StreamFailed(event.code);
    case "response.failed":
      throw new StreamFailed(event.response.error?.code);
    case "response.refusal.done":
      return "declined";
    case "response.incomplete":
      return event.response.incomplete_details?.reason === "content_filter" ? "declined" : "cut";
    case "response.completed":
      return items.some(({ type }) => type === "function_call") ? "uses" : "done";
    default:
      return undefined;
  }
}

/** Follows one answer to its end. An answer that stops without saying so is a failure, not an end. */
async function* follow(
  events: AsyncIterable<ResponseStreamEvent>,
  items: ResponseOutputItem[],
): AsyncGenerator<string, ModelTurn["ended"]> {
  for await (const event of events) {
    if (event.type === "response.output_text.delta") yield event.delta;
    if (event.type === "response.output_item.done") items.push(event.item);
    const ended = endOf(event, items);
    if (ended) return ended;
  }
  throw new StreamFailed("ended_early");
}

export function overResponses(request: ModelRequest, provider: "openai" | "xai"): Model {
  const { key, model, instructions, fetch, address } = request;
  const client = new OpenAI({
    apiKey: key,
    organization: null,
    project: null,
    baseURL: address,
    fetch,
    maxRetries: 0,
    logLevel: "off",
  });
  return {
    async check(signal) {
      await client.models.retrieve(model, { signal });
    },
    talk(message, picture): ModelTalk {
      const input: ResponseInputItem[] = [
        {
          role: "user",
          content: [...(picture ? [image(picture)] : []), { type: "input_text", text: message }],
        },
      ];
      return {
        async *turn(signal) {
          const events = await client.responses.create(
            {
              model,
              instructions,
              tools: TOOLS,
              input,
              stream: true,
              store: false,
              include: ["reasoning.encrypted_content"],
              reasoning: { effort: EFFORT },
              max_output_tokens: MOST_TOKENS,
              ...(provider === "openai" ? { prompt_cache_key: "exploroo" } : {}),
            },
            { signal },
          );
          const items: ResponseOutputItem[] = [];
          const ended = yield* follow(events, items);
          input.push(...(items as ResponseInputItem[]));
          return { uses: ended === "uses" ? items.flatMap(asUse) : [], ended };
        },
        answer(answers) {
          for (const { use, answer } of answers) {
            const output = answer.ok ? answer.text : `Error: ${answer.text}`;
            input.push({ type: "function_call_output", call_id: use.id, output });
          }
          const pictures = answers.flatMap(({ answer }) => (answer.picture ? [image(answer.picture)] : []));
          if (pictures.length > 0) input.push({ role: "user", content: pictures });
        },
      };
    },
  };
}
