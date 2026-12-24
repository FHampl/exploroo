// A stand-in for the Messages API: it always asks for one given tool call, then ends the turn.
// With it the real Claude Code runs against a throwaway user configuration, with no sign-in and no real model.
import { createServer } from 'node:http';

export async function startFakeModel(toolName, input) {
  const server = createServer(async (request, response) => {
    let body = '';
    for await (const part of request) body += part;
    if (!request.url.includes('/messages') || request.url.includes('count_tokens')) {
      response.writeHead(200, { 'content-type': 'application/json' }).end('{"input_tokens":1,"data":[]}');
      return;
    }
    const { tools = [], messages = [], model, stream } = JSON.parse(body);
    const answered = JSON.stringify(messages).includes('"tool_result"');
    const call = !answered && tools.some(({ name }) => name === toolName);
    const block = call ? { type: 'tool_use', id: `toolu_fake_${Date.now()}`, name: toolName, input } : { type: 'text', text: 'done' };
    reply(response, { model, stream, block, stop: call ? 'tool_use' : 'end_turn' });
  });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}

function reply(response, { model, stream, block, stop }) {
  const usage = { input_tokens: 1, output_tokens: 1 };
  const message = { id: 'msg_fake', type: 'message', role: 'assistant', model, stop_sequence: null, usage };
  if (!stream) {
    response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ...message, content: [block], stop_reason: stop }));
    return;
  }
  const isCall = block.type === 'tool_use';
  const delta = isCall ? { type: 'input_json_delta', partial_json: JSON.stringify(block.input) } : { type: 'text_delta', text: block.text };
  const events = [
    { type: 'message_start', message: { ...message, content: [], stop_reason: null } },
    { type: 'content_block_start', index: 0, content_block: isCall ? { ...block, input: {} } : { type: 'text', text: '' } },
    { type: 'content_block_delta', index: 0, delta },
    { type: 'content_block_stop', index: 0 },
    { type: 'message_delta', delta: { stop_reason: stop, stop_sequence: null }, usage },
    { type: 'message_stop' },
  ];
  response.writeHead(200, { 'content-type': 'text/event-stream' });
  for (const event of events) response.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
  response.end();
}
