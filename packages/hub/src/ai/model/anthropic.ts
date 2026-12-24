/** Claude over the Anthropic API: streaming, with the instructions and the tools cached. */
import Anthropic from "@anthropic-ai/sdk";
import type { Picture } from "@exploroo/core";
import { TOOL_LIST } from "../tool-list.js";
import {
  EFFORT,
  MOST_TOKENS,
  type Model,
  type ModelRequest,
  type ModelTalk,
  type ModelTurn,
} from "./talk.js";

const TOOLS: Anthropic.Tool[] = TOOL_LIST.map(({ name, description, inputSchema }) => ({
  name,
  description,
  input_schema: inputSchema,
}));

function image({ format, data }: Picture): Anthropic.ImageBlockParam {
  return { type: "image", source: { type: "base64", media_type: format, data } };
}

function turnOf({ content, stop_reason }: Anthropic.Message): ModelTurn {
  const uses = content.flatMap((block) =>
    block.type === "tool_use" ? [{ id: block.id, name: block.name, input: block.input }] : [],
  );
  // Tool calls of a turn that ended any other way can be cut off in the middle, so none of them runs.
  if (stop_reason === "tool_use") return { uses, ended: "uses" };
  if (stop_reason === "refusal") return { uses: [], ended: "declined" };
  return { uses: [], ended: stop_reason === "end_turn" ? "done" : "cut" };
}

export function claude({ key, model, instructions, fetch, address }: ModelRequest): Model {
  const client = new Anthropic({
    apiKey: key,
    authToken: null,
    baseURL: address,
    fetch,
    maxRetries: 0,
    logLevel: "off",
  });
  const system: Anthropic.TextBlockParam[] = [
    { type: "text", text: instructions, cache_control: { type: "ephemeral" } },
  ];
  return {
    async check(signal) {
      await client.models.retrieve(model, {}, { signal });
    },
    talk(message, picture): ModelTalk {
      const first: Anthropic.ContentBlockParam[] = [{ type: "text", text: message }];
      if (picture) first.unshift(image(picture));
      // Only ever added to: Claude checks that nothing before its own thinking was changed.
      const messages: Anthropic.MessageParam[] = [{ role: "user", content: first }];
      return {
        async *turn(signal) {
          const stream = client.messages.stream(
            {
              model,
              max_tokens: MOST_TOKENS,
              system,
              tools: TOOLS,
              messages,
              output_config: { effort: EFFORT },
              cache_control: { type: "ephemeral" },
            },
            { signal },
          );
          for await (const event of stream) {
            if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
              yield event.delta.text;
            }
          }
          const answer = await stream.finalMessage();
          messages.push({ role: "assistant", content: answer.content });
          return turnOf(answer);
        },
        answer(answers) {
          const content = answers.map(
            ({ use, answer }): Anthropic.ToolResultBlockParam => ({
              type: "tool_result",
              tool_use_id: use.id,
              is_error: !answer.ok,
              content: [
                { type: "text", text: answer.text },
                ...(answer.picture ? [image(answer.picture)] : []),
              ],
            }),
          );
          messages.push({ role: "user", content });
        },
      };
    },
  };
}
