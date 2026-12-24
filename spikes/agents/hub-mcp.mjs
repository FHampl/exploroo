// The hub's own tools, as the agent sees them: a stdio MCP server. CALL_LOG names the log file.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { appendCall } from './lib/call-log.mjs';

const text = (value) => ({ content: [{ type: 'text', text: value }] });
const server = new McpServer({ name: 'exploroo', version: '0.0.1' });

server.registerTool(
  'submit_issue_draft',
  {
    description: 'Hands one issue draft to the hub for the tester to review. It does not log an issue.',
    inputSchema: {
      type: z.enum(['bug', 'improvement', 'question']),
      title: z.string(),
      happened: z.string(),
      expected: z.string(),
      steps: z.array(z.string()),
    },
  },
  async (args) => {
    appendCall(process.env.CALL_LOG, 'submit_issue_draft', args);
    return text('Draft received. The tester will review it.');
  },
);

server.registerTool(
  'get_errors',
  { description: 'Returns console errors and failed requests since the last remark.', inputSchema: {} },
  async () => {
    appendCall(process.env.CALL_LOG, 'get_errors', {});
    return text('GET /api/quotes/88/total -> 500 after 212 ms\nTypeError: quote.total is undefined (order.js:41)');
  },
);

await server.connect(new StdioServerTransport());
